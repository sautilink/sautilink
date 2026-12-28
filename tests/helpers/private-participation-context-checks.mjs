import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Extend the existing PostgreSQL RLS fixture, keeping the real audience policies.
export async function checkParticipationContexts(t, db, asUser, uuid) {
  const viewer=uuid(1), hidden=uuid(2), creator=uuid(3);
  await db.exec(`
    update auth.users set deleted_at=null,banned_until=null;
    delete from public.social_follows;
    alter table public.social_profiles add column dm_access text default 'everyone',
      add column bio text default '';
    alter table public.social_posts add column body text default '',
      add column reply_to_post_id uuid,add column like_count integer default 0,
      add column comment_count integer default 0,add column repost_count integer default 0;
    create table private.moderation_staff(user_id uuid,active boolean,staff_role text);
    create table public.social_member_preferences(user_id uuid,notify_following_posts boolean,notify_post_activity boolean);
    create table private.trending_post_achievements(post_id uuid primary key,author_id uuid,chart_rank integer);
    create table public.social_notifications(id bigserial primary key,recipient_id uuid,actor_id uuid,post_id uuid,
      circle_id uuid,circle_event text,notification_type text,read_at timestamptz,notification_event text,event_data jsonb);
    create table public.social_reposts(post_id uuid,user_id uuid);
    create table public.dm_conversations(id uuid primary key default gen_random_uuid(),member_one_id uuid,
      member_two_id uuid,created_by uuid,unique(member_one_id,member_two_id));
    create table public.social_feed_author_interests(user_id uuid,author_id uuid,interest text);
    create table public.social_profile_views(profile_id uuid,viewer_id uuid,viewed_on date,
      unique(profile_id,viewer_id,viewed_on));
    alter table public.social_reposts enable row level security;
    alter table public.dm_conversations enable row level security;
    alter table public.social_follows enable row level security;
    alter table public.social_feed_author_interests enable row level security;
    alter table public.social_profile_views enable row level security;
    create policy social_reposts_select_phase28_authenticated on public.social_reposts for select to authenticated using(false);
    create policy dm_conversations_insert_participant_phase23 on public.dm_conversations for insert to authenticated with check(false);
    create policy dm_conversations_select_participant_phase23 on public.dm_conversations for select to authenticated
      using(auth.uid() in (member_one_id,member_two_id));
    create policy social_follows_insert_phase17 on public.social_follows for insert to authenticated with check(false);
    create policy follows_read on public.social_follows for select to authenticated using(true);
    create policy social_feed_author_interests_insert_own on public.social_feed_author_interests for insert to authenticated with check(false);
    create policy social_feed_author_interests_update_own on public.social_feed_author_interests for update to authenticated using(false) with check(false);
    create policy interests_read on public.social_feed_author_interests for select to authenticated using(user_id=auth.uid());
    create policy social_profile_views_insert_meaningful on public.social_profile_views for insert to authenticated with check(false);
    grant select,insert on public.dm_conversations,public.social_profile_views,public.social_follows to authenticated;
    grant select,insert,update on public.social_feed_author_interests to authenticated;
    grant select on public.social_reposts,public.social_member_preferences to authenticated;
    insert into public.social_member_preferences values('${viewer}',true,true);
    create function private.story_account_available(p_user uuid) returns boolean language sql stable security definer
      set search_path='' as $$select private.participating_profile_available(p_user)$$;
  `);
  const mentionSource=await readFile(new URL('../../supabase/migrations/20260907171322_enable_mention_notifications.sql',import.meta.url),'utf8');
  await db.exec(mentionSource.slice(mentionSource.indexOf('create or replace function private.extract_social_mention_usernames'),mentionSource.indexOf('create or replace function private.sync_social_mention_notifications')));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261220030951_preserve_non_discoverable_participation_contexts.sql',import.meta.url),'utf8'));

  await t.test('repost identity follows visible parent, block, mute and account availability',async()=>{
    await db.query('insert into public.social_reposts values($1,$2),($3,$2)',[uuid(10),hidden,uuid(12)]);
    const rows=()=>asUser(db,viewer,'select r.post_id,p.username from public.social_reposts r join public.social_profiles p on p.id=r.user_id order by post_id');
    assert.deepEqual(await rows(),[{post_id:uuid(10),username:'hidden'}]);
    for(const [table,a,b] of [['social_blocks','blocker_id','blocked_id'],['social_blocks','blocked_id','blocker_id'],['social_mutes','muter_id','muted_id']]){
      await db.query(`insert into public.${table}(${a},${b}) values($1,$2)`,[viewer,hidden]);
      assert.deepEqual(await rows(),[]);
      await db.exec(`delete from public.${table}`);
    }
    await db.query("insert into public.social_account_deletion_requests values($1,'pending')",[hidden]);
    assert.deepEqual(await rows(),[]);
    await db.exec('delete from public.social_account_deletion_requests');
  });

  await t.test('Room public quotes and Stories no longer depend on search discovery',async()=>{
    const quote=()=>asUser(db,viewer,'select private.room_quote_visible_to($1,$2) allowed',[uuid(11),viewer]);
    const story=()=>asUser(db,viewer,'select private.story_can_view($1,$2) allowed',[hidden,viewer]);
    assert.equal((await quote())[0].allowed,true);
    assert.equal((await story())[0].allowed,true);
    assert.equal((await asUser(db,viewer,'select private.room_quote_visible_to($1,$2) allowed',[uuid(12),viewer]))[0].allowed,false);
    await db.query('insert into public.social_blocks values($1,$2)',[hidden,viewer]);
    assert.equal((await quote())[0].allowed,false);assert.equal((await story())[0].allowed,false);
    await db.exec('delete from public.social_blocks');
    await db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[hidden]);
    assert.equal((await quote())[0].allowed,false);assert.equal((await story())[0].allowed,false);
    await db.exec('update auth.users set banned_until=null');
  });

  await t.test('direct following permits known private profile but not self, block or deleted target',async()=>{
    const follow=()=>asUser(db,viewer,'insert into public.social_follows values($1,$2)',[viewer,hidden]);
    await follow();
    await db.exec('delete from public.social_follows');
    await assert.rejects(asUser(db,viewer,'insert into public.social_follows values($1,$1)',[viewer]),/row.level security/i);
    await db.query('insert into public.social_blocks values($1,$2)',[hidden,viewer]);
    await assert.rejects(follow(),/row.level security/i);await db.exec('delete from public.social_blocks');
    await db.query("insert into public.social_account_deletion_requests values($1,'completed')",[hidden]);
    await assert.rejects(follow(),/row.level security/i);await db.exec('delete from public.social_account_deletion_requests');
  });

  await t.test('new DM and direct insert honor everyone, none, following and both-way Block',async()=>{
    const open=()=>asUser(db,viewer,'select public.open_dm_conversation_phase23($1) id',[hidden]);
    assert.ok((await open())[0].id);await db.exec('delete from public.dm_conversations');
    for(const access of ['none','following']){
      await db.query('update public.social_profiles set dm_access=$1 where id=$2',[access,hidden]);
      await assert.rejects(open(),/DM_RECIPIENT_RESTRICTED/);
      await assert.rejects(asUser(db,viewer,'insert into public.dm_conversations(member_one_id,member_two_id,created_by) values($1,$2,$1)',[viewer,hidden]),/row.level security/i);
    }
    await db.query('insert into public.social_follows values($1,$2)',[hidden,viewer]);
    assert.ok((await open())[0].id);await db.exec('delete from public.dm_conversations;delete from public.social_follows');
    await db.query("update public.social_profiles set dm_access='everyone' where id=$1",[hidden]);
    for(const [a,b] of [[hidden,viewer],[viewer,hidden]]){
      await db.query('insert into public.social_blocks values($1,$2)',[a,b]);
      await assert.rejects(open(),/DM_PEER_UNAVAILABLE|row.level security/i);
      await db.exec('delete from public.social_blocks');
    }
    await db.query('update auth.users set deleted_at=now() where id=$1',[hidden]);
    await assert.rejects(open(),/DM_PEER_UNAVAILABLE/);await db.exec('update auth.users set deleted_at=null');
  });

  await t.test('per-author feed preference and meaningful direct views permit non-discoverable participants',async()=>{
    await asUser(db,viewer,'insert into public.social_feed_author_interests values($1,$2,\'less\')',[viewer,hidden]);
    assert.equal((await asUser(db,viewer,'update public.social_feed_author_interests set interest=\'more\' returning interest'))[0].interest,'more');
    assert.equal((await asUser(db,viewer,'select public.record_social_profile_view(\'hidden\') recorded'))[0].recorded,true);
    assert.equal((await asUser(db,viewer,'select public.record_social_profile_view(\'hidden\') recorded'))[0].recorded,false);
    await assert.rejects(asUser(db,viewer,'insert into public.social_feed_author_interests values($1,$2,\'more\')',[hidden,creator]),/row.level security/i);
    await db.query('insert into public.social_blocks values($1,$2)',[hidden,viewer]);
    assert.equal((await asUser(db,viewer,'select public.record_social_profile_view(\'hidden\') recorded'))[0].recorded,false);
    await db.exec('delete from public.social_blocks');
  });

  await t.test('following-post notification eligibility retains follow, opt-in, mute and audience restrictions',async()=>{
    const allowed=()=>asUser(db,viewer,'select public.social_following_post_push_allowed($1,$2) allowed',[uuid(11),viewer]);
    assert.equal((await allowed())[0].allowed,false);
    await db.query('insert into public.social_follows values($1,$2)',[viewer,hidden]);
    assert.equal((await allowed())[0].allowed,true);
    await db.query('insert into public.social_mutes values($1,$2)',[viewer,hidden]);
    assert.equal((await allowed())[0].allowed,false);await db.exec('delete from public.social_mutes');
    await db.exec('update public.social_member_preferences set notify_following_posts=false');
    assert.equal((await allowed())[0].allowed,false);
    await db.exec('update public.social_member_preferences set notify_following_posts=true;delete from public.social_follows');
  });

  await t.test('public trending ranks content independently of discoverability, respecting moderation and opt-in',async()=>{
    const chart=()=>asUser(db,viewer,'select id from public.social_trending_chart_v2(20,0)');
    assert.ok((await chart()).some(r=>r.id===uuid(11)));
    assert.ok(!(await chart()).some(r=>r.id===uuid(12)));
    await db.query("update public.social_posts set moderation_state='removed' where id=$1",[uuid(11)]);
    assert.ok(!(await chart()).some(r=>r.id===uuid(11)));
    await db.query("update public.social_posts set moderation_state='visible' where id=$1",[uuid(11)]);
    await db.query('insert into public.social_member_preferences values($1,true,false)',[hidden]);
    await db.exec('select private.notify_trending_achievements_v1()');
    assert.equal((await db.query('select count(*)::int n from private.trending_post_achievements where post_id=$1',[uuid(11)])).rows[0].n,1);
    assert.equal((await db.query("select count(*)::int n from public.social_notifications where recipient_id=$1 and notification_type='trending'",[hidden])).rows[0].n,0);
  });

  await t.test('mentions from private participants deliver only for accessible, visible content',async()=>{
    await db.exec(`create trigger fixture_mentions after insert or update or delete on public.social_posts
      for each row execute function private.sync_social_mention_notifications();
      create trigger fixture_bio_mentions after update on public.social_profiles
      for each row execute function private.sync_social_mention_notifications();`);
    const count=async()=> (await db.query("select count(*)::int n from public.social_notifications where recipient_id=$1 and actor_id=$2 and notification_type='mention'",[viewer,hidden])).rows[0].n;
    await db.query('update public.social_posts set body=\'Hello @viewer\' where id=$1',[uuid(11)]);
    assert.equal(await count(),1);
    await db.query('update public.social_posts set body=\'Hi @viewer\' where id=$1',[uuid(12)]);
    assert.equal(await count(),1,'followers-only mention is not leaked to a non-follower');
    await db.query("update public.social_posts set moderation_state='removed' where id=$1",[uuid(11)]);
    assert.equal(await count(),0);
    await db.query('update public.social_profiles set bio=\'Hi @viewer\' where id=$1',[hidden]);
    assert.equal(await count(),1);
    await db.query('insert into public.social_blocks values($1,$2)',[viewer,hidden]);
    await db.query('update public.social_profiles set bio=\'Hi again @viewer\' where id=$1',[hidden]);
    assert.equal(await count(),0);await db.exec('delete from public.social_blocks');
  });

  await t.test('discovery and anonymous table access still hide the private profile',async()=>{
    assert.deepEqual(await asUser(db,viewer,'select username from public.social_profiles where id=$1 and is_discoverable=true',[hidden]),[]);
    await db.exec('begin;set local role anon');
    assert.deepEqual((await db.query('select username from public.social_profiles where id=$1',[hidden])).rows,[]);
    await db.exec('rollback');
    assert.equal((await db.query('select is_discoverable from public.social_profiles where id=$1',[hidden])).rows[0].is_discoverable,false);
  });
}
