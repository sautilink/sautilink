-- Preserve the existing NOT NULL expiry contract when attaching collaboration media.
-- Attached rows are excluded from unattached-upload cleanup by their post/status fields.
begin;
create or replace function private.collaboration_publish(p_request uuid,p_invitee uuid,p_body text,p_visibility text,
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
      alt_text=left(coalesce(item->>'alt_text',''),1000),attached_at=clock_timestamp()
      where id=(item->>'id')::uuid and owner_id=v and post_id is null and upload_status='ready';
    if not found then raise exception 'COLLABORATION_MEDIA_CHANGED' using errcode='40001'; end if;
    media_position:=media_position+1;
  end loop;
  invitation:=private.collaboration_invite(p.id,p_invitee);
  select * into p from public.social_posts where id=p.id;
  return to_jsonb(p);
end;
$$;
commit;
