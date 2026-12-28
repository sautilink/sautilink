import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('Stream maintenance retains a non-discoverable actor while rejecting deleted, moderated and unavailable media',async()=>{
  const db=new PGlite();
  const owner='11111111-1111-4111-8111-111111111111',post='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
  try {
    await db.exec(`create schema private;
      create table public.social_profiles(id uuid primary key,is_discoverable boolean,available boolean);
      create table public.social_posts(id uuid primary key,author_id uuid,post_status text,deleted_at timestamptz,moderation_state text);
      create table public.social_post_media(id uuid primary key,owner_id uuid,post_id uuid,object_key text,media_kind text,
        upload_status text,size_bytes bigint,duration_ms integer,width integer,height integer);
      create table private.stories(id uuid,owner_id uuid,cleaned_at timestamptz,deleted_at timestamptz,status text,upload_expires_at timestamptz,expires_at timestamptz);
      create function private.story_assert_worker(k text) returns void language plpgsql as $$begin
        if k is distinct from 'fixture-worker-key' then raise exception 'WORKER_DENIED'; end if;end;$$;
      create function private.story_account_available(i uuid) returns boolean language sql stable as
        $$select available from public.social_profiles where id=i$$;
      insert into public.social_profiles values('${owner}',false,true);
      insert into public.social_posts values('${post}','${owner}','published',null,'visible');
      insert into public.social_post_media values('${id}','${owner}','${post}','sauti/${owner}/${id}.mp4','video','attached',100,30000,720,1280);
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261220025654_preserve_private_actor_stream_availability.sql',import.meta.url),'utf8'));
    const state=async()=> (await db.query("select private.stories_asset_state_v1('fixture-worker-key','post',$1) live",[id])).rows[0].live;
    const backfill=async()=> (await db.query("select private.stories_video_backfill_v1('fixture-worker-key',null,25) rows")).rows[0].rows;
    assert.equal(await state(),true);assert.equal((await backfill())[0].id,id);
    for(const change of [
      "update public.social_posts set deleted_at=now()",
      "update public.social_posts set moderation_state='removed'",
      "update public.social_posts set post_status='draft'",
      "update public.social_profiles set available=false",
      "update public.social_post_media set upload_status='pending'",
      "update public.social_post_media set owner_id='44444444-4444-4444-8444-444444444444'",
      "update public.social_post_media set object_key='unrelated/file.mp4'",
    ]) {
      await db.exec('begin');await db.exec(change);
      assert.equal(await state(),false,change);assert.deepEqual(await backfill(),[],change);
      await db.exec('rollback');
    }
    await assert.rejects(db.query("select private.stories_asset_state_v1('wrong','post',$1)",[id]),/WORKER_DENIED/);
    await assert.rejects(db.query("select private.stories_video_backfill_v1('wrong',null,25)"),/WORKER_DENIED/);
    await assert.rejects(db.query("select private.stories_video_backfill_v1('fixture-worker-key',null,101)"),/INVALID_MEDIA_SCAN_LIMIT/);
    assert.equal((await db.query('select is_discoverable from public.social_profiles')).rows[0].is_discoverable,false);
  } finally {await db.close();}
});
