-- Discoverability controls search, not attribution of public participation.
-- No account_profiles columns or anonymous profile permissions are added.
begin;

create or replace function private.participating_profile_available(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.social_profiles p join auth.users u on u.id = p.id
    where p.id = p_user and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
  ) and not exists (
    select 1 from public.social_account_deletion_requests d
    where d.user_id = p_user and d.status in ('pending', 'completed')
  );
$$;
revoke all on function private.participating_profile_available(uuid) from public, anon;
grant execute on function private.participating_profile_available(uuid) to authenticated;

alter policy social_profiles_select_phase18_authenticated
on public.social_profiles to authenticated using (
  (select auth.uid()) = id or (
    private.participating_profile_available(id)
    and not exists (
      select 1 from public.social_blocks b
      where (b.blocker_id = social_profiles.id and b.blocked_id = (select auth.uid()))
         or (b.blocked_id = social_profiles.id and b.blocker_id = (select auth.uid()))
    )
  )
);
alter policy social_posts_select_phase29_authenticated
  on public.social_posts
  to authenticated
  using (
    post_status = 'published'
    and deleted_at is null
    and (
      moderation_state = 'visible'
      or author_id = (select auth.uid())
      or ((select private.phase29_staff_role()) is not null and exists (select 1 from public.social_reports report where report.target_type = 'post' and report.target_id = social_posts.id::text))
    )
    and (
      (
        visibility = 'public'
        and circle_id is null
        and (
          (select auth.uid()) = audience_owner_id
          or exists (
            select 1 from public.social_profiles root_owner
            where root_owner.id = social_posts.audience_owner_id
              and private.participating_profile_available(root_owner.id)
          )
        )
        and (
          (select auth.uid()) = author_id
          or exists (
            select 1 from public.social_profiles author_profile
            where author_profile.id = social_posts.author_id
              and private.participating_profile_available(author_profile.id)
          )
          or ((select private.phase29_staff_role()) is not null)
        )
      )
      or (
        visibility = 'followers'
        and circle_id is null
        and (
          (select auth.uid()) = audience_owner_id
          or exists (
            select 1 from public.social_follows follow
            where follow.follower_id = (select auth.uid())
              and follow.followed_id = social_posts.audience_owner_id
          )
          or ((select private.phase29_staff_role()) is not null)
        )
        and (
          (select auth.uid()) = author_id
          or exists (
            select 1 from public.social_profiles author_profile
            where author_profile.id = social_posts.author_id
              and private.participating_profile_available(author_profile.id)
          )
          or ((select private.phase29_staff_role()) is not null)
        )
      )
      or (
        visibility = 'circle'
        and circle_id is not null
        and (
          exists (
            select 1 from public.social_circle_members membership
            where membership.circle_id = social_posts.circle_id
              and membership.member_id = (select auth.uid())
          )
          or ((select private.phase29_staff_role()) is not null)
        )
      )
    )
    and (
      ((select private.phase29_staff_role()) is not null and exists (select 1 from public.social_reports report where report.target_type = 'post' and report.target_id = social_posts.id::text))
      or not exists (
        select 1
        from public.social_blocks block
        where
          (block.blocker_id = (select auth.uid())
            and block.blocked_id = any (array[social_posts.author_id, social_posts.audience_owner_id]))
          or
          (block.blocked_id = (select auth.uid())
            and block.blocker_id = any (array[social_posts.author_id, social_posts.audience_owner_id]))
      )
    )
    and (
      ((select private.phase29_staff_role()) is not null and exists (select 1 from public.social_reports report where report.target_type = 'post' and report.target_id = social_posts.id::text))
      or not exists (
        select 1
        from public.social_mutes mute
        where mute.muter_id = (select auth.uid())
          and mute.muted_id = any (array[social_posts.author_id, social_posts.audience_owner_id])
      )
    )
  );

alter policy social_post_comments_select_phase29_authenticated
  on public.social_post_comments
  to authenticated
  using (
    exists (select 1 from public.social_posts post where post.id = social_post_comments.post_id)
    and (
      moderation_state = 'visible'
      or author_id = (select auth.uid())
      or ((select private.phase29_staff_role()) is not null and exists (select 1 from public.social_reports report where report.target_type = 'comment' and report.target_id = social_post_comments.id::text))
    )
    and (
      (select auth.uid()) = author_id
      or exists (
        select 1 from public.social_profiles profile
        where profile.id = social_post_comments.author_id
          and private.participating_profile_available(profile.id)
      )
      or ((select private.phase29_staff_role()) is not null and exists (select 1 from public.social_reports report where report.target_type = 'comment' and report.target_id = social_post_comments.id::text))
    )
    and (
      ((select private.phase29_staff_role()) is not null and exists (select 1 from public.social_reports report where report.target_type = 'comment' and report.target_id = social_post_comments.id::text))
      or not exists (
        select 1 from public.social_blocks block
        where
          (block.blocker_id = (select auth.uid()) and block.blocked_id = social_post_comments.author_id)
          or
          (block.blocker_id = social_post_comments.author_id and block.blocked_id = (select auth.uid()))
      )
    )
    and (
      ((select private.phase29_staff_role()) is not null and exists (select 1 from public.social_reports report where report.target_type = 'comment' and report.target_id = social_post_comments.id::text))
      or not exists (
        select 1 from public.social_mutes mute
        where mute.muter_id = (select auth.uid())
          and mute.muted_id = social_post_comments.author_id
      )
    )
  );

create or replace function private.profile_activity_allowed_phase33(p_target uuid, p_kind text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_viewer uuid := auth.uid();
  v_visibility text;
begin
  if v_viewer is null or p_target is null then
    return false;
  end if;

  if v_viewer = p_target then
    return true;
  end if;

  if not exists (
    select 1 from public.social_profiles target
    where target.id = p_target and private.participating_profile_available(target.id)
  ) then
    return false;
  end if;

  if exists (
    select 1 from public.social_blocks block
    where (block.blocker_id = v_viewer and block.blocked_id = p_target)
       or (block.blocker_id = p_target and block.blocked_id = v_viewer)
  ) then
    return false;
  end if;

  select case
    when p_kind = 'likes' then pref.likes_visibility
    when p_kind = 'saves' then pref.saves_visibility
    when p_kind = 'hashtags' then pref.hashtags_visibility
    else 'private'
  end
  into v_visibility
  from public.social_profile_activity_preferences pref
  where pref.user_id = p_target;

  v_visibility := coalesce(v_visibility, 'private');

  if v_visibility = 'public' then
    return true;
  end if;

  if v_visibility = 'followers' then
    return exists (
      select 1 from public.social_follows follow
      where follow.follower_id = v_viewer
        and follow.followed_id = p_target
    );
  end if;

  return false;
end;
$$;

commit;
