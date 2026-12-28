import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { checkParticipationContexts } from './helpers/private-participation-context-checks.mjs';

const uuid=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const viewer=uuid(1), hidden=uuid(2), creator=uuid(3), room=uuid(4);
async function asUser(db,id,sql,args=[]) {
  await db.exec('begin');
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
    await db.exec('set local role authenticated');
    const r=await db.query(sql,args);await db.exec('commit');return r.rows;
  } catch(e) {await db.exec('rollback');throw e;}
}
test('undiscoverable public actors retain attribution, with audience, moderation, block, mute and deletion guards',async(t)=>{
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon nologin;create role authenticated nologin;
      create schema auth;create schema private;create schema policy_private;
      grant usage on schema public,private,policy_private,auth to authenticated,anon;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function private.phase29_staff_role() returns text language sql stable as $$select null::text$$;
      create table auth.users(id uuid primary key,deleted_at timestamptz,banned_until timestamptz);
      create table public.social_profiles(id uuid primary key,username text,is_discoverable boolean);
      create table public.social_account_deletion_requests(user_id uuid,status text);
      create table public.social_blocks(blocker_id uuid,blocked_id uuid);
      create table public.social_mutes(muter_id uuid,muted_id uuid);
      create table public.social_follows(follower_id uuid,followed_id uuid);
      create table public.social_circle_members(circle_id uuid,member_id uuid,history_after timestamptz default '-infinity');
      create table public.social_reports(target_type text,target_id text);
      create table public.social_posts(id uuid primary key,author_id uuid,audience_owner_id uuid,parent_post_id uuid,
        circle_id uuid,visibility text,post_status text default 'published',moderation_state text default 'visible',
        deleted_at timestamptz,created_at timestamptz default now());
      create table public.social_post_comments(id uuid primary key,post_id uuid,author_id uuid,moderation_state text default 'visible');
      create table public.social_profile_activity_preferences(user_id uuid,likes_visibility text,saves_visibility text,hashtags_visibility text);
      alter table public.social_profiles enable row level security;
      alter table public.social_posts enable row level security;
      alter table public.social_post_comments enable row level security;
      create policy social_profiles_select_phase18_authenticated on public.social_profiles for select to authenticated using(is_discoverable or id=auth.uid());
      create policy social_profiles_select_phase18_anon on public.social_profiles for select to anon using(is_discoverable);
      create policy social_posts_select_phase29_authenticated on public.social_posts for select to authenticated using(false);
      create policy social_post_comments_select_phase29_authenticated on public.social_post_comments for select to authenticated using(false);
      create function policy_private.can_read_room_history(p_room uuid,p_created timestamptz) returns boolean
        language sql stable security definer set search_path='' as $$select exists(select 1 from public.social_circle_members m
          where m.circle_id=p_room and m.member_id=auth.uid() and m.history_after<=p_created)$$;
      create policy room_apply_member_history_cutoff on public.social_posts as restrictive for select to authenticated
        using(circle_id is null or policy_private.can_read_room_history(circle_id,created_at));
      grant select on public.social_profiles to anon;
      grant select on public.social_profiles,public.social_posts,public.social_post_comments,public.social_blocks,
        public.social_mutes,public.social_follows,public.social_circle_members,public.social_reports,
        public.social_profile_activity_preferences to authenticated;
      insert into auth.users(id) values('${viewer}'),('${hidden}'),('${creator}');
      insert into public.social_profiles values('${viewer}','viewer',true),('${hidden}','hidden',false),('${creator}','creator',true);
      insert into public.social_posts(id,author_id,audience_owner_id,visibility) values
        ('${uuid(10)}','${creator}','${creator}','public'),
        ('${uuid(11)}','${hidden}','${hidden}','public'),
        ('${uuid(12)}','${hidden}','${hidden}','followers');
      insert into public.social_posts(id,author_id,audience_owner_id,parent_post_id,visibility) values
        ('${uuid(13)}','${hidden}','${creator}','${uuid(10)}','public');
      insert into public.social_posts(id,author_id,audience_owner_id,circle_id,visibility) values
        ('${uuid(14)}','${hidden}','${hidden}','${room}','circle');
      insert into public.social_post_comments(id,post_id,author_id) values
        ('${uuid(20)}','${uuid(10)}','${hidden}'),('${uuid(21)}','${uuid(12)}','${hidden}');
      insert into public.social_profile_activity_preferences values('${hidden}','private','private','private');
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261217164946_separate_discovery_from_public_participation.sql',import.meta.url),'utf8'));
    const names=()=>asUser(db,viewer,'select username from public.social_profiles where id=$1',[hidden]);
    const comments=()=>asUser(db,viewer,'select c.id,p.username from public.social_post_comments c join public.social_profiles p on p.id=c.author_id order by c.id');
    const posts=()=>asUser(db,viewer,'select id from public.social_posts order by id');
    assert.deepEqual(await names(),[{username:'hidden'}]);
    assert.deepEqual(await asUser(db,viewer,'select username from public.social_profiles where id=$1 and is_discoverable=true',[hidden]),[]);
    assert.deepEqual(await comments(),[{id:uuid(20),username:'hidden'}]);
    assert.deepEqual((await posts()).map(p=>p.id),[uuid(10),uuid(11),uuid(13)]);
    assert.equal((await asUser(db,viewer,'select private.profile_activity_allowed_phase33($1,\'likes\') allowed',[hidden]))[0].allowed,false);
    await db.query('insert into public.social_follows values($1,$2)',[viewer,hidden]);
    assert.ok((await posts()).some(p=>p.id===uuid(12)));
    await db.query('insert into public.social_circle_members(circle_id,member_id) values($1,$2)',[room,viewer]);
    assert.ok((await posts()).some(p=>p.id===uuid(14)));
    await db.query("update public.social_circle_members set history_after=now()+interval '1 day'");
    assert.ok(!(await posts()).some(p=>p.id===uuid(14)),'room history cutoff still applies');
    await db.query('insert into public.social_mutes values($1,$2)',[viewer,hidden]);
    assert.deepEqual(await comments(),[]);assert.ok(!(await posts()).some(p=>p.id===uuid(11)));
    await db.exec('delete from public.social_mutes');
    for(const [a,b] of [[viewer,hidden],[hidden,viewer]]){
      await db.query('insert into public.social_blocks values($1,$2)',[a,b]);
      assert.deepEqual(await names(),[]);assert.deepEqual(await comments(),[]);
      await db.exec('delete from public.social_blocks');
    }
    await db.query("update public.social_post_comments set moderation_state='removed' where id=$1",[uuid(20)]);
    assert.ok(!(await comments()).some(c=>c.id===uuid(20)));
    await db.query("update public.social_post_comments set moderation_state='visible'");
    for(const status of ['pending','completed']){
      await db.query('insert into public.social_account_deletion_requests values($1,$2)',[hidden,status]);
      assert.deepEqual(await names(),[]);assert.deepEqual(await comments(),[]);
      await db.exec('delete from public.social_account_deletion_requests');
    }
    await db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[hidden]);
    assert.deepEqual(await names(),[]);assert.deepEqual(await comments(),[]);
    await db.query('update auth.users set banned_until=null,deleted_at=now() where id=$1',[hidden]);
    assert.deepEqual(await names(),[]);assert.deepEqual(await comments(),[]);
    await db.exec('begin;set local role anon');
    assert.deepEqual((await db.query('select username from public.social_profiles where id=$1',[hidden])).rows,[]);
    await db.exec('rollback');
    assert.equal((await db.query('select is_discoverable from public.social_profiles where id=$1',[hidden])).rows[0].is_discoverable,false);
    await checkParticipationContexts(t,db,asUser,uuid);
  } finally {await db.close();}
});
