-- Read-time groups preserve the original notifications and their audit history.
-- Invoker rights retain existing recipient, block, mute and preference RLS.
-- A Preview/new client opts its own account into grouped push delivery.
alter table public.social_member_preferences add column notification_grouping_v2 boolean not null default false;
create or replace function public.social_initialize_notification_groups_v2()
returns void language plpgsql security definer set search_path='' as $fn$
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 insert into public.social_member_preferences(user_id,notification_grouping_v2) values(auth.uid(),true)
 on conflict(user_id) do update set notification_grouping_v2=true
 where not social_member_preferences.notification_grouping_v2;
end;
$fn$;
revoke all on function public.social_initialize_notification_groups_v2() from public,anon;
grant execute on function public.social_initialize_notification_groups_v2() to authenticated;

create or replace function public.social_notification_group_key_v2(
 p_type text, p_id bigint, p_post uuid, p_parent uuid
) returns text language sql immutable parallel safe set search_path='' as $fn$
 select case when p_type in ('like','reply','reshare','save','share') and p_post is not null
  then p_type || ':' || coalesce(case when p_type='reply' then p_parent end,p_post)::text
  else 'event:' || p_id::text end;
$fn$;
revoke all on function public.social_notification_group_key_v2(text,bigint,uuid,uuid) from public,anon;
grant execute on function public.social_notification_group_key_v2(text,bigint,uuid,uuid) to authenticated,service_role;

create or replace function public.social_notification_inbox_v2(
 p_filter text default 'all', p_before_time timestamptz default null,
 p_before_id bigint default null, p_limit integer default 40
) returns jsonb language sql stable security invoker set search_path='' as $fn$
 with eligible as materialized (
  select n.*,p.thread_depth,
   coalesce(case when n.notification_type='reply' then p.parent_post_id end,n.post_id) as group_target,
   public.social_notification_group_key_v2(n.notification_type,n.id,n.post_id,p.parent_post_id) as group_key
  from public.social_notifications n left join public.social_posts p on p.id=n.post_id
  where n.recipient_id=(select auth.uid())
 ), stats as (
  select group_key,count(distinct actor_id)::integer as actor_count,
   count(*) filter(where read_at is null)::integer as unread_count
  from eligible group by group_key
 ), actors as (
  select group_key,(array_agg(actor_id order by created_at desc,id desc))[1:2] as actor_ids
  from (select distinct on(group_key,actor_id) group_key,actor_id,created_at,id
   from eligible where actor_id is not null order by group_key,actor_id,created_at desc,id desc) a
  group by group_key
 ), heads as (
  select distinct on(group_key) * from eligible order by group_key,created_at desc,id desc
 ), filtered as (
  select h.*,s.actor_count,s.unread_count,coalesce(a.actor_ids,array[]::uuid[]) as actor_ids
  from heads h join stats s using(group_key) left join actors a using(group_key)
  where case p_filter
   when 'all' then true when 'unread' then s.unread_count>0
   when 'system' then h.notification_type in ('safety','verification','system','announcement','update','trending','circle')
   when 'comments' then h.notification_type='reply' or (h.notification_type='mention' and h.thread_depth>0)
   when 'likes' then h.notification_type in ('like','story_like')
   when 'follows' then h.notification_type='follow'
   when 'reposts' then h.notification_type='reshare'
   when 'saves' then h.notification_type='save'
   when 'shares' then h.notification_type='share'
   else false end
 ), page as (
  select * from filtered where p_before_time is null
   or (created_at,id)<(p_before_time,coalesce(p_before_id,0))
  order by created_at desc,id desc limit greatest(1,least(coalesce(p_limit,40),100))+1
 ), numbered as (select *,row_number() over(order by created_at desc,id desc) as page_position from page)
 select jsonb_build_object(
  'items',coalesce((select jsonb_agg(to_jsonb(n)-'page_position' order by created_at desc,id desc)
   from numbered n where page_position<=greatest(1,least(coalesce(p_limit,40),100))),'[]'::jsonb),
  'has_more',(select count(*)>greatest(1,least(coalesce(p_limit,40),100)) from page),
  'unread_count',(select count(*) from stats where unread_count>0));
$fn$;
revoke all on function public.social_notification_inbox_v2(text,timestamptz,bigint,integer) from public,anon;
grant execute on function public.social_notification_inbox_v2(text,timestamptz,bigint,integer) to authenticated;

-- Mark only the displayed group's snapshot. A later arrival stays unread.
create or replace function public.social_notification_mark_group_read_v2(p_head bigint)
returns void language sql security invoker set search_path='' as $fn$
 with head as (
  select n.id,n.created_at,
   public.social_notification_group_key_v2(n.notification_type,n.id,n.post_id,p.parent_post_id) as group_key
  from public.social_notifications n left join public.social_posts p on p.id=n.post_id
  where n.id=p_head and n.recipient_id=(select auth.uid())
 ), members as (
  select n.id from public.social_notifications n left join public.social_posts p on p.id=n.post_id cross join head h
  where n.recipient_id=(select auth.uid()) and n.read_at is null
   and (n.created_at,n.id)<=(h.created_at,h.id)
   and public.social_notification_group_key_v2(n.notification_type,n.id,n.post_id,p.parent_post_id)=h.group_key
 ) update public.social_notifications n set read_at=now() where n.id in(select id from members)
  and n.recipient_id=(select auth.uid());
$fn$;
revoke all on function public.social_notification_mark_group_read_v2(bigint) from public,anon;
grant execute on function public.social_notification_mark_group_read_v2(bigint) to authenticated;

-- Service-only aggregation for both FCM background and foreground delivery.
-- Recheck current actor visibility/preferences rather than trusting queued rows.
create or replace function public.social_push_notification_group_v2(p_head bigint,p_recipient uuid)
returns jsonb language sql stable security definer set search_path='' as $fn$
 with eligible as materialized (
  select n.*,p.parent_post_id,p.root_post_id,p.thread_depth,
   public.social_notification_group_key_v2(n.notification_type,n.id,n.post_id,p.parent_post_id) as group_key,
   coalesce(case when n.notification_type='reply' then p.parent_post_id end,n.post_id) as group_target
  from public.social_notifications n left join public.social_posts p on p.id=n.post_id
  where n.recipient_id=p_recipient and n.notification_type in ('like','reply','reshare','save','share')
   and n.post_id is not null
   and coalesce((select pref.notification_grouping_v2 from public.social_member_preferences pref where pref.user_id=p_recipient),false)
   and coalesce((select pref.notify_post_activity from public.social_member_preferences pref where pref.user_id=p_recipient),true)
   and (n.actor_id is null or (
    not exists(select 1 from public.social_blocks b where
     (b.blocker_id=p_recipient and b.blocked_id=n.actor_id) or (b.blocked_id=p_recipient and b.blocker_id=n.actor_id))
    and not exists(select 1 from public.social_mutes m where m.muter_id=p_recipient and m.muted_id=n.actor_id)))
 ), members as (
  select e.* from eligible e where e.group_key=(select group_key from eligible where id=p_head)
 ), latest as (select * from members order by created_at desc,id desc limit 1), actors as (
  select distinct on(m.actor_id) m.actor_id,m.created_at,m.id,
   coalesce(nullif('@'||p.username,'@'),nullif(p.display_name,''),'Someone') as name
  from members m left join public.social_profiles p on p.id=m.actor_id
  where m.actor_id is not null order by m.actor_id,m.created_at desc,m.id desc
 ) select jsonb_build_object('head_id',l.id::text,'post_id',l.post_id,'thread_depth',l.thread_depth,
  'group_target',l.group_target,'type',l.notification_type,
  'notification_tag','sl:'||p_recipient::text||':'||l.group_key,
  'actor_count',(select count(*) from actors),
  'actor_names',coalesce((select jsonb_agg(name order by created_at desc,id desc)
   from (select * from actors order by created_at desc,id desc limit 2) a),'[]'::jsonb))
 from latest l;
$fn$;
revoke all on function public.social_push_notification_group_v2(bigint,uuid) from public,anon,authenticated;
grant execute on function public.social_push_notification_group_v2(bigint,uuid) to service_role;
