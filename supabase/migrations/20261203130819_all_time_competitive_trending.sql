-- Engagement determines chart position; age never expires an eligible post.
-- Equal scores keep the older post ahead until a challenger outperforms it.
create index if not exists social_posts_trending_score_v2_idx
on public.social_posts ((greatest(like_count,0)::bigint + 2::bigint*greatest(comment_count,0) + greatest(repost_count,0)) desc, created_at asc, id asc)
where visibility='public' and circle_id is null and reply_to_post_id is null
  and parent_post_id is null and post_status='published' and deleted_at is null and moderation_state='visible';

-- SECURITY INVOKER retains social_posts/profile RLS and the viewer's exclusions.
-- One exact weighted ranking replaces the approximate top-250-per-metric union.
create or replace function public.social_trending_chart_v2(p_limit integer default 20, p_offset integer default 0)
returns table(id uuid, author_id uuid, like_count integer, comment_count integer,
  repost_count integer, created_at timestamptz, chart_rank integer)
language sql stable security invoker set search_path = '' as $$
  with chart as (
    select p.id,p.author_id,p.like_count,p.comment_count,p.repost_count,p.created_at,
      row_number() over (order by greatest(p.like_count,0)::bigint + 2::bigint*greatest(p.comment_count,0) + greatest(p.repost_count,0) desc,
        p.created_at asc,p.id asc)::integer as chart_rank
    from public.social_posts p join public.social_profiles a on a.id=p.author_id
    where (select auth.uid()) is not null and p.visibility='public'
      and p.circle_id is null and p.reply_to_post_id is null and p.parent_post_id is null
      and p.post_status='published' and p.deleted_at is null and p.moderation_state='visible'
      and a.is_discoverable=true
      and not exists (select 1 from public.social_blocks b where
        (b.blocker_id=(select auth.uid()) and b.blocked_id=p.author_id)
        or (b.blocked_id=(select auth.uid()) and b.blocker_id=p.author_id))
      and not exists (select 1 from public.social_mutes m where m.muter_id=(select auth.uid()) and m.muted_id=p.author_id)
  ) select * from chart where chart_rank<=20 order by chart_rank
    limit greatest(0,least(coalesce(p_limit,20),20)) offset greatest(0,least(coalesce(p_offset,0),20));
$$;
revoke all on function public.social_trending_chart_v2(integer,integer) from public,anon;
grant execute on function public.social_trending_chart_v2(integer,integer) to authenticated;

-- Preserve the existing one-achievement-per-post and grouped notification rules.
create or replace function private.notify_trending_achievements_v1()
returns integer language plpgsql security definer set search_path='' as $$
declare v_count integer;
begin
 -- Serialize retries/concurrent cron workers before taking the chart snapshot.
 if not pg_try_advisory_xact_lock(20261125,5401) then return 0; end if;
 with chart as materialized (
  select p.id,p.author_id,row_number() over (
    order by greatest(p.like_count,0)::bigint + 2::bigint*greatest(p.comment_count,0) + greatest(p.repost_count,0) desc,
    p.created_at asc,p.id asc)::integer as rank
  from public.social_posts p join public.social_profiles a on a.id=p.author_id
  where p.visibility='public' and p.circle_id is null and p.reply_to_post_id is null
    and p.parent_post_id is null and p.post_status='published' and p.deleted_at is null
    and p.moderation_state='visible' and a.is_discoverable=true
 ), fresh as (
  insert into private.trending_post_achievements(post_id,author_id,chart_rank)
  select id,author_id,rank from chart where rank<=20
  on conflict(post_id) do nothing returning *
 ), grouped as (
  select author_id,count(*)::integer as post_count,min(chart_rank) as best_rank,
    jsonb_agg(post_id order by chart_rank) as post_ids,
    (array_agg(post_id order by chart_rank))[1] as lead_post
  from fresh group by author_id
 ), notices as (
  insert into public.social_notifications(recipient_id,actor_id,post_id,notification_type,notification_event,event_data)
  select g.author_id,null,g.lead_post,'trending','trending_chart_entry',
    jsonb_build_object('post_count',g.post_count,'best_rank',g.best_rank,'post_ids',g.post_ids,'chart','Trending')
  from grouped g
  where coalesce((select pref.notify_post_activity from public.social_member_preferences pref where pref.user_id=g.author_id),true)
  returning id
 ) select count(*) into v_count from notices;
 return v_count;
end; $$;
revoke all on function private.notify_trending_achievements_v1() from public,anon,authenticated;
