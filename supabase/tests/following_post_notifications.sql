-- Uses an existing discoverable follow relationship, but rolls back every write.
-- pg_net requests are transactional: no fixture push is delivered.
begin;
do $test$
declare a uuid; b uuid; p uuid := gen_random_uuid(); reply uuid := gen_random_uuid(); n bigint;
begin
 select f.followed_id,f.follower_id into a,b from public.social_follows f
 join public.social_profiles author on author.id=f.followed_id and author.is_discoverable
 join public.social_profiles recipient on recipient.id=f.follower_id and recipient.is_discoverable
 where not exists(select 1 from public.social_blocks x where
  (x.blocker_id=f.followed_id and x.blocked_id=f.follower_id) or (x.blocker_id=f.follower_id and x.blocked_id=f.followed_id))
 and not exists(select 1 from public.social_mutes x where x.muter_id=f.follower_id and x.muted_id=f.followed_id) limit 1;
 if a is null then raise exception 'Need a discoverable follow fixture'; end if;
 insert into public.social_member_preferences(user_id,notify_following_posts) values(b,true)
 on conflict(user_id) do update set notify_following_posts=true;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.social_posts(id,author_id,body,visibility,post_status,moderation_state)
 values(p,a,'Preview notification fixture; transaction will roll back','public','published','visible');
 select count(*) into n from public.social_notifications where recipient_id=b and post_id=p and notification_type='following_post';
 if n<>1 then raise exception 'Follower did not receive exactly one notification: %',n; end if;
 if not public.social_following_post_push_allowed(p,b) then raise exception 'Eligible follower rejected'; end if;
 if public.social_following_post_push_allowed(p,a) then raise exception 'Self notification allowed'; end if;
 if not exists(select 1 from public.push_delivery_queue q join public.social_notifications n on n.id::text=q.source_id
  where n.post_id=p and n.recipient_id=b and q.source_type='social_notification') then raise exception 'Push not queued'; end if;
 update public.social_posts set visibility='followers' where id=p;
 update public.social_posts set visibility='public' where id=p;
 select count(*) into n from public.social_notifications where recipient_id=b and post_id=p and notification_type='following_post';
 if n<>1 then raise exception 'An update duplicated the notification'; end if;
 insert into public.social_posts(id,author_id,body,parent_post_id,visibility,post_status,moderation_state)
 values(reply,a,'Preview reply fixture',p,'public','published','visible');
 if exists(select 1 from public.social_notifications where post_id=reply and notification_type='following_post') then
  raise exception 'A comment was announced as a new post'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 insert into public.social_mutes(muter_id,muted_id) values(b,a) on conflict do nothing;
 if public.social_following_post_push_allowed(p,b) then raise exception 'Mute ignored'; end if;
 delete from public.social_mutes where muter_id=b and muted_id=a;
 insert into public.social_blocks(blocker_id,blocked_id) values(b,a) on conflict do nothing;
 if public.social_following_post_push_allowed(p,b) then raise exception 'Block ignored'; end if;
 delete from public.social_blocks where blocker_id=b and blocked_id=a;
 -- Blocking may purge the follow relation; restore only inside this rollback fixture.
 insert into public.social_follows(follower_id,followed_id) values(b,a) on conflict do nothing;
 update public.social_member_preferences set notify_following_posts=false where user_id=b;
 if public.social_following_post_push_allowed(p,b) then raise exception 'Explicit opt-out ignored'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.social_initialize_following_post_alerts();
 if (select notify_following_posts from public.social_member_preferences where user_id=b) then raise exception 'Initializer undid opt-out'; end if;
 update public.social_member_preferences set notify_following_posts=null where user_id=b;
 perform public.social_initialize_following_post_alerts();
 if not (select notify_following_posts from public.social_member_preferences where user_id=b) then raise exception 'New-client initialization failed'; end if;
 delete from public.social_follows where follower_id=b and followed_id=a;
 if public.social_following_post_push_allowed(p,b) then raise exception 'Unfollow ignored'; end if;
 insert into public.social_follows(follower_id,followed_id) values(b,a);
 perform set_config('request.jwt.claim.sub',a::text,true);
 update public.social_posts set visibility='followers' where id=p;
 update public.social_posts set deleted_at=now() where id=p;
 if public.social_following_post_push_allowed(p,b) or exists(select 1 from public.social_notifications where post_id=p and notification_type='following_post')
 then raise exception 'Deleted post still generates notifications'; end if;
 if has_function_privilege('authenticated','public.social_following_post_push_allowed(uuid,uuid)','EXECUTE')
 or has_function_privilege('anon','public.social_following_post_push_allowed(uuid,uuid)','EXECUTE') then raise exception 'Server-only authorization exposed'; end if;
end;
$test$;
rollback;
select 'Following post checks passed; all fixture writes rolled back' as result;
