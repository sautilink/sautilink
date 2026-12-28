-- Search discoverability must not suppress permitted participation.
-- No discovery/indexing policies, content audiences or stored user data are changed.
begin;

CREATE OR REPLACE FUNCTION private.notify_trending_achievements_v1()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    and p.moderation_state='visible' and private.participating_profile_available(a.id)
    and private.participating_profile_available(p.audience_owner_id)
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
end; $function$;


CREATE OR REPLACE FUNCTION public.open_dm_conversation_phase23(p_peer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  current_uid uuid := auth.uid();
  member_one uuid;
  member_two uuid;
  conversation_id uuid;
  peer_dm_access text;
begin
  if current_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if p_peer_id is null or p_peer_id = current_uid then
    raise exception 'DM_PEER_INVALID' using errcode = '22023';
  end if;

  if current_uid::text < p_peer_id::text then
    member_one := current_uid;
    member_two := p_peer_id;
  else
    member_one := p_peer_id;
    member_two := current_uid;
  end if;

  select conversation.id
    into conversation_id
  from public.dm_conversations conversation
  where conversation.member_one_id = member_one
    and conversation.member_two_id = member_two;

  if conversation_id is not null then
    return conversation_id;
  end if;

  select peer.dm_access
    into peer_dm_access
  from public.social_profiles peer
  where peer.id = p_peer_id
    and private.participating_profile_available(peer.id);

  if not found then
    raise exception 'DM_PEER_UNAVAILABLE' using errcode = 'P0002';
  end if;

  if peer_dm_access = 'none' then
    raise exception 'DM_RECIPIENT_RESTRICTED' using errcode = '42501';
  end if;

  if peer_dm_access = 'following'
     and not exists (
       select 1
       from public.social_follows follow_row
       where follow_row.follower_id = p_peer_id
         and follow_row.followed_id = current_uid
     ) then
    raise exception 'DM_RECIPIENT_RESTRICTED' using errcode = '42501';
  end if;

  insert into public.dm_conversations (
    member_one_id,
    member_two_id,
    created_by
  )
  values (
    member_one,
    member_two,
    current_uid
  )
  on conflict (member_one_id, member_two_id) do nothing
  returning id into conversation_id;

  if conversation_id is null then
    select conversation.id
      into conversation_id
    from public.dm_conversations conversation
    where conversation.member_one_id = member_one
      and conversation.member_two_id = member_two;
  end if;

  if conversation_id is null then
    raise exception 'DM_CONVERSATION_UNAVAILABLE' using errcode = '42501';
  end if;

  return conversation_id;
end;
$function$;


CREATE OR REPLACE FUNCTION public.record_social_profile_view(target_username text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  target_id uuid;
begin
  if (select auth.uid()) is null then
    return false;
  end if;

  select profile.id into target_id
  from public.social_profiles profile
  where profile.username = lower(btrim(target_username))
    and private.participating_profile_available(profile.id)
  limit 1;

  if target_id is null or target_id = (select auth.uid()) then
    return false;
  end if;

  begin
    insert into public.social_profile_views (profile_id, viewer_id, viewed_on)
    values (target_id, (select auth.uid()), current_date);
    return true;
  exception
    when unique_violation then
      return false;
  end;
end;
$function$;


CREATE OR REPLACE FUNCTION private.room_quote_visible_to(p_post_id uuid, p_author_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target public.social_posts%rowtype; viewer_staff boolean; reported boolean;
begin
  if p_post_id is null or p_author_id is null then return false; end if;
  select * into target from public.social_posts where id=p_post_id;
  if not found or target.visibility<>'public' or target.circle_id is not null or
      target.post_status<>'published' or target.deleted_at is not null then return false; end if;
  select exists(select from private.moderation_staff staff where staff.user_id=p_author_id and staff.active=true and
    staff.staff_role in('reviewer','senior_reviewer','auditor')) into viewer_staff;
  select exists(select from public.social_reports report where report.target_type='post' and
    report.target_id=target.id::text) into reported;
  return
    (target.moderation_state='visible' or target.author_id=p_author_id or (viewer_staff and reported)) and
    (target.audience_owner_id=p_author_id or exists(select from public.social_profiles profile where
      profile.id=target.audience_owner_id and private.participating_profile_available(profile.id))) and
    (target.author_id=p_author_id or viewer_staff or exists(select from public.social_profiles profile where
      profile.id=target.author_id and private.participating_profile_available(profile.id))) and
    ((viewer_staff and reported) or not exists(select from public.social_blocks block where
      (block.blocker_id=p_author_id and block.blocked_id=any(array[target.author_id,target.audience_owner_id])) or
      (block.blocked_id=p_author_id and block.blocker_id=any(array[target.author_id,target.audience_owner_id])))) and
    ((viewer_staff and reported) or not exists(select from public.social_mutes mute where
      mute.muter_id=p_author_id and mute.muted_id=any(array[target.author_id,target.audience_owner_id])));
end;
$function$;


CREATE OR REPLACE FUNCTION public.social_following_post_push_allowed(p_post uuid, p_recipient uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists (
  select 1 from public.social_posts p
  join public.social_profiles a on a.id=p.author_id and private.participating_profile_available(a.id)
  join public.social_follows f on f.followed_id=p.author_id and f.follower_id=p_recipient
  join public.social_member_preferences prefs on prefs.user_id=p_recipient and prefs.notify_following_posts is true
  where private.participating_profile_available(p_recipient) and p.id=p_post and p.author_id<>p_recipient and p.circle_id is null and p.parent_post_id is null
   and p.reply_to_post_id is null and p.visibility in ('public','followers')
   and p.audience_owner_id=p.author_id and p.post_status='published' and p.moderation_state='visible' and p.deleted_at is null
   and not exists(select 1 from public.social_blocks b where
    (b.blocker_id=p_recipient and b.blocked_id=p.author_id) or (b.blocker_id=p.author_id and b.blocked_id=p_recipient))
   and not exists(select 1 from public.social_mutes m where m.muter_id=p_recipient and m.muted_id=p.author_id)
 );
$function$;


CREATE OR REPLACE FUNCTION public.social_trending_chart_v2(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, author_id uuid, like_count integer, comment_count integer, repost_count integer, created_at timestamp with time zone, chart_rank integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with chart as (
    select p.id,p.author_id,p.like_count,p.comment_count,p.repost_count,p.created_at,
      row_number() over (order by greatest(p.like_count,0)::bigint + 2::bigint*greatest(p.comment_count,0) + greatest(p.repost_count,0) desc,
        p.created_at asc,p.id asc)::integer as chart_rank
    from public.social_posts p join public.social_profiles a on a.id=p.author_id
    where (select auth.uid()) is not null and p.visibility='public'
      and p.circle_id is null and p.reply_to_post_id is null and p.parent_post_id is null
      and p.post_status='published' and p.deleted_at is null and p.moderation_state='visible'
      and private.participating_profile_available(a.id)
    and private.participating_profile_available(p.audience_owner_id)
      and not exists (select 1 from public.social_blocks b where
        (b.blocker_id=(select auth.uid()) and b.blocked_id=p.author_id)
        or (b.blocked_id=(select auth.uid()) and b.blocker_id=p.author_id))
      and not exists (select 1 from public.social_mutes m where m.muter_id=(select auth.uid()) and m.muted_id=p.author_id)
  ) select * from chart where chart_rank<=20 order by chart_rank
    limit greatest(0,least(coalesce(p_limit,20),20)) offset greatest(0,least(coalesce(p_offset,0),20));
$function$;


CREATE OR REPLACE FUNCTION private.story_can_view(p_owner uuid, p_viewer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.story_account_available(p_owner)
    and not exists(select 1 from public.social_blocks b where (b.blocker_id=p_owner and b.blocked_id=p_viewer) or (b.blocker_id=p_viewer and b.blocked_id=p_owner));
$function$;


CREATE OR REPLACE FUNCTION private.sync_social_mention_notifications()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  source_actor uuid;
  source_post uuid;
  source_text text;
begin
  if tg_table_name = 'social_posts' then
    source_actor := case when tg_op = 'DELETE' then old.author_id else new.author_id end;
    source_post := case when tg_op = 'DELETE' then old.id else new.id end;

    delete from public.social_notifications n
    where n.notification_type = 'mention'
      and n.actor_id = source_actor
      and n.post_id = source_post;

    if tg_op = 'DELETE' then
      return old;
    end if;

    if new.post_status <> 'published' or new.deleted_at is not null
       or new.moderation_state <> 'visible'
       or not private.participating_profile_available(source_actor) then
      return new;
    end if;

    source_text := new.body;

    insert into public.social_notifications (
      recipient_id, actor_id, post_id, circle_id, circle_event, notification_type, read_at
    )
    select
      target.id, source_actor, source_post, new.circle_id, null, 'mention', null
    from private.extract_social_mention_usernames(source_text) mention
    join public.social_profiles target on target.username = mention.username
    where target.id <> source_actor
      and private.participating_profile_available(target.id)
      and not exists (
        select 1 from public.social_blocks block
        where (block.blocker_id = target.id and block.blocked_id = source_actor)
           or (block.blocker_id = source_actor and block.blocked_id = target.id)
      )
      and (
        (
          new.visibility = 'public'
          and exists (
            select 1 from public.social_profiles source_profile
            where source_profile.id = source_actor and private.participating_profile_available(source_profile.id)
          )
          and (
            target.id = new.audience_owner_id
            or exists (
              select 1 from public.social_profiles audience_profile
              where audience_profile.id = new.audience_owner_id
                and private.participating_profile_available(audience_profile.id)
            )
          )
        )
        or
        (
          new.visibility = 'followers'
          and exists (
            select 1 from public.social_profiles source_profile
            where source_profile.id = source_actor and private.participating_profile_available(source_profile.id)
          )
          and (
            target.id = new.audience_owner_id
            or exists (
              select 1 from public.social_follows follow
              where follow.follower_id = target.id
                and follow.followed_id = new.audience_owner_id
            )
          )
        )
        or
        (
          new.visibility = 'circle'
          and new.circle_id is not null
          and exists (
            select 1 from public.social_circle_members membership
            where membership.circle_id = new.circle_id
              and membership.member_id = target.id
          )
        )
      );

    return new;
  end if;

  if tg_table_name = 'social_profiles' then
    source_actor := case when tg_op = 'DELETE' then old.id else new.id end;

    delete from public.social_notifications n
    where n.notification_type = 'mention'
      and n.actor_id = source_actor
      and n.post_id is null;

    if tg_op = 'DELETE' then
      return old;
    end if;

    if not private.participating_profile_available(source_actor) then
      return new;
    end if;

    source_text := new.bio;

    insert into public.social_notifications (
      recipient_id, actor_id, post_id, circle_id, circle_event, notification_type, read_at
    )
    select
      target.id, source_actor, null, null, null, 'mention', null
    from private.extract_social_mention_usernames(source_text) mention
    join public.social_profiles target on target.username = mention.username
    where target.id <> source_actor
      and private.participating_profile_available(target.id)
      and not exists (
        select 1 from public.social_blocks block
        where (block.blocker_id = target.id and block.blocked_id = source_actor)
           or (block.blocker_id = source_actor and block.blocked_id = target.id)
      );

    return new;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$function$;


alter policy social_reposts_select_phase28_authenticated on public.social_reposts to authenticated using (((EXISTS ( SELECT 1
   FROM social_posts post
  WHERE (post.id = social_reposts.post_id))) AND ((( SELECT auth.uid() AS uid) = user_id) OR (EXISTS ( SELECT 1
   FROM social_profiles profile
  WHERE ((profile.id = social_reposts.user_id) AND private.participating_profile_available(profile.id))))) AND (NOT (EXISTS ( SELECT 1
   FROM social_blocks block
  WHERE (((block.blocker_id = ( SELECT auth.uid() AS uid)) AND (block.blocked_id = social_reposts.user_id)) OR ((block.blocker_id = social_reposts.user_id) AND (block.blocked_id = ( SELECT auth.uid() AS uid))))))) AND (NOT (EXISTS ( SELECT 1
   FROM social_mutes mute
  WHERE ((mute.muter_id = ( SELECT auth.uid() AS uid)) AND (mute.muted_id = social_reposts.user_id)))))));

alter policy dm_conversations_insert_participant_phase23 on public.dm_conversations to authenticated with check (((( SELECT auth.uid() AS uid) = created_by) AND ((( SELECT auth.uid() AS uid) = member_one_id) OR (( SELECT auth.uid() AS uid) = member_two_id)) AND (EXISTS ( SELECT 1
   FROM social_profiles peer
  WHERE ((peer.id =
        CASE
            WHEN (dm_conversations.member_one_id = ( SELECT auth.uid() AS uid)) THEN dm_conversations.member_two_id
            ELSE dm_conversations.member_one_id
        END) AND (peer.id <> ( SELECT auth.uid() AS uid)) AND private.participating_profile_available(peer.id)
 AND (peer.dm_access = 'everyone' OR (peer.dm_access = 'following' AND EXISTS (
 SELECT 1 FROM public.social_follows allowed_follow
 WHERE allowed_follow.follower_id = peer.id AND allowed_follow.followed_id = (select auth.uid()))))))) AND (NOT (EXISTS ( SELECT 1
   FROM social_blocks block
  WHERE (((block.blocker_id = dm_conversations.member_one_id) AND (block.blocked_id = dm_conversations.member_two_id)) OR ((block.blocker_id = dm_conversations.member_two_id) AND (block.blocked_id = dm_conversations.member_one_id))))))));

alter policy social_follows_insert_phase17 on public.social_follows to authenticated with check (((( SELECT auth.uid() AS uid) = follower_id) AND (follower_id <> followed_id) AND (EXISTS ( SELECT 1
   FROM social_profiles target
  WHERE ((target.id = social_follows.followed_id) AND private.participating_profile_available(target.id)))) AND (NOT (EXISTS ( SELECT 1
   FROM social_blocks block
  WHERE (((block.blocker_id = social_follows.follower_id) AND (block.blocked_id = social_follows.followed_id)) OR ((block.blocker_id = social_follows.followed_id) AND (block.blocked_id = social_follows.follower_id))))))));

alter policy social_feed_author_interests_insert_own on public.social_feed_author_interests to authenticated with check (((( SELECT auth.uid() AS uid) = user_id) AND (user_id <> author_id) AND (EXISTS ( SELECT 1
   FROM social_profiles target
  WHERE ((target.id = social_feed_author_interests.author_id) AND private.participating_profile_available(target.id)))) AND (NOT (EXISTS ( SELECT 1
   FROM social_blocks block
  WHERE (((block.blocker_id = social_feed_author_interests.user_id) AND (block.blocked_id = social_feed_author_interests.author_id)) OR ((block.blocker_id = social_feed_author_interests.author_id) AND (block.blocked_id = social_feed_author_interests.user_id))))))));

alter policy social_feed_author_interests_update_own on public.social_feed_author_interests to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check (((( SELECT auth.uid() AS uid) = user_id) AND (user_id <> author_id) AND (EXISTS ( SELECT 1
   FROM social_profiles target
  WHERE ((target.id = social_feed_author_interests.author_id) AND private.participating_profile_available(target.id))))));

alter policy social_profile_views_insert_meaningful on public.social_profile_views to authenticated with check (((viewer_id = ( SELECT auth.uid() AS uid)) AND (profile_id <> ( SELECT auth.uid() AS uid)) AND (viewed_on = CURRENT_DATE) AND (EXISTS ( SELECT 1
   FROM social_profiles target
  WHERE ((target.id = social_profile_views.profile_id) AND private.participating_profile_available(target.id))))));

commit;
