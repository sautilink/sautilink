-- Original feed media publication is one transaction, with exact-payload retry recovery.
-- Room/quote/collaboration publishing and existing RLS/grants remain unchanged.
begin;
create function private.publish_original_media_post(p_request uuid,p_body text,p_visibility text,
  p_reply_access text,p_media jsonb,p_audio jsonb,p_worker_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v uuid:=auth.uid(); p public.social_posts%rowtype; m public.social_post_media%rowtype;
  item jsonb; n integer; ordinal integer:=0;
begin
  perform private.story_assert_worker(p_worker_key);
  if v is null then raise exception 'MEDIA_POST_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_request is null or p_visibility is null or p_visibility not in ('public','followers')
    or p_reply_access is null or p_reply_access not in ('everyone','following','mentioned')
    or p_media is null or jsonb_typeof(p_media)<>'array' or char_length(coalesce(p_body,''))>2000 then
    raise exception 'MEDIA_POST_INVALID' using errcode='22023'; end if;
  n:=jsonb_array_length(p_media);
  if n not between 1 and 10 or (select count(distinct value->>'id') from jsonb_array_elements(p_media))<>n then
    raise exception 'MEDIA_POST_INVALID' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v::text||p_request::text,76231));
  select * into p from public.social_posts where author_id=v and client_request_id=p_request for update;
  if found then
    if p.circle_id is not null or p.parent_post_id is not null or p.quote_post_id is not null
      or p.has_collaboration or p.post_status<>'published' or p.deleted_at is not null or p.moderation_state<>'visible'
      or p.body is distinct from btrim(coalesce(p_body,'')) or p.visibility<>p_visibility
      or p.reply_access<>p_reply_access or p.audio_selection is distinct from p_audio or p.media_count<>n
      or (select coalesce(jsonb_agg(jsonb_build_object('id',id,'alt_text',coalesce(alt_text,'')) order by position),'[]')
          from public.social_post_media where post_id=p.id and upload_status='attached') is distinct from p_media then
      raise exception 'MEDIA_POST_REQUEST_CHANGED' using errcode='22023'; end if;
  else
    perform 1 from public.social_post_media where id in (select (value->>'id')::uuid from jsonb_array_elements(p_media))
      order by id for update;
    for item in select value from jsonb_array_elements(p_media) loop
      select * into m from public.social_post_media where id=(item->>'id')::uuid and owner_id=v
        and post_id is null and upload_status='ready' and expires_at>clock_timestamp();
      if not found or m.media_kind not in ('image','video') or m.width is null or m.height is null
        or m.width<1 or m.height<1 or char_length(coalesce(item->>'alt_text',''))>1000 then
        raise exception 'MEDIA_POST_NOT_READY' using errcode='22023'; end if;
    end loop;
    -- These immutable root fields match the existing authenticated root INSERT policy.
    insert into public.social_posts(author_id,audience_owner_id,body,visibility,reply_access,post_status,
      media_count,audio_selection,client_request_id,thread_depth)
      values(v,v,btrim(coalesce(p_body,'')),p_visibility,p_reply_access,'published',n,p_audio,p_request,0)
      returning * into p;
    for item in select value from jsonb_array_elements(p_media) loop
      update public.social_post_media set post_id=p.id,upload_status='attached',position=ordinal,
        alt_text=coalesce(item->>'alt_text',''),attached_at=clock_timestamp()
        where id=(item->>'id')::uuid and owner_id=v and post_id is null and upload_status='ready';
      if not found then raise exception 'MEDIA_POST_CHANGED' using errcode='40001'; end if;
      ordinal:=ordinal+1;
    end loop;
  end if;
  return jsonb_build_object('id',p.id,'author_id',p.author_id,'body',p.body,'visibility',p.visibility,
    'reply_access',p.reply_access,'circle_id',p.circle_id,'quote_post_id',p.quote_post_id,
    'media_count',p.media_count,'created_at',p.created_at,'audio_selection',p.audio_selection);
end;
$$;
revoke all on function private.publish_original_media_post(uuid,text,text,text,jsonb,jsonb,text) from public,anon;
grant execute on function private.publish_original_media_post(uuid,text,text,text,jsonb,jsonb,text) to authenticated;
create function public.publish_original_media_post_v1(p_request uuid,p_body text,p_visibility text,
  p_reply_access text,p_media jsonb,p_audio jsonb,p_worker_key text) returns jsonb
language sql security invoker set search_path='' as $$
  select private.publish_original_media_post(p_request,p_body,p_visibility,p_reply_access,p_media,p_audio,p_worker_key);
$$;
revoke all on function public.publish_original_media_post_v1(uuid,text,text,text,jsonb,jsonb,text) from public,anon;
grant execute on function public.publish_original_media_post_v1(uuid,text,text,text,jsonb,jsonb,text) to authenticated;

-- Caller RLS still governs status recovery; no privileged projection or pending upload is exposed.
create function public.original_media_post_status_v1(p_request uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('post',jsonb_build_object('id',p.id,'author_id',p.author_id,'body',p.body,
    'visibility',p.visibility,'reply_access',p.reply_access,'circle_id',p.circle_id,'quote_post_id',p.quote_post_id,
    'media_count',p.media_count,'created_at',p.created_at,'audio_selection',p.audio_selection),
    'media',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'alt_text',coalesce(m.alt_text,'')) order by m.position),'[]')
      from public.social_post_media m where m.post_id=p.id and m.upload_status='attached'))
  from public.social_posts p where p.author_id=auth.uid() and p.client_request_id=p_request
    and p.circle_id is null and p.parent_post_id is null and p.quote_post_id is null and not p.has_collaboration
    and p.media_count>0 and p.post_status='published' and p.deleted_at is null and p.moderation_state='visible';
$$;
revoke all on function public.original_media_post_status_v1(uuid) from public,anon;
grant execute on function public.original_media_post_status_v1(uuid) to authenticated;
commit;
