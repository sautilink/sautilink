-- Enforce new writes/actual text changes only. No existing rows are rewritten or scanned.
begin;
create schema if not exists private;

create or replace function private.content_limit_error(p_body text,p_kind text)
returns text language plpgsql immutable security invoker set search_path='' as $$
declare body_text text:=btrim(coalesce(p_body,'')); social_text text; tag_count integer;
begin
 if p_kind='message' then
  body_text:=regexp_replace(body_text,E'^(Replied to your story|Shared a story reply)\\nhttps://sautilink\\.com/stories/[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}\\n\\n','');
 end if;
 if p_kind in ('message','room','comment') and char_length(body_text)>500 then
  return case p_kind when 'comment' then 'Comments must be 500 characters or fewer.'
   when 'room' then 'Room messages must be 500 characters or fewer.' else 'Keep messages within 500 characters.' end;
 end if;
 if p_kind='post' then
  if char_length(body_text)>2000 then return 'Post text must be 2,000 characters or fewer.'; end if;
  -- URL fragments and email addresses are not social tags. Quotas count occurrences.
  social_text:=regexp_replace(body_text,'(https?://|www\.)[^[:space:]<>]+',' ','gi');
  social_text:=regexp_replace(social_text,'[a-zA-Z0-9][a-zA-Z0-9._%+!-]*@[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+',' ','g');
  select count(*) into tag_count from regexp_matches(social_text,'(?<![[:alnum:]])#[[:alnum:]_]+','g');
  if tag_count>5 then return 'Use up to 5 hashtags per post.'; end if;
  select count(*) into tag_count from regexp_matches(social_text,'(?<![[:alnum:]@.])@[a-zA-Z0-9][a-zA-Z0-9._]{2,29}(?![a-zA-Z0-9._])','g');
  if tag_count>10 then return 'Use up to 10 mentions per post.'; end if;
 end if;
 return null;
end;
$$;
revoke all on function private.content_limit_error(text,text) from public,anon;
grant execute on function private.content_limit_error(text,text) to authenticated,service_role;

create or replace function private.enforce_profile_content_limits_v1()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  -- Provider-derived initial names may be longer; keep OAuth/bootstrap working.
  -- Explicit name edits are rejected rather than silently truncated below.
  if char_length(btrim(new.display_name))>30 then new.display_name:=left(btrim(new.display_name),30); end if;
  if char_length(new.username)>20 then raise exception 'Username must be 20 characters or fewer.' using errcode='22023'; end if;
  if char_length(new.bio)>200 then raise exception 'Bio must be 200 characters or fewer.' using errcode='22023'; end if;
 else
  if new.bio is distinct from old.bio and char_length(new.bio)>200 then
   raise exception 'Bio must be 200 characters or fewer.' using errcode='22023'; end if;
  if new.display_name is distinct from old.display_name and char_length(btrim(new.display_name))>30 then
   raise exception 'Display name must be 30 characters or fewer.' using errcode='22023'; end if;
  if new.username is distinct from old.username and char_length(new.username)>20 then
   raise exception 'Username must be 20 characters or fewer.' using errcode='22023'; end if;
 end if;
 return new;
end;
$$;
revoke all on function private.enforce_profile_content_limits_v1() from public,anon;
grant execute on function private.enforce_profile_content_limits_v1() to authenticated,service_role;
create trigger zz_profile_content_limits_v1 before insert or update of bio,display_name,username
 on public.social_profiles for each row execute function private.enforce_profile_content_limits_v1();

create or replace function private.enforce_post_content_limits_v1()
returns trigger language plpgsql security invoker set search_path='' as $$
declare problem text;
begin
 if tg_op='UPDATE' and new.body is not distinct from old.body then return new; end if;
 problem:=private.content_limit_error(new.body,case when new.circle_id is not null then 'room'
  when new.parent_post_id is not null or new.reply_to_post_id is not null then 'comment' else 'post' end);
 if problem is not null then raise exception '%',problem using errcode='22023'; end if;
 return new;
end;
$$;
revoke all on function private.enforce_post_content_limits_v1() from public,anon;
grant execute on function private.enforce_post_content_limits_v1() to authenticated,service_role;
create trigger zz_post_content_limits_v1 before insert or update of body
 on public.social_posts for each row execute function private.enforce_post_content_limits_v1();

create or replace function private.enforce_dm_content_limits_v1()
returns trigger language plpgsql security invoker set search_path='' as $$
declare problem text;
begin
 if tg_op='UPDATE' and new.body is not distinct from old.body then return new; end if;
 problem:=private.content_limit_error(new.body,'message');
 if problem is not null then raise exception '%',problem using errcode='22023'; end if;
 return new;
end;
$$;
revoke all on function private.enforce_dm_content_limits_v1() from public,anon;
grant execute on function private.enforce_dm_content_limits_v1() to authenticated,service_role;
create trigger zz_dm_content_limits_v1 before insert or update of body
 on public.dm_messages for each row execute function private.enforce_dm_content_limits_v1();

-- Verified accounts queue name requests instead of immediately updating their profile.
create or replace function private.enforce_identity_request_limits_v1()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and new.requested_name is not distinct from old.requested_name then return new; end if;
 if char_length(btrim(new.requested_name))>30 then
  raise exception 'Display name must be 30 characters or fewer.' using errcode='22023'; end if;
 return new;
end;
$$;
revoke all on function private.enforce_identity_request_limits_v1() from public,anon;
grant execute on function private.enforce_identity_request_limits_v1() to authenticated,service_role;
create trigger zz_identity_request_limits_v1 before insert or update of requested_name
 on public.social_identity_change_requests for each row execute function private.enforce_identity_request_limits_v1();
commit;
