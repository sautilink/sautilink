-- Keep transport availability separate from search discoverability.
-- Existing worker credential, source ownership, moderation, deletion and
-- account-availability checks remain. No Story audience or public grants change.
begin;

create or replace function private.stories_video_backfill_v1(p_worker_key text,p_after uuid default null,p_limit integer default 25) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  perform private.story_assert_worker(p_worker_key);
  if p_limit is null or p_limit not between 1 and 100 then raise exception 'INVALID_MEDIA_SCAN_LIMIT' using errcode='22023'; end if;
  select coalesce(jsonb_agg(x.payload order by x.id),'[]'::jsonb) into v_result from (
    select m.id,jsonb_build_object('id',m.id,'owner_id',m.owner_id,'post_id',m.post_id,'object_key',m.object_key,
      'duration_ms',m.duration_ms,'media_kind',m.media_kind,'upload_status',m.upload_status,'size_bytes',m.size_bytes,'width',m.width,'height',m.height) as payload
    from public.social_post_media m join public.social_posts p on p.id=m.post_id
    where m.media_kind='video' and m.upload_status='attached' and p.post_status='published' and p.deleted_at is null and p.moderation_state='visible'
      and m.owner_id=p.author_id and m.object_key='sauti/'||m.owner_id::text||'/'||m.id::text||'.mp4'
      and private.story_account_available(m.owner_id) and (p_after is null or m.id>p_after)
    order by m.id limit p_limit
  ) x;
  return v_result;
end;
$$;

create or replace function private.stories_asset_state_v1(p_worker_key text,p_kind text,p_id uuid) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  perform private.story_assert_worker(p_worker_key);
  if p_kind='story' then return exists(select 1 from private.stories s where s.id=p_id and s.cleaned_at is null and s.deleted_at is null
    and ((s.status='pending' and s.upload_expires_at>now()) or (s.status='published' and s.expires_at>now())) and private.story_account_available(s.owner_id));
  elsif p_kind='post' then return exists(select 1 from public.social_post_media m join public.social_posts p on p.id=m.post_id
    where m.id=p_id and m.media_kind='video' and m.upload_status='attached' and p.post_status='published' and p.deleted_at is null
      and p.moderation_state='visible' and m.owner_id=p.author_id and m.object_key='sauti/'||m.owner_id::text||'/'||m.id::text||'.mp4'
      and private.story_account_available(m.owner_id));
  else raise exception 'INVALID_MEDIA_KIND' using errcode='22023'; end if;
end;
$$;

commit;
