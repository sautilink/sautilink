-- This guard is used by Home as well as Rooms. Home supports ten attachments;
-- Room submission limits remain enforced by their separate submission RPC.
create or replace function public.room_held_media_uploads(p_media_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if coalesce(cardinality(p_media_ids),0)>10 then raise exception 'INVALID_MEDIA'; end if;
  return (select coalesce(jsonb_agg(l.media_id),'[]'::jsonb)
    from private.room_post_submission_media l
    join public.social_post_media m on m.id=l.media_id
    where m.owner_id=auth.uid() and m.id=any(p_media_ids));
end;
$$;
revoke all on function public.room_held_media_uploads(uuid[]) from public, anon;
grant execute on function public.room_held_media_uploads(uuid[]) to authenticated;
