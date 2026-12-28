-- Refresh exploration is bounded; privacy checks remain in the SECURITY INVOKER ranker.
begin;
create or replace function private.seen_feed_posts()
returns table(post_id uuid,viewed_at timestamptz)
language sql stable security definer set search_path='' as $$
 select v.post_id,v.viewed_at from public.social_post_views v
 where (select auth.uid()) is not null and v.viewer_id=(select auth.uid())
 and v.viewed_at>statement_timestamp()-interval '90 days'
 order by v.viewed_at desc,v.post_id limit 5000;
$$;
revoke all on function private.seen_feed_posts() from public,anon;
grant execute on function private.seen_feed_posts() to authenticated,service_role;
comment on function private.seen_feed_posts() is 'Caller-only, bounded recent-view lookup; no viewer argument and no direct access to private view history.';
create or replace function public.social_home_feed_ranked_v3(p_mode text default 'for_you',p_limit integer default 21,p_offset integer default 0,p_seed uuid default null)
returns table(event_type text,post_id uuid,actor_id uuid,event_at timestamptz,event_key text,rank_score double precision)
language sql stable security invoker set search_path='' as $$
with viewer as materialized (select auth.uid() id, date_trunc('hour',statement_timestamp()) clock),
seen_updates as materialized (select private.seen_feed_official_posts() id),
seen_posts as materialized (select * from private.seen_feed_posts()),
-- Bound the work per interaction source; private reads stay under their existing RLS.
signals as (
 select i.author_id,case r.reaction_type when 'like' then 3.0 when 'dislike' then -6.0 else 0.0 end weight
 from (select post_id,reaction_type from public.social_post_reactions where user_id=(select id from viewer)
       and created_at>statement_timestamp()-interval '90 days' order by created_at desc,post_id limit 500) r
 join public.social_posts i on i.id=r.post_id
 union all
 select i.author_id,5.0 from (select post_id from public.social_saved_posts where user_id=(select id from viewer)
       and saved_at>statement_timestamp()-interval '90 days' order by saved_at desc,post_id limit 500) s join public.social_posts i on i.id=s.post_id
 union all
 select i.author_id,6.0 from (select post_id from public.social_reposts where user_id=(select id from viewer)
       and created_at>statement_timestamp()-interval '90 days' order by created_at desc,post_id limit 500) r join public.social_posts i on i.id=r.post_id
), affinity as (select author_id,greatest(-20.0,least(20.0,sum(weight))) score from signals group by author_id),
eligible as materialized (
 select p.*,o.author_id is not null and p.visibility='public' official,
  exists(select 1 from public.social_follows f where f.follower_id=v.id and f.followed_id=p.author_id) followed
 from public.social_posts p cross join viewer v
 left join public.social_feed_official_publishers o on o.author_id=p.author_id and o.enabled
 where v.id is not null and p_mode in ('for_you','following','short_videos')
 and p.parent_post_id is null and p.reply_to_post_id is null and p.circle_id is null
 and p.visibility in ('public','followers') and p.post_status='published' and p.deleted_at is null and p.moderation_state='visible'
 and not exists(select 1 from public.social_blocks b where (b.blocker_id=v.id and b.blocked_id=p.author_id) or (b.blocked_id=v.id and b.blocker_id=p.author_id))
 and not exists(select 1 from public.social_mutes m where m.muter_id=v.id and m.muted_id=p.author_id)
 and (p_mode<>'short_videos' or exists(select 1 from public.social_post_media m where m.post_id=p.id and m.media_kind='video' and m.upload_status='attached'))
), latest_official as (
 select distinct on (author_id) id,author_id,created_at from eligible p where official and (nullif(btrim(p.body),'') is not null or p.audio_selection is not null
  or exists(select 1 from public.social_post_media m where m.post_id=p.id and m.upload_status='attached' and m.media_kind in ('image','video')))
 order by author_id,created_at desc,id desc
), updates as (
 select *, row_number() over(order by created_at desc,id desc) update_number from latest_official l
 where l.author_id<>(select id from viewer) and not exists(select 1 from seen_updates s where s.id=l.id)
), base as (
 select p.id,p.author_id,p.created_at,
 (case when exists(select 1 from public.social_feed_author_interests a where a.user_id=(select id from viewer) and a.author_id=p.author_id) then 35 else 0 end
 +case when p.followed then 20 else 0 end +coalesce(a.score,0)
 -greatest(case when p.official and exists(select 1 from seen_updates s where s.id=p.id) then 60 else 0 end,
  case when s.viewed_at > statement_timestamp()-interval '1 day' then 55
       when s.viewed_at > statement_timestamp()-interval '7 days' then 40
       when s.viewed_at > statement_timestamp()-interval '30 days' then 20
       when s.viewed_at is not null then 8 else 0 end)
 +case when p_seed is null or p_mode='following' then 0 else
  (('x'||substr(md5(p.id::text||p_seed::text),1,8))::bit(32)::bigint)::double precision/4294967295.0*12.0 end
 +least(24.0,ln(1.0+greatest(p.like_count,0)::numeric+2.0*greatest(p.comment_count,0)+3.0*greatest(p.repost_count,0))*4.0)
 +40.0/(1.0+greatest(0,extract(epoch from ((select clock from viewer)-p.created_at)))/259200.0)
 )::double precision score
 from eligible p left join affinity a on a.author_id=p.author_id left join seen_posts s on s.post_id=p.id
 where (p_mode<>'following' or p.followed) and not exists(select 1 from updates u where u.id=p.id)
), diversity as (
 select *,score-14.0*(row_number() over(partition by author_id order by score desc,created_at desc,id desc)-1) final_score from base
), normal as (
 select *,row_number() over(order by case when p_mode='following' then null else final_score end desc nulls last,created_at desc,id desc) n from diversity
), positions as (
 -- Reserved positions 3,7,11,15,19 for at most one latest update per approved author.
 select *,n+(select count(*) from updates u where n >= 3+3*(u.update_number-1)) slot from normal
), merged as (
 select id,author_id,created_at,final_score,slot from positions
 union all select id,author_id,created_at,1000.0::double precision,3+4*(update_number-1) from updates
)
select 'post'::text,m.id,m.author_id,m.created_at,m.id::text,m.final_score from merged m order by m.slot,m.created_at desc,m.id desc
limit least(greatest(coalesce(p_limit,21),1),1000) offset greatest(coalesce(p_offset,0),0);
$$;
revoke all on function public.social_home_feed_ranked_v3(text,integer,integer,uuid) from public,anon;
grant execute on function public.social_home_feed_ranked_v3(text,integer,integer,uuid) to authenticated,service_role;
-- Preserve the existing client API and its limits; older apps/web also gain seen-post fatigue.
create or replace function public.social_home_feed(p_mode text default 'for_you',p_limit integer default 21,p_offset integer default 0)
returns table(event_type text,post_id uuid,actor_id uuid,event_at timestamptz,event_key text,rank_score double precision)
language sql stable security invoker set search_path='' as $$
 select * from public.social_home_feed_ranked_v3(p_mode,least(greatest(coalesce(p_limit,21),1),50),p_offset,null);
$$;
revoke all on function public.social_home_feed(text,integer,integer) from public,anon;
grant execute on function public.social_home_feed(text,integer,integer) to authenticated,service_role;
comment on function public.social_home_feed_ranked_v3(text,integer,integer,uuid) is 'Interests, affinity, freshness, engagement, author diversity and caller-only recent-view fatigue. Optional refresh seed adds at most 12 exploration points. Native snapshots at most 1000 pointers in memory for stable pagination; no content or private access is granted by the seed. Following remains chronological. Unseen meaningful latest platform updates retain reserved slots.';
commit;
