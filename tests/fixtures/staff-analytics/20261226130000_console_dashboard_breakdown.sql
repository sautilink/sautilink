create function public.staff_platform_analytics_dashboard_v1(p_actor uuid,p_start date default null,p_end date default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; queue jsonb;
begin
 -- The existing aggregate API authenticates the staff member and restricts company figures to admins/auditors.
 result:=public.staff_platform_analytics_v1(p_actor,p_start,p_end);
 select jsonb_build_object('total',count(*),'high_priority',count(*) filter(where priority in ('high','critical','urgent')),
 'categories',coalesce((select jsonb_agg(jsonb_build_object('category',category,'count',n) order by n desc,category) from (select category,count(*) n from public.staff_case_queue group by category)t),'[]'),
 'statuses',coalesce((select jsonb_agg(jsonb_build_object('status',status,'count',n) order by n desc,status) from (select status,count(*) n from public.staff_case_queue group by status)t),'[]'))
 into queue from public.staff_case_queue;
 return result||jsonb_build_object('case_queue',queue);
end; $$;
revoke all on function public.staff_platform_analytics_dashboard_v1(uuid,date,date) from public,anon,authenticated;
grant execute on function public.staff_platform_analytics_dashboard_v1(uuid,date,date) to service_role;
