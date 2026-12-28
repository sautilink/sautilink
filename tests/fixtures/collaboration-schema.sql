-- Synthetic PostgreSQL fixture; production privacy policies/functions are applied separately.
create role anon nologin;
create role service_role nologin bypassrls;
create role authenticated nologin;
create schema auth;
create schema private;
create schema policy_private;
grant usage on schema public,auth,private,policy_private to authenticated,anon;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function private.phase29_staff_role() returns text language sql stable as $$select null::text$$;
create table auth.users(id uuid primary key,deleted_at timestamptz,banned_until timestamptz);
create table social_profiles(id uuid primary key,username text unique,display_name text,bio text default '',avatar_key text,
  is_discoverable boolean default true,allow_external_indexing boolean default true,
  created_at timestamptz default now(),is_verified boolean default false,verification_badge_type text default 'standard',
  followers_count integer default 0,following_count integer default 0,updated_at timestamptz default now());
create table social_account_deletion_requests(user_id uuid,status text);
create table social_blocks(blocker_id uuid,blocked_id uuid);
create table social_mutes(muter_id uuid,muted_id uuid);
create table social_follows(follower_id uuid,followed_id uuid);
create table social_circle_members(circle_id uuid,member_id uuid,history_after timestamptz default '-infinity');
create table social_reports(target_type text,target_id text);
create table social_profile_activity_preferences(user_id uuid,likes_visibility text,saves_visibility text,hashtags_visibility text);
create table social_posts(id uuid primary key default gen_random_uuid(),author_id uuid not null,audience_owner_id uuid,
  body text default '',circle_id uuid,visibility text default 'public',post_status text default 'published',
  moderation_state text default 'visible',deleted_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),
  parent_post_id uuid,root_post_id uuid,reply_to_post_id uuid,thread_depth integer default 0,reply_access text default 'everyone',quote_post_id uuid,
  audio_selection jsonb,client_request_id uuid,media_count smallint default 0,edit_count integer default 0,
  like_count integer default 0,comment_count integer default 0,repost_count integer default 0);
create unique index social_posts_author_client_request_uidx on social_posts(author_id,client_request_id) where client_request_id is not null;
create table social_post_comments(id uuid primary key,post_id uuid,author_id uuid,moderation_state text default 'visible');
create table social_post_media(id uuid primary key,owner_id uuid,post_id uuid references social_posts(id),upload_status text,
  media_kind text,width integer,height integer,duration_ms bigint,expires_at timestamptz not null default (now()+interval '1 hour'),attached_at timestamptz,
  alt_text text,position integer,content_type text,size_bytes bigint,object_key text);
create table social_post_reactions(post_id uuid,user_id uuid,reaction_type text,created_at timestamptz default now());
create table social_saved_posts(post_id uuid,user_id uuid,saved_at timestamptz default now());
create table social_reposts(post_id uuid,user_id uuid,created_at timestamptz default now());
create table social_post_views(post_id uuid,viewer_id uuid,viewed_at timestamptz default now());
create table social_feed_author_interests(user_id uuid,author_id uuid);
create table social_feed_official_publishers(author_id uuid,enabled boolean);
create table social_member_preferences(user_id uuid,notify_following_posts boolean default true,notify_post_activity boolean default true);
create table social_notifications(id bigserial primary key,recipient_id uuid,actor_id uuid,
  post_id uuid references social_posts(id) on delete cascade,circle_id uuid,circle_event text,
  notification_type text constraint social_notifications_type_allowed check(notification_type in
  ('follow','reply','mention','like','reshare','circle','message','safety','verification','story_like','story_dislike','trending','following_post')),
  notification_event text,event_data jsonb,read_at timestamptz,created_at timestamptz default now(),story_id uuid);
create unique index social_notifications_following_post_unique on social_notifications(recipient_id,post_id) where notification_type='following_post';
create function private.profile_activity_candidate_ids_phase33(uuid,text)
returns table(post_id uuid,activity_at timestamptz,pin_position smallint) language sql stable as $$select null::uuid,null::timestamptz,null::smallint where false$$;
-- No fixture view history: these have the same caller-only semantics as the production helpers.
create function private.seen_feed_posts() returns table(post_id uuid,viewed_at timestamptz)
language sql stable security definer set search_path='' as $$select v.post_id,v.viewed_at from public.social_post_views v where v.viewer_id=auth.uid()$$;
create function private.seen_feed_official_posts() returns setof uuid
language sql stable security definer set search_path='' as $$select v.post_id from public.social_post_views v
join public.social_posts p on p.id=v.post_id join public.social_feed_official_publishers o on o.author_id=p.author_id and o.enabled where v.viewer_id=auth.uid()$$;
create function private.extract_social_mention_usernames(text) returns table(username text)
language sql immutable as $$select null::text where false$$;

alter table social_profiles enable row level security;
alter table social_posts enable row level security;
alter table social_post_comments enable row level security;
alter table social_post_media enable row level security;
create policy social_profiles_select_phase18_authenticated on social_profiles for select to authenticated using(false);
create policy social_profiles_select_phase18_anon on social_profiles for select to anon using(is_discoverable);
create policy social_posts_select_phase29_authenticated on social_posts for select to authenticated using(false);
create policy social_post_comments_select_phase29_authenticated on social_post_comments for select to authenticated using(false);
create policy media_read on social_post_media for select to authenticated using(owner_id=auth.uid() or (upload_status='attached' and exists(select 1 from social_posts p where p.id=post_id)));
create policy primary_delete on social_posts for delete to authenticated using(author_id=auth.uid());
create policy primary_insert on social_posts for insert to authenticated with check(author_id=auth.uid());
grant select on social_profiles to anon;
grant select on all tables in schema public to authenticated;
grant delete on social_posts to authenticated;
grant insert(id,author_id,body,visibility,reply_access,parent_post_id,client_request_id) on social_posts to authenticated;

create table private.story_worker_credentials(key_name text,enabled boolean,key_sha256 text);
insert into private.story_worker_credentials values('stories-worker-v1',true,
  encode(sha256(convert_to('synthetic-worker-key-for-collaboration-tests','UTF8')),'hex'));

-- Current production notification grouping contract.
CREATE OR REPLACE FUNCTION public.social_notification_group_key_v2(p_type text, p_id bigint, p_post uuid, p_parent uuid)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
 select case when p_type in ('like','reply','reshare','save','share') and p_post is not null
  then p_type || ':' || coalesce(case when p_type='reply' then p_parent end,p_post)::text
  else 'event:' || p_id::text end;
$function$
;
