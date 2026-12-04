-- Run after the disposable fixture and the actual comment-edit migration.
begin;
insert into public.social_posts(id,author_id,body,parent_post_id,root_post_id) values
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010','Root',null,null),
('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010','Original','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),
('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000010','Nested','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000010',true);
do $$ declare r record; original_time timestamptz; changed integer; begin
  assert not has_function_privilege('anon','public.edit_social_comment_once(uuid,text)','execute'), 'Anon must not edit';
  assert not has_function_privilege('anon','private.edit_social_comment_once(uuid,text)','execute'), 'Private function must not be public';
  select created_at into original_time from public.social_posts where id='00000000-0000-4000-8000-000000000002';
  select * into r from public.edit_social_comment_once('00000000-0000-4000-8000-000000000002','Original');
  assert r.edit_count=0 and r.edited_at is null, 'Unchanged text must not spend an edit';
  begin
    perform public.edit_social_comment_once('00000000-0000-4000-8000-000000000002',' ');
    raise exception 'Empty body was accepted';
  exception when others then if sqlerrm <> 'COMMENT_EDIT_BODY_REQUIRED' then raise; end if; end;
  begin
    perform public.edit_social_comment_once('00000000-0000-4000-8000-000000000002',repeat('a',501));
    raise exception 'Oversize body was accepted';
  exception when others then if sqlerrm <> 'COMMENT_EDIT_BODY_TOO_LONG' then raise; end if; end;
  select * into r from public.edit_social_comment_once('00000000-0000-4000-8000-000000000002','  Updated  ');
  assert r.body='Updated' and r.edit_count=1 and r.edited_at is not null, 'First edit must be confirmed';
  assert r.created_at=original_time, 'Edit must preserve original post time';
  select * into r from public.edit_social_comment_once('00000000-0000-4000-8000-000000000002','Updated');
  assert r.edit_count=1, 'Retry must confirm the same edit';
  begin
    perform public.edit_social_comment_once('00000000-0000-4000-8000-000000000002','Second change');
    raise exception 'Second edit was accepted';
  exception when others then if sqlerrm <> 'COMMENT_ALREADY_EDITED' then raise; end if; end;
  update public.social_posts set body='Bypass',edit_count=0,edited_at=null where id='00000000-0000-4000-8000-000000000002';
  get diagnostics changed = row_count;
  assert changed=0, 'Direct PATCH must not bypass the RPC';
  select * into r from public.edit_social_comment_once('00000000-0000-4000-8000-000000000003','Updated reply');
  assert r.edit_count=1, 'Nested replies get their own single edit';
  begin
    perform public.edit_social_comment_once('00000000-0000-4000-8000-000000000001','Root change');
    raise exception 'Root post was accepted by comment RPC';
  exception when others then if sqlerrm <> 'COMMENT_EDIT_UNAVAILABLE' then raise; end if; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000020',true);
  begin
    perform public.edit_social_comment_once('00000000-0000-4000-8000-000000000002','Other author');
    raise exception 'Other author was accepted';
  exception when others then if sqlerrm <> 'COMMENT_EDIT_UNAVAILABLE' then raise; end if; end;
  perform set_config('request.jwt.claim.sub','',true);
  begin
    perform public.edit_social_comment_once('00000000-0000-4000-8000-000000000002','Anonymous');
    raise exception 'Missing session was accepted';
  exception when others then if sqlerrm <> 'COMMENT_EDIT_AUTH_REQUIRED' then raise; end if; end;
end $$;
reset role;
update public.social_posts set deleted_at=now() where id='00000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000010',true);
do $$ begin
  begin
    perform public.edit_social_comment_once('00000000-0000-4000-8000-000000000002','Unavailable root');
    raise exception 'Unavailable root was accepted';
  exception when others then if sqlerrm <> 'COMMENT_EDIT_UNAVAILABLE' then raise; end if; end;
end $$;
rollback;
