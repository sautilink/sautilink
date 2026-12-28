begin;

-- Keep the privileged write outside the exposed schema. There is deliberately
-- no owner UPDATE policy: a direct table PATCH must not bypass the edit limit.
create or replace function private.edit_social_comment_once(p_comment_id uuid, p_body text)
returns table(id uuid, body text, created_at timestamptz, updated_at timestamptz,
  edited_at timestamptz, edit_count smallint)
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_comment public.social_posts%rowtype;
begin
  if v_user is null then raise exception using message = 'COMMENT_EDIT_AUTH_REQUIRED'; end if;
  if v_body = '' then raise exception using message = 'COMMENT_EDIT_BODY_REQUIRED'; end if;
  if char_length(v_body) > 500 then raise exception using message = 'COMMENT_EDIT_BODY_TOO_LONG'; end if;

  select * into v_comment from public.social_posts as post
  where post.id = p_comment_id and post.author_id = v_user
    and post.parent_post_id is not null and post.circle_id is null
    and post.post_status = 'published' and post.deleted_at is null
    and post.moderation_state = 'visible'
  for update;
  if not found then raise exception using message = 'COMMENT_EDIT_UNAVAILABLE'; end if;

  -- An identical retry confirms the saved state without spending another edit.
  if v_body = v_comment.body then
    return query select v_comment.id, v_comment.body, v_comment.created_at,
      v_comment.updated_at, v_comment.edited_at, v_comment.edit_count;
    return;
  end if;
  if v_comment.edit_count >= 1 then raise exception using message = 'COMMENT_ALREADY_EDITED'; end if;

  return query update public.social_posts as post
    set body = v_body, edit_count = 1, edited_at = clock_timestamp(), updated_at = clock_timestamp()
    where post.id = p_comment_id and post.author_id = v_user and post.edit_count = 0
    returning post.id, post.body, post.created_at, post.updated_at, post.edited_at, post.edit_count;
  if not found then raise exception using message = 'COMMENT_ALREADY_EDITED'; end if;
end;
$$;
revoke all on function private.edit_social_comment_once(uuid,text) from public, anon;
grant execute on function private.edit_social_comment_once(uuid,text) to authenticated;

create or replace function public.edit_social_comment_once(p_comment_id uuid, p_body text)
returns table(id uuid, body text, created_at timestamptz, updated_at timestamptz,
  edited_at timestamptz, edit_count smallint)
language plpgsql security invoker set search_path = pg_catalog, public
as $$
begin
  -- Resolve the comment, parent and root under the caller's existing RLS first.
  if auth.uid() is null then raise exception using message = 'COMMENT_EDIT_AUTH_REQUIRED'; end if;
  if not exists (
    select 1 from public.social_posts c
    join public.social_posts parent on parent.id = c.parent_post_id
    join public.social_posts root on root.id = c.root_post_id
    where c.id = p_comment_id and c.author_id = auth.uid() and c.circle_id is null
      and c.post_status = 'published' and c.deleted_at is null and c.moderation_state = 'visible'
      and parent.post_status = 'published' and parent.deleted_at is null and parent.moderation_state = 'visible'
      and root.post_status = 'published' and root.deleted_at is null and root.moderation_state = 'visible'
  ) then raise exception using message = 'COMMENT_EDIT_UNAVAILABLE'; end if;
  return query select * from private.edit_social_comment_once(p_comment_id, p_body);
end;
$$;
revoke all on function public.edit_social_comment_once(uuid,text) from public, anon;
grant execute on function public.edit_social_comment_once(uuid,text) to authenticated;

comment on function public.edit_social_comment_once(uuid,text) is
  'An authenticated author may change a visible non-Room comment or reply once; row locking enforces the existing edit_count limit.';

commit;
