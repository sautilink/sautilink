-- Chronological publication pointers only. The ranked feed and its weights are unchanged.
begin;
create function public.social_home_new_posts_v1(p_mode text default 'for_you')
returns table(id uuid, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select p.id,p.created_at from public.social_posts p
  where (select auth.uid()) is not null
    and p_mode in ('for_you','following')
    and p.author_id <> (select auth.uid())
    and p.parent_post_id is null and p.reply_to_post_id is null and p.circle_id is null
    and p.visibility in ('public','followers') and p.post_status='published'
    and p.deleted_at is null and p.moderation_state='visible'
    and (p_mode='for_you' or exists (
      select 1 from public.social_follows f
      where f.follower_id=(select auth.uid()) and f.followed_id=p.author_id
    ))
  order by p.created_at desc,p.id desc limit 5;
$$;
revoke all on function public.social_home_new_posts_v1(text) from public,anon;
grant execute on function public.social_home_new_posts_v1(text) to authenticated;
comment on function public.social_home_new_posts_v1(text) is
  'Caller-RLS chronological root-post pointers for New Posts. No ranking, media grants, writes or caller-supplied viewer.';
commit;
