import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {handlePlatformVisit} from '../src/platform-analytics-api.js';
const id=n=>`77777777-7777-4777-8777-${String(n).padStart(12,'0')}`;
test('platform aggregates deduplicate accounts across platforms, preserve missing history and restrict analytics to senior staff',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema private;create schema auth;
 create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to authenticated;
 create table staff_members(user_id uuid,role text,active boolean);create table social_profiles(id uuid,created_at timestamptz);
 create table social_posts(created_at timestamptz,reply_to_post_id uuid,media_count integer);
 create table announcement_member_preferences(user_id uuid,country_code text);
 create function private.participating_profile_available(v uuid) returns boolean language sql as $$select exists(select 1 from auth.users where id=v)$$;
 insert into auth.users values('${id(1)}'),('${id(2)}'),('${id(3)}');insert into staff_members values('${id(1)}','admin',true),('${id(2)}','support',true);
 insert into social_profiles values('${id(1)}',now()),('${id(2)}',now()-interval '2 days'),('${id(3)}',now()-interval '40 days');
 insert into social_posts values(now(),null,1),(now(),'${id(1)}',0);`);
 await db.exec(await readFile(new URL('../../sautilink-staff-console/supabase/migrations/20261226123000_platform_analytics.sql',import.meta.url),'utf8'));
 await db.exec("create table public.staff_case_queue(category text,status text,priority text);insert into public.staff_case_queue values('report','open','high'),('support','new','normal');");
 await db.exec(await readFile(new URL('../../sautilink-staff-console/supabase/migrations/20261226130000_console_dashboard_breakdown.sql',import.meta.url),'utf8'));
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(1)]);
 for(const platform of ['android','web','android'])await db.query('select platform_activity_ping_v1($1)',[platform]);
 const today=(await db.query("select (now() at time zone 'Africa/Dar_es_Salaam')::date::text as metric_day")).rows[0].metric_day;
 await db.query("insert into platform_member_days(user_id,activity_day,platform) values($1,$2::date-2,'web'),($3,$2::date-3,'android'),($4,$2::date-31,'web')",[id(1),today,id(2),id(3)]);
 await db.query('select platform_guest_visit_v1($1)',[id(9)]);await db.query('select platform_guest_visit_v1($1)',[id(9)]);
 const data=(await db.query('select staff_platform_analytics_v1($1) d',[id(1)])).rows[0].d;
 assert.equal(data.summary.active_members,2);assert.equal(data.windows.daily,1);assert.equal(data.windows.weekly,2);assert.equal(data.windows.monthly,2);
 assert.equal(data.summary.returning_members,1);assert.equal(data.summary.guest_web_sessions,1);assert.equal(data.summary.posts_created,1);assert.equal(data.summary.comments_created,1);
 assert.equal(data.daily[0].active_members,null);assert.equal(data.daily.at(-1).active_members,1);assert.equal(data.timezone,'Africa/Dar_es_Salaam');
 assert.deepEqual(data.countries,[{country:'Unknown',profiles:3}]);
 const dashboard=(await db.query('select staff_platform_analytics_dashboard_v1($1) d',[id(1)])).rows[0].d;
 assert.equal(dashboard.case_queue.total,2);assert.equal(dashboard.case_queue.high_priority,1);assert.equal(dashboard.case_queue.categories.length,2);
 await assert.rejects(db.query('select staff_platform_analytics_dashboard_v1($1)',[id(2)]),/FORBIDDEN/);
 await assert.rejects(db.query('select staff_platform_analytics_v1($1)',[id(2)]),/FORBIDDEN/);
 await assert.rejects(db.query("select staff_platform_analytics_v1($1,'2020-01-01','2026-01-01')",[id(1)]),/INVALID_DATE_RANGE/);
 await db.exec('set role authenticated');await assert.rejects(db.query('select * from platform_member_days'),/permission denied/);await assert.rejects(db.query('select staff_platform_analytics_v1($1)',[id(1)]),/permission denied/);await assert.rejects(db.query('select platform_guest_visit_v1($1)',[id(9)]),/permission denied/);
 }finally{await db.close();}
});
test('guest observations validate origin, minimize data, respect privacy preferences and use their own limiter',async()=>{
 const observed=[];const env={PLATFORM_ANALYTICS_LIMITER:{limit:async()=>({success:true})},ANNOUNCEMENTS_ENGINE:{recordVisit:async v=>observed.push(v)}};
 const request=(body={visit_id:id(8)},headers={})=>new Request('https://sautilink.com/api/platform-visit',{method:'POST',headers:{Origin:'https://sautilink.com','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1','User-Agent':'Test browser',...headers},body:JSON.stringify(body)});
 assert.equal((await handlePlatformVisit(request(),env)).status,204);assert.deepEqual(observed,[id(8)]);
 assert.equal((await handlePlatformVisit(request(undefined,{DNT:'1'}),env)).status,204);assert.equal(observed.length,1);
 assert.equal((await handlePlatformVisit(request(undefined,{Origin:'https://evil.test'}),env)).status,403);
 assert.equal((await handlePlatformVisit(request({visit_id:id(8),private_message:'not permitted'}),env)).status,400);
 assert.equal((await handlePlatformVisit(request({visit_id:'x'.repeat(300)}),env)).status,413);
 assert.equal((await handlePlatformVisit(request(),{...env,PLATFORM_ANALYTICS_LIMITER:{limit:async()=>({success:false})}})).status,429);
});
