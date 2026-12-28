-- First-party, aggregate-only analytics. No IP address, URL, message or device fingerprint is stored.
create table public.platform_measurement_config(id boolean primary key default true check(id),started_at timestamptz not null default now());
insert into public.platform_measurement_config(id) values(true);
create table public.platform_member_days(
 user_id uuid not null references auth.users(id) on delete cascade,
 activity_day date not null,platform text not null check(platform in ('android','web','ios')),
 first_seen_at timestamptz not null default now(),last_seen_at timestamptz not null default now(),
 primary key(activity_day,user_id,platform)
);
create index platform_member_recent on public.platform_member_days(last_seen_at desc);
create table public.platform_guest_days(
 visit_id uuid not null,activity_day date not null,first_seen_at timestamptz not null default now(),last_seen_at timestamptz not null default now(),
 primary key(activity_day,visit_id)
);
alter table public.platform_member_days enable row level security;
alter table public.platform_guest_days enable row level security;
alter table public.platform_measurement_config enable row level security;
revoke all on public.platform_member_days,public.platform_guest_days,public.platform_measurement_config from public,anon,authenticated;
grant select,insert,update,delete on public.platform_member_days,public.platform_guest_days,public.platform_measurement_config to service_role;

create function public.platform_activity_ping_v1(p_platform text) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid:=auth.uid();
begin
 if v is null or p_platform is null or p_platform not in ('android','web','ios') or not private.participating_profile_available(v) then raise exception 'PLATFORM_MEMBER_REQUIRED' using errcode='42501'; end if;
 insert into public.platform_member_days(user_id,activity_day,platform) values(v,(clock_timestamp() at time zone 'Africa/Dar_es_Salaam')::date,p_platform)
 on conflict(activity_day,user_id,platform) do update set last_seen_at=excluded.last_seen_at where public.platform_member_days.last_seen_at<clock_timestamp()-interval '4 minutes';
 return true;
end; $$;
create function public.platform_guest_visit_v1(p_visit_id uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if p_visit_id is null then return false; end if;
 insert into public.platform_guest_days(visit_id,activity_day) values(p_visit_id,(clock_timestamp() at time zone 'Africa/Dar_es_Salaam')::date)
 on conflict(activity_day,visit_id) do update set last_seen_at=excluded.last_seen_at where public.platform_guest_days.last_seen_at<clock_timestamp()-interval '4 minutes';
 return true;
end; $$;
create function public.staff_platform_analytics_v1(p_actor uuid,p_start date default null,p_end date default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare today date:=(clock_timestamp() at time zone 'Africa/Dar_es_Salaam')::date; first_day date; last_day date; from_time timestamptz; until_time timestamptz; tracking_started timestamptz; result jsonb;
begin
 if not exists(select 1 from public.staff_members where user_id=p_actor and active and role in ('super_admin','admin','auditor')) then raise exception 'PLATFORM_ANALYTICS_FORBIDDEN' using errcode='42501'; end if;
 first_day:=coalesce(p_start,today-6);last_day:=coalesce(p_end,today);
 if last_day<first_day or last_day>today or last_day-first_day>365 then raise exception 'PLATFORM_INVALID_DATE_RANGE'; end if;
 from_time:=first_day::timestamp at time zone 'Africa/Dar_es_Salaam';until_time:=(last_day+1)::timestamp at time zone 'Africa/Dar_es_Salaam';
 select started_at into tracking_started from public.platform_measurement_config where id;
 with activity as materialized(select * from public.platform_member_days where activity_day between first_day and last_day),
 guests as materialized(select * from public.platform_guest_days where activity_day between first_day and last_day),
 registrations as materialized(select created_at from public.social_profiles where created_at>=from_time and created_at<until_time),
 content as materialized(select created_at,reply_to_post_id,media_count from public.social_posts where created_at>=from_time and created_at<until_time),
 days as (select generate_series(first_day::timestamp,last_day::timestamp,interval '1 day')::date as metric_day)
 select jsonb_build_object('timezone','Africa/Dar_es_Salaam','generated_at',clock_timestamp(),'tracking_started_at',tracking_started,'start_date',first_day,'end_date',last_day,
 'summary',jsonb_build_object(
   'active_members',case when last_day<(tracking_started at time zone 'Africa/Dar_es_Salaam')::date then null else (select count(distinct user_id) from activity) end,
   'guest_web_sessions',case when last_day<(tracking_started at time zone 'Africa/Dar_es_Salaam')::date then null else (select count(distinct visit_id) from guests) end,
   'new_profiles',(select count(*) from registrations),'total_profiles',(select count(*) from public.social_profiles),
   'posts_created',(select count(*) from content where reply_to_post_id is null),
   'comments_created',(select count(*) from content where reply_to_post_id is not null),
   'media_posts_created',(select count(*) from content where reply_to_post_id is null and media_count>0),
   'returning_members',case when last_day<(tracking_started at time zone 'Africa/Dar_es_Salaam')::date then null else (select count(*) from (select user_id from activity group by user_id having count(distinct activity_day)>1) returned) end,
   'active_last_five_minutes',(select count(distinct user_id) from public.platform_member_days where activity_day=today and last_seen_at>=clock_timestamp()-interval '5 minutes')),
 'windows',jsonb_build_object('daily',(select count(distinct user_id) from public.platform_member_days where activity_day=today),
   'weekly',(select count(distinct user_id) from public.platform_member_days where activity_day between today-6 and today),
   'monthly',(select count(distinct user_id) from public.platform_member_days where activity_day between today-29 and today)),
 'daily',coalesce((select jsonb_agg(jsonb_build_object('day',metric_day,
   'active_members',case when metric_day<(tracking_started at time zone 'Africa/Dar_es_Salaam')::date then null else (select count(distinct user_id) from activity a where a.activity_day=metric_day) end,
   'guest_web_sessions',case when metric_day<(tracking_started at time zone 'Africa/Dar_es_Salaam')::date then null else (select count(distinct visit_id) from guests g where g.activity_day=metric_day) end,
   'new_profiles',(select count(*) from registrations r where (r.created_at at time zone 'Africa/Dar_es_Salaam')::date=metric_day),
   'posts_created',(select count(*) from content p where p.reply_to_post_id is null and (p.created_at at time zone 'Africa/Dar_es_Salaam')::date=metric_day),
   'comments_created',(select count(*) from content p where p.reply_to_post_id is not null and (p.created_at at time zone 'Africa/Dar_es_Salaam')::date=metric_day)
 ) order by metric_day) from days),'[]'),
 'platforms',coalesce((select jsonb_agg(jsonb_build_object('platform',platform,'active_members',n)) from (select platform,count(distinct user_id) n from activity group by platform order by platform)t),'[]'),
 'countries',coalesce((select jsonb_agg(jsonb_build_object('country',country,'profiles',n)) from (select coalesce(pref.country_code,'Unknown') country,count(*) n from public.social_profiles p left join public.announcement_member_preferences pref on pref.user_id=p.id group by pref.country_code order by count(*) desc)t),'[]')) into result;
 return result;
end; $$;
revoke all on function public.platform_activity_ping_v1(text) from public,anon;
grant execute on function public.platform_activity_ping_v1(text) to authenticated;
revoke all on function public.platform_guest_visit_v1(uuid),public.staff_platform_analytics_v1(uuid,date,date) from public,anon,authenticated;
grant execute on function public.platform_guest_visit_v1(uuid),public.staff_platform_analytics_v1(uuid,date,date) to service_role;

create function public.platform_metrics_cleanup_v1() returns void
language plpgsql security invoker set search_path='' as $$
begin
 delete from public.platform_member_days where ctid in (select ctid from public.platform_member_days where activity_day<(now() at time zone 'Africa/Dar_es_Salaam')::date-400 limit 5000);
 delete from public.platform_guest_days where ctid in (select ctid from public.platform_guest_days where activity_day<(now() at time zone 'Africa/Dar_es_Salaam')::date-400 limit 5000);
end; $$;
revoke all on function public.platform_metrics_cleanup_v1() from public,anon,authenticated;
grant execute on function public.platform_metrics_cleanup_v1() to service_role;
