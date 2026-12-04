-- Only for a fresh disposable PostgreSQL database. Never changes an app database.
do $$ begin
  if to_regclass('public.social_posts') is not null then
    raise exception 'This fixture requires an empty disposable database';
  end if;
end $$;
create role authenticated;
create role anon;
create schema auth;
create schema private;
grant usage on schema auth, private to authenticated;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create table public.social_posts (
  id uuid primary key, author_id uuid not null, body text not null,
  parent_post_id uuid, root_post_id uuid, circle_id uuid,
  post_status text not null default 'published', moderation_state text not null default 'visible',
  deleted_at timestamptz, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), edited_at timestamptz,
  edit_count smallint not null default 0 check(edit_count between 0 and 1),
  check((edit_count=0 and edited_at is null) or (edit_count=1 and edited_at is not null))
);
alter table public.social_posts enable row level security;
grant select,update on public.social_posts to authenticated;
create policy visible_comments on public.social_posts for select to authenticated
  using(deleted_at is null and post_status='published' and moderation_state='visible');
