import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const module = await import(process.env.SAUTI_PGLITE_MODULE ? pathToFileURL(process.env.SAUTI_PGLITE_MODULE).href : '@electric-sql/pglite').catch(error => {
 if (process.env.SAUTI_PGLITE_MODULE) throw error;
 return null;
});
test('grouped inbox paginates complete history, preserves unread arrivals and isolates recipients', { skip: !module }, async () => {
 const db = new module.PGlite();
 const own='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
 const actor='00000000-0000-4000-8000-000000000003', actor2='00000000-0000-4000-8000-000000000004';
 const root='00000000-0000-4000-8000-000000000005', comment='00000000-0000-4000-8000-000000000006', comment2='00000000-0000-4000-8000-000000000007';
 try {
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema auth;grant usage on schema auth to authenticated;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create table social_profiles(id uuid primary key,username text,display_name text);
   create table social_posts(id uuid primary key,parent_post_id uuid,root_post_id uuid,thread_depth integer);
   create table social_member_preferences(user_id uuid primary key,notify_post_activity boolean);
   create table social_blocks(blocker_id uuid,blocked_id uuid);create table social_mutes(muter_id uuid,muted_id uuid);
   create table social_notifications(id bigint primary key,recipient_id uuid,actor_id uuid,post_id uuid,notification_type text,read_at timestamptz,created_at timestamptz);
   alter table social_notifications enable row level security;
   create policy own_read on social_notifications for select to authenticated using(recipient_id=auth.uid() and not exists(select 1 from social_mutes where muter_id=auth.uid() and muted_id=actor_id));
   create policy own_update on social_notifications for update to authenticated using(recipient_id=auth.uid()) with check(recipient_id=auth.uid() and read_at is not null);
   grant select on social_notifications,social_posts,social_profiles,social_mutes to authenticated;grant update(read_at) on social_notifications to authenticated;
   insert into social_profiles values('${actor}','first','First'),('${actor2}','second','Second');
   insert into social_posts values('${root}',null,'${root}',0),('${comment}','${root}','${root}',1),('${comment2}','${root}','${root}',1);
   insert into social_notifications select g,'${own}','${actor}',null,'follow',null,'2026-01-01'::timestamptz+g*interval '1 second' from generate_series(1,85) g;
   insert into social_notifications values
    (90,'${own}','${actor}','${root}','like',null,'2026-01-02'),
    (91,'${own}','${actor2}','${root}','like',null,'2026-01-03'),
    (92,'${own}','${actor}','${comment}','reply',null,'2026-01-04'),
    (93,'${own}','${actor2}','${comment2}','reply',null,'2026-01-05'),
    (94,'${other}','${actor}','${root}','like',null,'2026-01-06');`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261212054907_grouped_notification_inbox.sql',import.meta.url),'utf8'));
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${own}';`);
  await db.query('select social_initialize_notification_groups_v2()');
  const inbox=async(filter='all',time=null,id=null,limit=40)=>(await db.query('select social_notification_inbox_v2($1,$2,$3,$4) as result',[filter,time,id,limit])).rows[0].result;
  const first=await inbox(); assert.equal(first.items.length,40);assert.equal(first.has_more,true);assert.equal(first.unread_count,87);
  assert.equal(first.items[0].notification_type,'reply');assert.equal(first.items[0].actor_count,2);assert.equal(first.items[0].group_target,root);
  assert.equal(first.items[1].notification_type,'like');assert.equal(first.items[1].actor_count,2);
  assert.deepEqual(first.items[1].actor_ids,[actor2,actor]);
  const all=[...first.items];let page=first;
  while(page.has_more) { const tail=page.items.at(-1);page=await inbox('all',tail.created_at,tail.id);all.push(...page.items); }
  assert.equal(all.length,87);assert.equal(new Set(all.map(x=>x.group_key)).size,87);
  assert.equal((await inbox('comments')).items.length,1);assert.equal((await inbox('likes')).items.length,1);
  assert.equal((await inbox('system')).items.length,0);assert.equal((await inbox('follows')).items.length,40);
  await db.exec(`reset role;insert into social_notifications values(95,'${own}','${actor}','${root}','like',null,'2026-01-07');set role authenticated;`);
  await db.query('select social_notification_mark_group_read_v2($1)',[91]);
  const likes=(await inbox('likes')).items[0];assert.equal(likes.unread_count,1);assert.equal(likes.actor_count,2);
  await db.query('select social_notification_mark_group_read_v2($1)',[94]);
  await db.exec('reset role');assert.equal((await db.query('select read_at from social_notifications where id=94')).rows[0].read_at,null);
  const push=(await db.query('select social_push_notification_group_v2($1,$2) as result',[95,own])).rows[0].result;
  assert.equal(push.head_id,'95');assert.equal(push.actor_count,2);assert.equal(push.notification_tag,`sl:${own}:like:${root}`);
  await db.exec(`insert into social_mutes values('${own}','${actor2}')`);
  const mutedPush=(await db.query('select social_push_notification_group_v2($1,$2) as result',[95,own])).rows[0].result;
  assert.equal(mutedPush.actor_count,1);
  await db.exec(`insert into social_member_preferences(user_id,notify_post_activity) values('${own}',false) on conflict(user_id) do update set notify_post_activity=false`);
  assert.equal((await db.query('select social_push_notification_group_v2($1,$2) as result',[95,own])).rows[0].result,null);
  assert.equal((await db.query("select has_function_privilege('authenticated','social_push_notification_group_v2(bigint,uuid)','EXECUTE') as allowed")).rows[0].allowed,false);
  assert.equal((await db.query("select has_function_privilege('anon','social_notification_inbox_v2(text,timestamptz,bigint,integer)','EXECUTE') as allowed")).rows[0].allowed,false);
 } finally { await db.close(); }
});
