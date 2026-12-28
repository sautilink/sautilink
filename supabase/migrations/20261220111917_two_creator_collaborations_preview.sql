-- Two creators, one post. Initially creation and test-post visibility are QA scoped.
begin;

create table private.collaboration_settings (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into private.collaboration_settings(singleton,enabled) values(true,false);
create table private.collaboration_preview_members (
  user_id uuid primary key references public.social_profiles(id) on delete cascade
);
insert into private.collaboration_preview_members(user_id)
  select id from public.social_profiles where username in ('ester','dukuduku');
alter table private.collaboration_settings enable row level security;
alter table private.collaboration_preview_members enable row level security;
revoke all on private.collaboration_settings,private.collaboration_preview_members from public,anon,authenticated;

alter table public.social_posts add column has_collaboration boolean not null default false;
alter table public.social_posts add column is_collaboration_preview boolean not null default false;

create table public.social_post_collaborations (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  primary_creator_id uuid not null references public.social_profiles(id) on delete cascade,
  collaborator_id uuid not null references public.social_profiles(id) on delete cascade,
  status text not null check(status in ('pending','accepted','declined','cancelled','expired','left','removed')),
  invited_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '7 days'),
  responded_at timestamptz,
  check(primary_creator_id<>collaborator_id),
  check(expires_at>invited_at)
);
create unique index one_active_post_collaborator on public.social_post_collaborations(post_id)
  where status in ('pending','accepted');
create index collaboration_invitee_inbox on public.social_post_collaborations(collaborator_id,invited_at desc);
create index collaboration_expiry on public.social_post_collaborations(expires_at) where status='pending';
create index collaboration_accepted_profile on public.social_post_collaborations(collaborator_id,post_id) where status='accepted';
alter table public.social_post_collaborations enable row level security;
revoke all on public.social_post_collaborations from public,anon,authenticated;
grant select on public.social_post_collaborations to authenticated;

create function private.collaboration_preview_member(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select p_user is not null and private.participating_profile_available(p_user)
    and exists(select 1 from private.collaboration_preview_members m where m.user_id=p_user);
$$;
create function private.collaboration_member(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select p_user is not null and private.participating_profile_available(p_user) and (
    exists(select 1 from private.collaboration_settings s where s.enabled)
    or exists(select 1 from private.collaboration_preview_members m where m.user_id=p_user));
$$;
create function private.collaboration_blocked(p_first uuid,p_second uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.social_blocks b where
    (b.blocker_id=p_first and b.blocked_id=p_second) or (b.blocker_id=p_second and b.blocked_id=p_first));
$$;
create function private.collaboration_coauthor(p_post uuid) returns uuid
language sql stable security definer set search_path='' as $$
  select c.collaborator_id from public.social_post_collaborations c
  where c.post_id=p_post and c.status='accepted'
    and private.participating_profile_available(c.primary_creator_id)
    and private.participating_profile_available(c.collaborator_id)
    and not private.collaboration_blocked(c.primary_creator_id,c.collaborator_id)
  limit 1;
$$;

-- Called by RLS only for marked rows. No caller-supplied viewer and no media bypass.
create function private.collaboration_post_visible(p_id uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare p public.social_posts%rowtype; v uuid:=auth.uid(); co uuid; pending_review boolean;
begin
  if v is null then return false; end if;
  select * into p from public.social_posts where id=p_id;
  if not found or p.circle_id is not null or p.parent_post_id is not null
    or p.post_status<>'published' or p.deleted_at is not null
    or not private.participating_profile_available(p.author_id) then return false; end if;
  if p.is_collaboration_preview and not private.collaboration_preview_member(v) then return false; end if;
  if p.author_id=v then return true; end if;
  if p.moderation_state<>'visible' then return false; end if;
  co:=private.collaboration_coauthor(p.id);
  if co=v then return true; end if;
  if private.collaboration_blocked(v,p.author_id) and (co is null or private.collaboration_blocked(v,co)) then return false; end if;
  if exists(select 1 from public.social_mutes m where m.muter_id=v and m.muted_id in (p.author_id,co)) then return false; end if;
  select exists(select 1 from public.social_post_collaborations c where c.post_id=p.id and c.status='pending'
    and c.collaborator_id=v and clock_timestamp()<c.expires_at
    and private.participating_profile_available(c.collaborator_id)
    and not private.collaboration_blocked(c.primary_creator_id,c.collaborator_id)) into pending_review;
  return p.visibility='public' or v=co or pending_review or (p.visibility='followers' and exists(
    select 1 from public.social_follows f where f.follower_id=v and f.followed_id in (p.author_id,co)
      and not private.collaboration_blocked(v,f.followed_id)));
end;
$$;

create function private.collaboration_reply_visible(p_root uuid,p_actor uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and private.collaboration_coauthor(p_root) is not null
    and private.collaboration_post_visible(p_root)
    and private.participating_profile_available(p_actor)
    and not private.collaboration_blocked(auth.uid(),p_actor)
    and not exists(select 1 from public.social_mutes m where m.muter_id=auth.uid() and m.muted_id=p_actor);
$$;

create policy collaboration_test_visibility on public.social_posts as restrictive for select to authenticated
  using(case when is_collaboration_preview then private.collaboration_preview_member((select auth.uid())) else true end);
create policy collaboration_root_visibility on public.social_posts as restrictive for select to authenticated
  using(case when has_collaboration then private.collaboration_post_visible(id) else true end);
create policy collaboration_roots_select on public.social_posts for select to authenticated
  using(case when has_collaboration then private.collaboration_post_visible(id) else false end);
create policy collaboration_replies_select on public.social_posts for select to authenticated using(
  parent_post_id is not null and root_post_id is not null and circle_id is null
  and post_status='published' and deleted_at is null and moderation_state='visible'
  and private.collaboration_reply_visible(root_post_id,author_id));

create policy collaboration_rows_select on public.social_post_collaborations for select to authenticated using(
  case when status='accepted' then
    private.participating_profile_available(primary_creator_id)
    and private.participating_profile_available(collaborator_id)
    and exists(select 1 from public.social_posts p where p.id=social_post_collaborations.post_id)
  else primary_creator_id=(select auth.uid()) or collaborator_id=(select auth.uid()) end);

create function private.assert_collaboration_invitee(p_invitee uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v uuid:=auth.uid(); discoverable boolean;
begin
  if v is null or not private.collaboration_member(v) then raise exception 'COLLABORATION_PREVIEW_ONLY' using errcode='42501'; end if;
  if p_invitee is null or p_invitee=v or not private.collaboration_member(p_invitee)
    or private.collaboration_blocked(v,p_invitee) then raise exception 'COLLABORATOR_UNAVAILABLE' using errcode='42501'; end if;
  select is_discoverable into discoverable from public.social_profiles where id=v;
  if discoverable is not true and not exists(select 1 from public.social_follows f
    where f.follower_id=p_invitee and f.followed_id=v) then
    raise exception 'COLLABORATOR_MUST_FOLLOW_PRIVATE_CREATOR' using errcode='42501';
  end if;
end;
$$;

-- State writes are internal/serialized. No shared authorship until Accept commits.
create function private.collaboration_invite(p_post uuid,p_invitee uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare v uuid:=auth.uid(); p public.social_posts%rowtype; c public.social_post_collaborations%rowtype; created uuid;
begin
  perform private.assert_collaboration_invitee(p_invitee);
  select * into p from public.social_posts where id=p_post for update;
  if not found or p.author_id<>v or p.parent_post_id is not null or p.circle_id is not null
    or p.post_status<>'published' or p.deleted_at is not null or p.moderation_state<>'visible' then
    raise exception 'COLLABORATION_POST_UNAVAILABLE' using errcode='42501'; end if;
  if not p.is_collaboration_preview and not (select enabled from private.collaboration_settings where singleton) then
    raise exception 'COLLABORATION_PREVIEW_NEW_POST_REQUIRED' using errcode='42501';end if;
  update public.social_post_collaborations set status='expired',responded_at=clock_timestamp()
    where post_id=p.id and status='pending' and expires_at<=clock_timestamp();
  select * into c from public.social_post_collaborations where post_id=p.id and status in ('pending','accepted');
  if found then
    if c.collaborator_id=p_invitee then return c.id; end if;
    raise exception 'ONE_COLLABORATOR_ONLY' using errcode='23505';
  end if;
  insert into public.social_post_collaborations(post_id,primary_creator_id,collaborator_id,status)
    values(p.id,v,p_invitee,'pending') returning id into created;
  update public.social_posts set has_collaboration=true where id=p.id;
  return created;
end;
$$;

create function private.collaboration_respond(p_invite uuid,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v uuid:=auth.uid(); c public.social_post_collaborations%rowtype; p public.social_posts%rowtype; terminal text;
begin
  if v is null or not private.collaboration_member(v) then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select * into c from public.social_post_collaborations where id=p_invite;
  if not found or v not in(c.primary_creator_id,c.collaborator_id) then raise exception 'COLLABORATION_UNAVAILABLE' using errcode='42501'; end if;
  select * into p from public.social_posts where id=c.post_id for update;
  select * into c from public.social_post_collaborations where id=p_invite for update;
  if c.status='pending' and c.expires_at<=clock_timestamp() then
    update public.social_post_collaborations set status='expired',responded_at=clock_timestamp() where id=c.id;
    update public.social_posts set has_collaboration=false where id=c.post_id;
    return jsonb_build_object('id',c.id,'status','expired','post_id',c.post_id);
  end if;
  if private.collaboration_blocked(c.primary_creator_id,c.collaborator_id)
    or not private.participating_profile_available(c.primary_creator_id)
    or not private.participating_profile_available(c.collaborator_id)
    or p.deleted_at is not null or p.post_status<>'published' then
    raise exception 'COLLABORATION_UNAVAILABLE' using errcode='42501';
  end if;
  if p_action='accept' and p.moderation_state<>'visible' then
    raise exception 'COLLABORATION_UNAVAILABLE' using errcode='42501';end if;
  terminal:=case
    when p_action='accept' and v=c.collaborator_id and c.status in ('pending','accepted') then 'accepted'
    when p_action='decline' and v=c.collaborator_id and c.status in ('pending','declined') then 'declined'
    when p_action='cancel' and v=c.primary_creator_id and c.status in ('pending','cancelled') then 'cancelled'
    when p_action='leave' and v=c.collaborator_id and c.status in ('accepted','left') then 'left'
    when p_action='remove' and v=c.primary_creator_id and c.status in ('accepted','removed') then 'removed'
    else null end;
  if terminal is null then raise exception 'COLLABORATION_ACTION_UNAVAILABLE' using errcode='42501'; end if;
  update public.social_post_collaborations set status=terminal,responded_at=clock_timestamp() where id=c.id and status<>terminal;
  update public.social_posts set has_collaboration=(terminal='accepted') where id=c.post_id;
  return jsonb_build_object('id',c.id,'status',terminal,'post_id',c.post_id);
end;
$$;

-- The existing upload Worker authenticates the caller and validates immutable R2 objects first.
-- The same Worker attestation used by the established media lifecycle protects this transaction.
create function private.collaboration_publish(p_request uuid,p_invitee uuid,p_body text,p_visibility text,
  p_reply_access text,p_media jsonb,p_audio jsonb,p_worker_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v uuid:=auth.uid(); p public.social_posts%rowtype; item jsonb; m public.social_post_media%rowtype;
  attachment_count integer; media_position integer:=0; invitation uuid; preview boolean;
begin
  perform private.story_assert_worker(p_worker_key);
  perform private.assert_collaboration_invitee(p_invitee);
  if p_request is null or p_visibility not in ('public','followers') or p_reply_access not in ('everyone','following','mentioned')
    or p_media is null or jsonb_typeof(p_media)<>'array' or char_length(coalesce(p_body,''))>2000 then
    raise exception 'COLLABORATION_PUBLISH_INVALID' using errcode='22023'; end if;
  attachment_count:=jsonb_array_length(p_media);
  if attachment_count>10 or (nullif(btrim(p_body),'') is null and attachment_count=0 and p_audio is null)
    or (select count(distinct value->>'id') from jsonb_array_elements(p_media))<>attachment_count then
    raise exception 'COLLABORATION_MEDIA_INVALID' using errcode='22023'; end if;
  -- Account-scoped, stable request identity. Replays do not create a second post/invitation.
  perform pg_advisory_xact_lock(hashtextextended(v::text||p_request::text,76231));
  select * into p from public.social_posts where author_id=v and client_request_id=p_request for update;
  if found then
    if p.body<>btrim(p_body) or p.visibility<>p_visibility or p.reply_access<>p_reply_access
      or p.audio_selection is distinct from p_audio
      or not exists(select 1 from public.social_post_collaborations c where c.post_id=p.id and c.collaborator_id=p_invitee)
      or (select coalesce(jsonb_agg(id::text order by id::text),'[]') from public.social_post_media where post_id=p.id and upload_status='attached')
         is distinct from (select coalesce(jsonb_agg(value->>'id' order by value->>'id'),'[]') from jsonb_array_elements(p_media)) then
      raise exception 'COLLABORATION_REQUEST_CHANGED' using errcode='22023'; end if;
    return to_jsonb(p);
  end if;
  -- Lock in stable order before the post is created; any mismatch rolls the entire operation back.
  perform 1 from public.social_post_media where id in (select (value->>'id')::uuid from jsonb_array_elements(p_media)) order by id for update;
  for item in select value from jsonb_array_elements(p_media) loop
    select * into m from public.social_post_media where id=(item->>'id')::uuid and owner_id=v
      and upload_status='ready' and post_id is null and expires_at>clock_timestamp();
    if not found or char_length(coalesce(item->>'alt_text',''))>1000 or m.media_kind not in ('image','video')
      or m.width is null or m.height is null or m.width<1 or m.height<1 then
      raise exception 'COLLABORATION_MEDIA_NOT_READY' using errcode='22023'; end if;
  end loop;
  select not enabled into preview from private.collaboration_settings where singleton;
  insert into public.social_posts(author_id,body,visibility,reply_access,post_status,media_count,
    audio_selection,client_request_id,has_collaboration,is_collaboration_preview)
    values(v,btrim(p_body),p_visibility,p_reply_access,'published',attachment_count,p_audio,p_request,true,coalesce(preview,true))
    returning * into p;
  for item in select value from jsonb_array_elements(p_media) loop
    update public.social_post_media set post_id=p.id,upload_status='attached',position=media_position,
      alt_text=left(coalesce(item->>'alt_text',''),1000),attached_at=clock_timestamp(),expires_at=null
      where id=(item->>'id')::uuid and owner_id=v and post_id is null and upload_status='ready';
    if not found then raise exception 'COLLABORATION_MEDIA_CHANGED' using errcode='40001'; end if;
    media_position:=media_position+1;
  end loop;
  invitation:=private.collaboration_invite(p.id,p_invitee);
  select * into p from public.social_posts where id=p.id;
  return to_jsonb(p);
end;
$$;

create function private.collaboration_state(p_post uuid,p_invite uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.social_post_collaborations%rowtype; v uuid:=auth.uid(); p public.social_posts%rowtype; effective text;
begin
  if v is null or not private.collaboration_member(v) then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_invite is not null then select * into c from public.social_post_collaborations where id=p_invite;
  else select * into c from public.social_post_collaborations where post_id=p_post order by invited_at desc,id desc limit 1; end if;
  if not found then
    select * into p from public.social_posts where id=p_post and author_id=v and parent_post_id is null and circle_id is null;
    if not found then raise exception 'COLLABORATION_UNAVAILABLE' using errcode='42501'; end if;
    return jsonb_build_object('status','none','post_id',p.id,'primary_creator_id',v,'can_invite',p.is_collaboration_preview or (select enabled from private.collaboration_settings where singleton));
  end if;
  if v not in(c.primary_creator_id,c.collaborator_id) then raise exception 'COLLABORATION_UNAVAILABLE' using errcode='42501'; end if;
  effective:=case when c.status='pending' and c.expires_at<=statement_timestamp() then 'expired' else c.status end;
  select * into p from public.social_posts where id=c.post_id;
  if not found or p.deleted_at is not null or not private.participating_profile_available(c.primary_creator_id) then
    raise exception 'COLLABORATION_UNAVAILABLE' using errcode='42501'; end if;
  return jsonb_build_object('id',c.id,'post_id',c.post_id,'primary_creator_id',c.primary_creator_id,
    'collaborator_id',c.collaborator_id,'status',effective,'expires_at',c.expires_at,
    'visibility',p.visibility,'can_invite',v=c.primary_creator_id and effective not in ('pending','accepted'));
end;
$$;

-- This projection is invoker-scoped: blocked profiles naturally become masked identities.
create function private.collaboration_creators(p_post uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare p public.social_posts%rowtype; c public.social_post_collaborations%rowtype; first jsonb; second jsonb;
begin
  if auth.uid() is null then return '[]'; end if;
  select * into p from public.social_posts where id=p_post;
  if not found then return '[]'; end if;
  select * into c from public.social_post_collaborations where post_id=p.id and status='accepted';
  if not found then return '[]'; end if;
  select jsonb_build_object('id',a.id,'username',a.username,'display_name',a.display_name,'is_verified',a.is_verified,
    'verification_badge_type',a.verification_badge_type,'avatar_key',a.avatar_key,'masked',false,'primary',true)
    into first from public.social_profiles a where a.id=p.author_id;
  select jsonb_build_object('id',a.id,'username',a.username,'display_name',a.display_name,'is_verified',a.is_verified,
    'verification_badge_type',a.verification_badge_type,'avatar_key',a.avatar_key,'masked',false,'primary',false)
    into second from public.social_profiles a where a.id=c.collaborator_id;
  first:=coalesce(first,jsonb_build_object('masked',true,'primary',true,'display_name','SautiLink member 2'));
  second:=coalesce(second,jsonb_build_object('masked',true,'primary',false,'display_name','SautiLink member 2'));
  if (first->>'masked')::boolean then return jsonb_build_array(second,first); end if;
  return jsonb_build_array(first,second);
end;
$$;

create function private.collaboration_end_blocked() returns trigger
language plpgsql security definer set search_path='' as $$
declare c record;
begin
  for c in select distinct post_id from public.social_post_collaborations where status in ('pending','accepted')
    and ((primary_creator_id=new.blocker_id and collaborator_id=new.blocked_id)
      or (primary_creator_id=new.blocked_id and collaborator_id=new.blocker_id)) order by post_id loop
    perform 1 from public.social_posts where id=c.post_id for update;
    update public.social_post_collaborations set status=case when status='accepted' then 'removed' else 'cancelled' end,
      responded_at=clock_timestamp() where post_id=c.post_id and status in ('pending','accepted');
    update public.social_posts set has_collaboration=false where id=c.post_id;
  end loop;
  return new;
end;
$$;
create trigger collaboration_end_on_creator_block after insert on public.social_blocks
  for each row execute function private.collaboration_end_blocked();

create function private.collaboration_expire() returns integer
language plpgsql security definer set search_path='' as $$
declare c record; n integer:=0;
begin
  for c in select id,post_id from public.social_post_collaborations
    where status='pending' and expires_at<=clock_timestamp() order by post_id limit 200 loop
    perform 1 from public.social_posts where id=c.post_id for update;
    update public.social_post_collaborations set status='expired',responded_at=clock_timestamp()
      where id=c.id and status='pending' and expires_at<=clock_timestamp();
    if found then
      n:=n+1;
      update public.social_posts p set has_collaboration=exists(select 1 from public.social_post_collaborations a
        where a.post_id=p.id and a.status in ('pending','accepted')) where p.id=c.post_id;
    end if;
  end loop;
  return n;
end;
$$;

create function public.collaboration_capabilities_v1() returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('enabled',private.collaboration_member(auth.uid()),'max_creators',2,'invite_days',7);
$$;
create function public.collaboration_search_v1(p_query text default '')
returns table(id uuid,username text,display_name text,is_verified boolean,verification_badge_type text,avatar_key text)
language sql stable security invoker set search_path='' as $$
  select p.id,p.username,p.display_name,p.is_verified,p.verification_badge_type,p.avatar_key from public.social_profiles p
  where private.collaboration_member(auth.uid()) and p.id<>auth.uid() and private.collaboration_member(p.id)
    and char_length(p_query)<=30
    and exists(select 1 from public.social_profiles own where own.id=auth.uid() and (own.is_discoverable or exists(
      select 1 from public.social_follows f where f.follower_id=p.id and f.followed_id=auth.uid())))
    and (p.is_discoverable or (p.username=lower(ltrim(btrim(p_query),'@')) and exists(
      select 1 from public.social_follows f where
      (f.follower_id=auth.uid() and f.followed_id=p.id) or (f.follower_id=p.id and f.followed_id=auth.uid()))))
    and left(p.username,length(lower(ltrim(btrim(p_query),'@'))))=lower(ltrim(btrim(p_query),'@'))
  order by p.followers_count desc,p.username limit 10;
$$;
create function public.collaboration_invite_v1(p_post uuid,p_invitee uuid) returns uuid
language sql security invoker set search_path='' as $$select private.collaboration_invite(p_post,p_invitee);$$;
create function public.collaboration_respond_v1(p_invite uuid,p_action text) returns jsonb
language sql security invoker set search_path='' as $$select private.collaboration_respond(p_invite,p_action);$$;
create function public.collaboration_state_v1(p_post uuid default null,p_invite uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$select private.collaboration_state(p_post,p_invite);$$;
create function public.collaboration_publish_v1(p_request uuid,p_invitee uuid,p_body text,p_visibility text,
  p_reply_access text,p_media jsonb,p_audio jsonb,p_worker_key text) returns jsonb
language sql security invoker set search_path='' as $$
  select private.collaboration_publish(p_request,p_invitee,p_body,p_visibility,p_reply_access,p_media,p_audio,p_worker_key);
$$;

create function public.collaboration_profile_post_count_v1(p_profile uuid) returns bigint
language sql stable security invoker set search_path='' as $$
  select count(*) from public.social_posts p where p.circle_id is null and p.parent_post_id is null
    and exists(select 1 from public.social_profiles a where a.id=p_profile)
    and (p.author_id=p_profile or (p.has_collaboration and private.collaboration_coauthor(p.id)=p_profile));
$$;

create function private.collaboration_publish_status(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.social_posts%rowtype; invited uuid;
begin
  if auth.uid() is null or not private.collaboration_member(auth.uid()) then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select * into p from public.social_posts where author_id=auth.uid() and client_request_id=p_request;
  if not found then return null; end if;
  select collaborator_id into invited from public.social_post_collaborations where post_id=p.id order by invited_at,id limit 1;
  if invited is null or p.deleted_at is not null then raise exception 'COLLABORATION_REQUEST_UNAVAILABLE' using errcode='42501'; end if;
  return jsonb_build_object('post',to_jsonb(p),'collaborator_id',invited,'media',coalesce((
    select jsonb_agg(jsonb_build_object('id',m.id,'alt_text',coalesce(m.alt_text,'')) order by m.position)
    from public.social_post_media m where m.post_id=p.id and m.upload_status='attached'),'[]'::jsonb));
end;
$$;
create function public.collaboration_publish_status_v1(p_request uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.collaboration_publish_status(p_request);$$;

alter table public.social_notifications add column collaboration_id uuid references public.social_post_collaborations(id) on delete cascade;
alter table public.social_notifications drop constraint social_notifications_type_allowed;
alter table public.social_notifications add constraint social_notifications_type_allowed check(notification_type in (
  'follow','reply','mention','like','reshare','circle','message','safety','verification','story_like','story_dislike','trending','following_post','collaboration'));
create unique index collaboration_notification_event on public.social_notifications(recipient_id,collaboration_id,notification_event)
  where collaboration_id is not null;

create function private.collaboration_notify() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; actor uuid; event text;
begin
  if tg_op='INSERT' then recipient:=new.collaborator_id;actor:=new.primary_creator_id;event:='collaboration_invited';
  elsif new.status=old.status then return new;
  elsif new.status='accepted' then recipient:=new.primary_creator_id;actor:=new.collaborator_id;event:='collaboration_accepted';
  elsif new.status='declined' then recipient:=new.primary_creator_id;actor:=new.collaborator_id;event:='collaboration_declined';
  elsif new.status='left' then recipient:=new.primary_creator_id;actor:=new.collaborator_id;event:='collaboration_left';
  elsif new.status='removed' then recipient:=new.collaborator_id;actor:=new.primary_creator_id;event:='collaboration_removed';
  else return new; end if;
  if private.participating_profile_available(recipient) and not private.collaboration_blocked(recipient,actor) then
    insert into public.social_notifications(recipient_id,actor_id,post_id,notification_type,notification_event,collaboration_id,event_data)
      values(recipient,actor,new.post_id,'collaboration',event,new.id,
        jsonb_build_object('collaboration_id',new.id,'event',event))
      on conflict(recipient_id,collaboration_id,notification_event) where collaboration_id is not null do nothing;
  end if;
  return new;
end;
$$;
create trigger collaboration_invite_notifications after insert or update of status on public.social_post_collaborations
  for each row execute function private.collaboration_notify();

-- Baseline function integration is appended here before the final grants/commit.
CREATE OR REPLACE FUNCTION public.profile_activity_feed_phase33(p_username text, p_tab text, p_limit integer DEFAULT 40, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_viewer uuid := auth.uid();
  v_target_id uuid;
  v_tab text := lower(trim(p_tab));
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 50));
  v_offset integer := greatest(0, least(coalesce(p_offset, 0), 500));
  v_allowed boolean := true;
  v_items jsonb := '[]'::jsonb;
begin
  if v_viewer is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_tab not in ('posts', 'replies', 'likes', 'saves', 'pins') then
    raise exception 'PROFILE_ACTIVITY_TAB_INVALID';
  end if;

  select p.id into v_target_id
  from public.social_profiles p
  where p.username = lower(trim(p_username))
  limit 1;

  if v_target_id is null then
    return jsonb_build_object('available', false, 'allowed', false, 'items', '[]'::jsonb);
  end if;

  if v_tab in ('likes', 'saves') then
    v_allowed := private.profile_activity_allowed_phase33(v_target_id, v_tab);
  end if;

  if not v_allowed then
    return jsonb_build_object('available', true, 'allowed', false, 'items', '[]'::jsonb);
  end if;

  with candidates as (
    select p.id as post_id, p.created_at as activity_at, null::smallint as pin_position
    from public.social_posts p
    where v_tab = 'posts'
      and (p.author_id = v_target_id or (p.has_collaboration and private.collaboration_coauthor(p.id)=v_target_id))
      and p.circle_id is null
      and p.reply_to_post_id is null

    union all

    select p.id as post_id, p.created_at as activity_at, null::smallint as pin_position
    from public.social_posts p
    where v_tab = 'replies'
      and p.author_id = v_target_id
      and p.circle_id is null
      and p.reply_to_post_id is not null

    union all

    select c.post_id, c.activity_at, c.pin_position
    from private.profile_activity_candidate_ids_phase33(v_target_id, v_tab) c
    where v_tab in ('likes', 'saves', 'pins')
  ),
  rows_for_page as (
    select
      p.*,
      c.activity_at,
      c.pin_position,
      a.username as author_username,
      a.display_name as author_display_name,
      a.avatar_key as author_avatar_key,
      a.updated_at as author_updated_at,
      a.is_verified as author_is_verified,
      a.verification_badge_type as author_verification_badge_type
    from candidates c
    join public.social_posts p on p.id = c.post_id
    left join public.social_profiles a on a.id = p.author_id
    where p.circle_id is null
    order by
      case when v_tab = 'pins' then c.pin_position end asc nulls last,
      c.activity_at desc,
      p.created_at desc
    limit v_limit offset v_offset
  ),
  payload as (
    select
      jsonb_build_object(
        'id', row.id,
        'author_id', row.author_id,
        'has_collaboration', row.has_collaboration or row.is_collaboration_preview,
        'creators', case when row.has_collaboration then private.collaboration_creators(row.id) else '[]'::jsonb end,
        'body', row.body,
        'audio_selection', row.audio_selection,
        'visibility', row.visibility,
        'created_at', row.created_at,
        'activity_at', row.activity_at,
        'like_count', row.like_count,
        'comment_count', row.comment_count,
        'repost_count', row.repost_count,
        'reply_to_post_id', row.reply_to_post_id,
        'parent_post_id', row.parent_post_id,
        'root_post_id', row.root_post_id,
        'thread_depth', row.thread_depth,
        'quote_post_id', row.quote_post_id,
        'media_count', row.media_count,
        'pin_position', row.pin_position,
        'is_pinned', exists (
          select 1 from private.profile_activity_candidate_ids_phase33(v_target_id, 'pins') pin
          where pin.post_id = row.id
        ),
        'viewer_liked', exists (
          select 1 from public.social_post_reactions reaction
          where reaction.post_id = row.id
            and reaction.user_id = v_viewer
            and reaction.reaction_type = 'like'
        ),
        'viewer_reposted', exists (
          select 1 from public.social_reposts repost
          where repost.post_id = row.id and repost.user_id = v_viewer
        ),
        'viewer_saved', exists (
          select 1 from public.social_saved_posts saved
          where saved.post_id = row.id and saved.user_id = v_viewer
        ),
        'author', jsonb_build_object(
          'username', row.author_username,
          'display_name', row.author_display_name,
          'avatar_key', row.author_avatar_key,
          'updated_at', row.author_updated_at,
          'is_verified', row.author_is_verified,
          'verification_badge_type', row.author_verification_badge_type
        ),
        'replying_to', case when row.parent_post_id is null then null else (
          select jsonb_build_object(
            'post_id', parent.id,
            'username', parent_author.username,
            'display_name', parent_author.display_name
          )
          from public.social_posts parent
          join public.social_profiles parent_author on parent_author.id = parent.author_id
          where parent.id = row.parent_post_id
          limit 1
        ) end,
        'media', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', media.id,
            'kind', media.media_kind,
            'content_type', media.content_type,
            'width', media.width,
            'height', media.height,
            'duration_ms', media.duration_ms,
            'alt_text', media.alt_text,
            'position', media.position
          ) order by media.position)
          from public.social_post_media media
          where media.post_id = row.id
            and media.upload_status = 'attached'
        ), '[]'::jsonb)
      ) as item,
      row.pin_position as sort_pin,
      row.activity_at as sort_time
    from rows_for_page row
  )
  select coalesce(
    jsonb_agg(payload.item order by payload.sort_pin asc nulls last, payload.sort_time desc),
    '[]'::jsonb
  )
  into v_items
  from payload;

  return jsonb_build_object(
    'available', true,
    'allowed', true,
    'items', coalesce(v_items, '[]'::jsonb),
    'limit', v_limit,
    'offset', v_offset
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.public_share_post_v1(p_post_id uuid)
 RETURNS TABLE(post_id uuid, body text, created_at timestamp with time zone, updated_at timestamp with time zone, media_count smallint, like_count integer, comment_count integer, repost_count integer, author_username text, author_display_name text, author_avatar_key text, author_is_verified boolean, author_verification_badge_type text, search_indexable boolean, media jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    post.id,
    post.body,
    post.created_at,
    post.updated_at,
    post.media_count,
    post.like_count,
    post.comment_count,
    post.repost_count,
    author.username,
    author.display_name,
    author.avatar_key,
    author.is_verified,
    author.verification_badge_type,
    (
      author.is_discoverable = true
      and author.allow_external_indexing = true
      and audience_owner.is_discoverable = true
      and audience_owner.allow_external_indexing = true
    ) as search_indexable,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', media.id,
          'owner_id', media.owner_id,
          'kind', media.media_kind,
          'content_type', media.content_type,
          'width', media.width,
          'height', media.height,
          'duration_ms', media.duration_ms,
          'alt_text', media.alt_text,
          'position', media.position
        )
        order by media.position
      )
      from public.social_post_media media
      where media.post_id = post.id
        and media.upload_status = 'attached'
    ), '[]'::jsonb) as media
  from public.social_posts post
  join public.social_profiles author
    on author.id = post.author_id
  join public.social_profiles audience_owner
    on audience_owner.id = post.audience_owner_id
  where post.id = p_post_id
    and post.visibility = 'public'
    and not post.is_collaboration_preview
    and post.circle_id is null
    and post.post_status = 'published'
    and post.deleted_at is null
    and post.moderation_state = 'visible'
    and not exists (
      select 1
      from public.social_account_deletion_requests deletion
      where deletion.user_id in (author.id, audience_owner.id)
        and deletion.status = 'pending'
    )
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.social_home_feed_ranked_v3(p_mode text DEFAULT 'for_you'::text, p_limit integer DEFAULT 21, p_offset integer DEFAULT 0, p_seed uuid DEFAULT NULL::uuid)
 RETURNS TABLE(event_type text, post_id uuid, actor_id uuid, event_at timestamp with time zone, event_key text, rank_score double precision)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
  exists(select 1 from public.social_follows f where f.follower_id=v.id and (f.followed_id=p.author_id or (p.has_collaboration and f.followed_id=private.collaboration_coauthor(p.id)))) followed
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
  join public.social_follows f on (f.followed_id=p.author_id or (p.has_collaboration and f.followed_id=private.collaboration_coauthor(p.id))) and f.follower_id=p_recipient
  join public.social_member_preferences prefs on prefs.user_id=p_recipient and prefs.notify_following_posts is true
  where not p.is_collaboration_preview and private.participating_profile_available(p_recipient) and p.id=p_post and p.author_id<>p_recipient and p.circle_id is null and p.parent_post_id is null
   and p.reply_to_post_id is null and p.visibility in ('public','followers')
   and p.audience_owner_id=p.author_id and p.post_status='published' and p.moderation_state='visible' and p.deleted_at is null
   and (not private.collaboration_blocked(p_recipient,p.author_id) or (p.has_collaboration and
    private.collaboration_coauthor(p.id) is not null and not private.collaboration_blocked(p_recipient,private.collaboration_coauthor(p.id))))
   and not exists(select 1 from public.social_mutes m where m.muter_id=p_recipient and m.muted_id in (p.author_id,case when p.has_collaboration then private.collaboration_coauthor(p.id) end))
 );
$function$;

CREATE OR REPLACE FUNCTION public.social_home_new_posts_v1(p_mode text DEFAULT 'for_you'::text)
 RETURNS TABLE(id uuid, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select p.id,p.created_at from public.social_posts p
  where (select auth.uid()) is not null
    and p_mode in ('for_you','following')
    and p.author_id <> (select auth.uid())
    and (not p.has_collaboration or private.collaboration_coauthor(p.id) is distinct from (select auth.uid()))
    and p.parent_post_id is null and p.reply_to_post_id is null and p.circle_id is null
    and p.visibility in ('public','followers') and p.post_status='published'
    and p.deleted_at is null and p.moderation_state='visible'
    and (p_mode='for_you' or exists (
      select 1 from public.social_follows f
      where f.follower_id=(select auth.uid()) and (f.followed_id=p.author_id or (p.has_collaboration and f.followed_id=private.collaboration_coauthor(p.id)))
    ))
  order by p.created_at desc,p.id desc limit 5;
$function$;

CREATE OR REPLACE FUNCTION private.enforce_phase26_post_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  parent_row public.social_posts%rowtype;
  target_row public.social_posts%rowtype;
  caller_username text;
  allowed_reply boolean := false;
begin
  if new.parent_post_id is null then
    new.root_post_id := null;
    new.thread_depth := 0;
    new.reply_to_post_id := null;
    new.audience_owner_id := new.author_id;
  else
    select *
    into parent_row
    from public.social_posts
    where id = new.parent_post_id;

    if not found
       or parent_row.post_status <> 'published'
       or parent_row.deleted_at is not null then
      raise exception 'PHASE26_PARENT_UNAVAILABLE'
        using errcode = 'P0001';
    end if;

    if parent_row.thread_depth >= 32 then
      raise exception 'PHASE26_THREAD_DEPTH_LIMIT'
        using errcode = 'P0001';
    end if;

    if (select auth.uid()) = parent_row.author_id
       or (select auth.uid()) = private.collaboration_coauthor(coalesce(parent_row.root_post_id,parent_row.id))
       or parent_row.reply_access = 'everyone' then
      allowed_reply := true;
    elsif parent_row.reply_access = 'following' then
      allowed_reply := exists (
        select 1
        from public.social_follows follow
        where (follow.follower_id = parent_row.author_id or follow.follower_id = private.collaboration_coauthor(coalesce(parent_row.root_post_id,parent_row.id)))
          and follow.followed_id = (select auth.uid())
      );
    elsif parent_row.reply_access = 'mentioned' then
      select username
      into caller_username
      from public.social_profiles
      where id = (select auth.uid());

      allowed_reply := caller_username is not null
        and parent_row.body ~* (
          '(^|[^a-z0-9._])@'
          || replace(caller_username, '.', E'\\.')
          || '($|[^a-z0-9._])'
        );
    end if;

    if not allowed_reply then
      raise exception 'PHASE26_REPLIES_RESTRICTED'
        using errcode = '42501';
    end if;

    new.root_post_id := coalesce(parent_row.root_post_id, parent_row.id);
    new.thread_depth := parent_row.thread_depth + 1;
    new.reply_to_post_id := parent_row.id;
    new.audience_owner_id := parent_row.audience_owner_id;
    new.visibility := parent_row.visibility;
    new.circle_id := parent_row.circle_id;
    new.is_collaboration_preview := parent_row.is_collaboration_preview;
  end if;

  if new.quote_post_id is not null then
    select *
    into target_row
    from public.social_posts
    where id = new.quote_post_id;

    if not found
       or target_row.visibility <> 'public'
       or target_row.circle_id is not null
       or target_row.post_status <> 'published'
       or target_row.deleted_at is not null then
      raise exception 'PHASE25_QUOTE_TARGET_UNAVAILABLE'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.notify_followers_of_post()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.is_collaboration_preview then return new; end if;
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

    if new.is_collaboration_preview then return new; end if;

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

CREATE OR REPLACE FUNCTION public.external_index_post_v1(p_post_id uuid)
 RETURNS TABLE(post_id uuid, body text, created_at timestamp with time zone, updated_at timestamp with time zone, media_count smallint, like_count integer, comment_count integer, repost_count integer, author_username text, author_display_name text, author_avatar_key text, author_is_verified boolean, author_verification_badge_type text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    post.id,
    post.body,
    post.created_at,
    post.updated_at,
    post.media_count,
    post.like_count,
    post.comment_count,
    post.repost_count,
    author.username,
    author.display_name,
    author.avatar_key,
    author.is_verified,
    author.verification_badge_type
  from public.social_posts post
  join public.social_profiles author
    on author.id = post.author_id
  join public.social_profiles audience_owner
    on audience_owner.id = post.audience_owner_id
  where post.id = p_post_id
    and post.visibility = 'public' and not post.is_collaboration_preview
    and post.circle_id is null
    and post.post_status = 'published'
    and post.deleted_at is null
    and post.moderation_state = 'visible'
    and author.is_discoverable = true
    and author.allow_external_indexing = true
    and audience_owner.is_discoverable = true
    and audience_owner.allow_external_indexing = true
    and not exists (
      select 1
      from public.social_account_deletion_requests deletion
      where deletion.user_id in (author.id, audience_owner.id)
        and deletion.status = 'pending'
    )
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.external_index_posts_page_v1(p_offset integer DEFAULT 0, p_limit integer DEFAULT 1000)
 RETURNS TABLE(post_id uuid, updated_at timestamp with time zone, author_is_verified boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    post.id,
    post.updated_at,
    author.is_verified
  from public.social_posts post
  join public.social_profiles author
    on author.id = post.author_id
  join public.social_profiles audience_owner
    on audience_owner.id = post.audience_owner_id
  where post.visibility = 'public' and not post.is_collaboration_preview
    and post.circle_id is null
    and post.post_status = 'published'
    and post.deleted_at is null
    and post.moderation_state = 'visible'
    and author.is_discoverable = true
    and author.allow_external_indexing = true
    and audience_owner.is_discoverable = true
    and audience_owner.allow_external_indexing = true
    and not exists (
      select 1
      from public.social_account_deletion_requests deletion
      where deletion.user_id in (author.id, audience_owner.id)
        and deletion.status = 'pending'
    )
  order by author.is_verified desc, post.updated_at desc, post.id asc
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
$function$;

CREATE OR REPLACE FUNCTION public.external_index_sitemap_counts_v1()
 RETURNS TABLE(profile_count bigint, post_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    (
      select count(*)
      from public.social_profiles profile
      where profile.is_discoverable = true
        and profile.allow_external_indexing = true
        and not exists (
          select 1
          from public.social_account_deletion_requests deletion
          where deletion.user_id = profile.id
            and deletion.status = 'pending'
        )
    )::bigint as profile_count,
    (
      select count(*)
      from public.social_posts post
      join public.social_profiles author
        on author.id = post.author_id
      join public.social_profiles audience_owner
        on audience_owner.id = post.audience_owner_id
      where post.visibility = 'public' and not post.is_collaboration_preview
        and post.circle_id is null
        and post.post_status = 'published'
        and post.deleted_at is null
        and post.moderation_state = 'visible'
        and author.is_discoverable = true
        and author.allow_external_indexing = true
        and audience_owner.is_discoverable = true
        and audience_owner.allow_external_indexing = true
        and not exists (
          select 1
          from public.social_account_deletion_requests deletion
          where deletion.user_id in (author.id, audience_owner.id)
            and deletion.status = 'pending'
        )
    )::bigint as post_count;
$function$;

CREATE OR REPLACE FUNCTION public.profile_reposts_feed_phase35(p_username text, p_limit integer DEFAULT 40, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_viewer uuid := auth.uid();
  v_target_id uuid;
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 50));
  v_offset integer := greatest(0, least(coalesce(p_offset, 0), 500));
  v_items jsonb := '[]'::jsonb;
begin
  if v_viewer is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select p.id into v_target_id
  from public.social_profiles p
  where p.username = lower(trim(p_username))
  limit 1;

  if v_target_id is null then
    return jsonb_build_object('available', false, 'allowed', false, 'items', '[]'::jsonb);
  end if;

  with rows_for_page as (
    select
      p.*,
      repost.created_at as activity_at,
      a.username as author_username,
      a.display_name as author_display_name,
      a.avatar_key as author_avatar_key,
      a.updated_at as author_updated_at,
      a.is_verified as author_is_verified,
      a.verification_badge_type as author_verification_badge_type
    from public.social_reposts repost
    join public.social_posts p on p.id = repost.post_id
    left join public.social_profiles a on a.id = p.author_id
    where repost.user_id = v_target_id
      and p.circle_id is null
    order by repost.created_at desc, p.created_at desc
    limit v_limit offset v_offset
  ),
  payload as (
    select
      jsonb_build_object(
        'id', row.id,
        'author_id', row.author_id,
        'has_collaboration', row.has_collaboration or row.is_collaboration_preview,
        'creators', case when row.has_collaboration then private.collaboration_creators(row.id) else '[]'::jsonb end,
        'body', row.body,
        'audio_selection', row.audio_selection,
        'visibility', row.visibility,
        'created_at', row.created_at,
        'activity_at', row.activity_at,
        'like_count', row.like_count,
        'comment_count', row.comment_count,
        'repost_count', row.repost_count,
        'reply_to_post_id', row.reply_to_post_id,
        'parent_post_id', row.parent_post_id,
        'root_post_id', row.root_post_id,
        'thread_depth', row.thread_depth,
        'quote_post_id', row.quote_post_id,
        'media_count', row.media_count,
        'pin_position', null,
        'is_pinned', false,
        'viewer_liked', exists (
          select 1 from public.social_post_reactions reaction
          where reaction.post_id = row.id
            and reaction.user_id = v_viewer
            and reaction.reaction_type = 'like'
        ),
        'viewer_reposted', exists (
          select 1 from public.social_reposts viewer_repost
          where viewer_repost.post_id = row.id
            and viewer_repost.user_id = v_viewer
        ),
        'viewer_saved', exists (
          select 1 from public.social_saved_posts saved
          where saved.post_id = row.id
            and saved.user_id = v_viewer
        ),
        'author', jsonb_build_object(
          'username', row.author_username,
          'display_name', row.author_display_name,
          'avatar_key', row.author_avatar_key,
          'updated_at', row.author_updated_at,
          'is_verified', row.author_is_verified,
          'verification_badge_type', row.author_verification_badge_type
        ),
        'replying_to', case when row.parent_post_id is null then null else (
          select jsonb_build_object(
            'post_id', parent.id,
            'username', parent_author.username,
            'display_name', parent_author.display_name
          )
          from public.social_posts parent
          join public.social_profiles parent_author on parent_author.id = parent.author_id
          where parent.id = row.parent_post_id
          limit 1
        ) end,
        'media', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', media.id,
            'kind', media.media_kind,
            'content_type', media.content_type,
            'width', media.width,
            'height', media.height,
            'duration_ms', media.duration_ms,
            'alt_text', media.alt_text,
            'position', media.position
          ) order by media.position)
          from public.social_post_media media
          where media.post_id = row.id
            and media.upload_status = 'attached'
        ), '[]'::jsonb)
      ) as item,
      row.activity_at as sort_time
    from rows_for_page row
  )
  select coalesce(
    jsonb_agg(payload.item order by payload.sort_time desc),
    '[]'::jsonb
  )
  into v_items
  from payload;

  return jsonb_build_object(
    'available', true,
    'allowed', true,
    'items', coalesce(v_items, '[]'::jsonb),
    'limit', v_limit,
    'offset', v_offset
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.enqueue_push_delivery_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  target_recipient uuid;
  target_source_type text;
  target_source_id text;
  queued_id uuid;
  queued_dispatch_key uuid;
begin
  if tg_table_name = 'social_notifications' then
    if new.notification_type not in ('follow', 'like', 'reply', 'mention', 'reshare', 'safety', 'verification', 'trending', 'following_post', 'collaboration') then
      return new;
    end if;

    target_recipient := new.recipient_id;
    target_source_type := 'social_notification';
    target_source_id := new.id::text;
  elsif tg_table_name = 'dm_messages' then
    select case
      when conversation.member_one_id = new.sender_id then conversation.member_two_id
      else conversation.member_one_id
    end
      into target_recipient
    from public.dm_conversations conversation
    where conversation.id = new.conversation_id
      and new.sender_id in (conversation.member_one_id, conversation.member_two_id);

    if target_recipient is null or target_recipient = new.sender_id then
      return new;
    end if;

    target_source_type := 'dm_message';
    target_source_id := new.id::text;
  else
    return new;
  end if;

  if target_recipient is null then
    return new;
  end if;

  insert into public.push_delivery_queue (
    recipient_id,
    source_type,
    source_id,
    status,
    attempt_count,
    next_attempt_at
  ) values (
    target_recipient,
    target_source_type,
    target_source_id,
    'pending',
    0,
    now()
  )
  on conflict (source_type, source_id, recipient_id) do nothing
  returning id, dispatch_key into queued_id, queued_dispatch_key;

  if queued_id is not null then
    perform private.dispatch_push_delivery_v1(queued_id, queued_dispatch_key);
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.social_notification_inbox_v2(p_filter text DEFAULT 'all'::text, p_before_time timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
   when 'system' then h.notification_type in ('safety','verification','system','announcement','update','trending','circle','collaboration')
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
$function$;

-- Public previews reuse the established public-post projection, never a raw profile/post read.
create function private.collaboration_public_share(p_post uuid) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
declare base record; c public.social_post_collaborations%rowtype; a record; names jsonb:='[]';
  v uuid:=auth.uid(); masked boolean; hidden integer:=0; indexable boolean;
begin
  select * into base from public.public_share_post_v1(p_post);
  if not found then return; end if;
  select * into c from public.social_post_collaborations where post_id=p_post and status='accepted';
  if not found or private.collaboration_coauthor(p_post) is null then return next to_jsonb(base);return;end if;
  indexable:=base.search_indexable;
  for a in select p.*,p.id=c.primary_creator_id as is_primary from public.social_profiles p
    where p.id in(c.primary_creator_id,c.collaborator_id) order by p.id=c.primary_creator_id desc loop
    masked:=v is not null and private.collaboration_blocked(v,a.id);
    if masked then
      hidden:=hidden+1;
      names:=names||jsonb_build_array(jsonb_build_object('display_name','SautiLink member 2','masked',true,'primary',a.is_primary));
    else
      names:=names||jsonb_build_array(jsonb_build_object('username',a.username,'display_name',a.display_name,
        'is_verified',a.is_verified,'verification_badge_type',a.verification_badge_type,
        'has_avatar',a.avatar_key is not null,'primary',a.is_primary,'masked',false));
    end if;
    indexable:=indexable and a.is_discoverable and a.allow_external_indexing;
  end loop;
  if hidden=2 then return;end if;
  if hidden=1 and (names->0->>'masked')::boolean then names:=jsonb_build_array(names->1,names->0);end if;
  -- Public endpoints normally have no viewer session; authenticated callers get the same masking.
  if hidden>0 then
    return next (to_jsonb(base)-'author_username'-'author_display_name'-'author_avatar_key'-'author_is_verified'-'author_verification_badge_type')
      ||jsonb_build_object('creators',names,'search_indexable',false);return;
  end if;
  return next to_jsonb(base)||jsonb_build_object('creators',names,'search_indexable',indexable);
end;
$$;
create function public.public_share_post_v2(p_post_id uuid) returns setof jsonb
language sql stable security invoker set search_path='' as $$select * from private.collaboration_public_share(p_post_id);$$;
revoke all on function public.public_share_post_v2(uuid) from public;
revoke all on function private.collaboration_public_share(uuid) from public;

-- Invite delivery is re-authorized when sent, not just when queued.
create function private.collaboration_push_allowed(p_notification bigint,p_recipient uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.social_notifications n
    join public.social_post_collaborations c on c.id=n.collaboration_id
    join public.social_posts p on p.id=c.post_id
    where n.id=p_notification and n.recipient_id=p_recipient and n.notification_type='collaboration'
      and p.deleted_at is null and p.post_status='published' and p.moderation_state='visible'
      and private.participating_profile_available(p_recipient)
      and private.participating_profile_available(n.actor_id)
      and not private.collaboration_blocked(p_recipient,n.actor_id)
      and not exists(select 1 from public.social_mutes m where m.muter_id=p_recipient and m.muted_id=n.actor_id)
      and coalesce((select pref.notify_post_activity from public.social_member_preferences pref where pref.user_id=p_recipient),true)
      and (not p.is_collaboration_preview or private.collaboration_preview_member(p_recipient))
      and case n.notification_event
        when 'collaboration_invited' then c.status='pending' and c.expires_at>statement_timestamp()
        when 'collaboration_accepted' then c.status='accepted'
        when 'collaboration_declined' then c.status='declined'
        when 'collaboration_left' then c.status='left'
        when 'collaboration_removed' then c.status='removed'
        else false end);
$$;
create function public.collaboration_push_authorize_v1(p_notification bigint,p_recipient uuid) returns boolean
language sql stable security invoker set search_path='' as $$select private.collaboration_push_allowed(p_notification,p_recipient);$$;

-- Coauthors share activity, but never get copies of unrelated comments' likes or self-notifications.
alter table public.social_notifications add column collaboration_source_notification bigint
  references public.social_notifications(id) on delete cascade;
create unique index collaboration_activity_notification_once on public.social_notifications(recipient_id,collaboration_source_notification)
  where collaboration_source_notification is not null;
create function private.collaboration_share_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.social_posts%rowtype; root public.social_posts%rowtype; coauthor uuid;
begin
  if new.collaboration_source_notification is not null or new.notification_type not in ('like','reply','reshare','save','share')
    or new.post_id is null then return new;end if;
  select * into p from public.social_posts where id=new.post_id;
  if not found then return new;end if;
  if new.notification_type='reply' and p.thread_depth=1 then
    select * into root from public.social_posts where id=p.parent_post_id;
  elsif p.parent_post_id is null then root:=p;
  else return new;end if;
  if root.author_id is distinct from new.recipient_id or not root.has_collaboration then return new;end if;
  coauthor:=private.collaboration_coauthor(root.id);
  if coauthor is null or coauthor=new.actor_id or private.collaboration_blocked(coauthor,new.actor_id)
    or exists(select 1 from public.social_mutes m where m.muter_id=coauthor and m.muted_id=new.actor_id)
    or not coalesce((select pref.notify_post_activity from public.social_member_preferences pref where pref.user_id=coauthor),true)
    then return new;end if;
  insert into public.social_notifications(recipient_id,actor_id,post_id,notification_type,notification_event,event_data,collaboration_source_notification)
    values(coauthor,new.actor_id,new.post_id,new.notification_type,new.notification_event,new.event_data,new.id)
    on conflict(recipient_id,collaboration_source_notification) where collaboration_source_notification is not null do nothing;
  return new;
end;
$$;
create trigger collaboration_shared_activity after insert on public.social_notifications
  for each row execute function private.collaboration_share_activity();

create function private.collaboration_sync_marker() returns trigger
language plpgsql security definer set search_path='' as $$
declare post_ref uuid:=case when tg_op='DELETE' then old.post_id else new.post_id end;
begin
  update public.social_posts p set has_collaboration=exists(select 1 from public.social_post_collaborations c
    where c.post_id=p.id and (c.status='accepted' or (c.status='pending' and c.expires_at>clock_timestamp())))
    where p.id=post_ref;
  return case when tg_op='DELETE' then old else new end;
end;
$$;
create trigger collaboration_post_marker after insert or update of status or delete on public.social_post_collaborations
  for each row execute function private.collaboration_sync_marker();

-- Activation reaches the other creator's followers only on general-release posts.
create function private.collaboration_notify_coauthor_followers() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status<>'accepted' or old.status='accepted' then return new; end if;
  insert into public.social_notifications(recipient_id,actor_id,post_id,notification_type)
    select f.follower_id,new.collaborator_id,new.post_id,'following_post'
    from public.social_follows f join public.social_posts p on p.id=new.post_id
    join public.social_member_preferences prefs on prefs.user_id=f.follower_id and prefs.notify_following_posts
    where not p.is_collaboration_preview and f.followed_id=new.collaborator_id
      and f.follower_id not in (new.primary_creator_id,new.collaborator_id)
      and public.social_following_post_push_allowed(new.post_id,f.follower_id)
    on conflict(recipient_id,post_id) where notification_type='following_post' do nothing;
  return new;
end;
$$;
create trigger collaboration_follower_notices after update of status on public.social_post_collaborations
  for each row execute function private.collaboration_notify_coauthor_followers();

do $$declare f record;
begin
  for f in select p.oid::regprocedure identity from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('private','public') and (p.proname like 'collaboration_%' or p.proname='assert_collaboration_invitee') loop
    execute format('revoke all on function %s from public,anon,authenticated',f.identity);
  end loop;
end;$$;

grant execute on function private.collaboration_member(uuid),private.collaboration_preview_member(uuid),
  private.collaboration_coauthor(uuid),private.collaboration_post_visible(uuid),private.collaboration_reply_visible(uuid,uuid),
  private.collaboration_invite(uuid,uuid),private.collaboration_respond(uuid,text),private.collaboration_state(uuid,uuid),
  private.collaboration_creators(uuid),private.collaboration_publish_status(uuid),
  private.collaboration_publish(uuid,uuid,text,text,text,jsonb,jsonb,text) to authenticated;
grant execute on function public.collaboration_capabilities_v1(),public.collaboration_search_v1(text),
  public.collaboration_invite_v1(uuid,uuid),public.collaboration_respond_v1(uuid,text),
  public.collaboration_state_v1(uuid,uuid),public.collaboration_publish_status_v1(uuid),
  public.collaboration_profile_post_count_v1(uuid),
  public.collaboration_publish_v1(uuid,uuid,text,text,text,jsonb,jsonb,text) to authenticated;

grant execute on function private.collaboration_public_share(uuid),public.public_share_post_v2(uuid) to anon,authenticated,service_role;
grant execute on function private.collaboration_push_allowed(bigint,uuid),public.collaboration_push_authorize_v1(bigint,uuid) to service_role;

do $$begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('collaboration-invites-expire','*/5 * * * *','select private.collaboration_expire();');
  end if;
end;$$;
commit;
