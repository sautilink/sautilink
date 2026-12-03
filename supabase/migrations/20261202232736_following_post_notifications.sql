-- NULL keeps older clients unchanged. Updated clients initialize their own preference once;
-- an explicit false is never changed on later app launches.
alter table public.social_member_preferences add column if not exists notify_following_posts boolean;
grant select (notify_following_posts), update (notify_following_posts)
  on public.social_member_preferences to authenticated;

alter table public.social_notifications drop constraint social_notifications_type_allowed;
alter table public.social_notifications add constraint social_notifications_type_allowed check (
 notification_type in ('follow','reply','mention','like','reshare','circle','message','safety',
 'verification','story_like','story_dislike','trending','following_post'));
create unique index social_notifications_following_post_unique
 on public.social_notifications(recipient_id,post_id) where notification_type='following_post';

create or replace function public.social_initialize_following_post_alerts()
returns void language plpgsql security definer set search_path='' as $fn$
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 insert into public.social_member_preferences(user_id,notify_following_posts)
 values(auth.uid(),true) on conflict(user_id) do update set notify_following_posts=true
 where social_member_preferences.notify_following_posts is null;
end;
$fn$;
revoke all on function public.social_initialize_following_post_alerts() from public,anon;
grant execute on function public.social_initialize_following_post_alerts() to authenticated;

-- Rechecked immediately before push, including an unfollow, mute, block or removal
-- that happened after the notification was queued. Never exposes body/media data.
create or replace function public.social_following_post_push_allowed(p_post uuid,p_recipient uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select exists (
  select 1 from public.social_posts p
  join public.social_profiles a on a.id=p.author_id and a.is_discoverable
  join public.social_follows f on f.followed_id=p.author_id and f.follower_id=p_recipient
  join public.social_member_preferences prefs on prefs.user_id=p_recipient and prefs.notify_following_posts is true
  where p.id=p_post and p.author_id<>p_recipient and p.circle_id is null and p.parent_post_id is null
   and p.reply_to_post_id is null and p.visibility in ('public','followers')
   and p.audience_owner_id=p.author_id and p.post_status='published' and p.moderation_state='visible' and p.deleted_at is null
   and not exists(select 1 from public.social_blocks b where
    (b.blocker_id=p_recipient and b.blocked_id=p.author_id) or (b.blocker_id=p.author_id and b.blocked_id=p_recipient))
   and not exists(select 1 from public.social_mutes m where m.muter_id=p_recipient and m.muted_id=p.author_id)
 );
$fn$;
revoke all on function public.social_following_post_push_allowed(uuid,uuid) from public,anon,authenticated;
grant execute on function public.social_following_post_push_allowed(uuid,uuid) to service_role;

create or replace function private.notify_followers_of_post()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if new.circle_id is not null or new.parent_post_id is not null or new.reply_to_post_id is not null
  or new.visibility not in ('public','followers') or new.audience_owner_id is distinct from new.author_id
  or new.post_status<>'published' or new.moderation_state<>'visible' or new.deleted_at is not null then
  delete from public.social_notifications where post_id=new.id and notification_type='following_post';
  return new;
 end if;
 insert into public.social_notifications(recipient_id,actor_id,post_id,notification_type)
 select f.follower_id,new.author_id,new.id,'following_post'
 from public.social_follows f
 join public.social_member_preferences prefs on prefs.user_id=f.follower_id and prefs.notify_following_posts is true
 where f.followed_id=new.author_id and f.follower_id<>new.author_id
 and public.social_following_post_push_allowed(new.id,f.follower_id)
 on conflict (recipient_id,post_id) where notification_type='following_post' do nothing;
 return new;
end;
$fn$;
revoke all on function private.notify_followers_of_post() from public,anon,authenticated;
create trigger notify_followers_of_post after insert or update of post_status,moderation_state,deleted_at,visibility
 on public.social_posts for each row execute function private.notify_followers_of_post();

-- Preserve the existing dispatcher verbatim, adding only the new supported type.
do $migration$
declare definition text; updated text;
begin
 definition := pg_get_functiondef('private.enqueue_push_delivery_v1()'::regprocedure);
 if position('''following_post''' in definition)=0 then
  updated := replace(definition, '''verification'', ''trending'')', '''verification'', ''trending'', ''following_post'')');
  if updated=definition then raise exception 'Push allowlist changed; inspect before applying'; end if;
  execute updated;
 end if;
end;
$migration$;

-- Dedicated opt-out guard supplements the existing mute/settings suppression.
create or replace function private.suppress_disabled_following_post()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if new.notification_type='following_post' and not public.social_following_post_push_allowed(new.post_id,new.recipient_id) then return null; end if;
 return new;
end;
$fn$;
revoke all on function private.suppress_disabled_following_post() from public,anon,authenticated;
create trigger suppress_disabled_following_post before insert on public.social_notifications
 for each row execute function private.suppress_disabled_following_post();
