import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const id=n=>`22222222-2222-4222-8222-${String(n).padStart(12,'0')}`;
test('New Posts pointers are chronological, root-only and caller-RLS scoped without invoking ranking',async()=>{
  const db=new PGlite();
  const viewer=id(1),author=id(2),other=id(3);
  async function read(mode='for_you'){
    await db.exec('begin');
    try{
      await db.query("select set_config('request.jwt.claim.sub',$1,true)",[viewer]);
      await db.exec('set local role authenticated');
      const rows=(await db.query('select * from public.social_home_new_posts_v1($1)',[mode])).rows;
      await db.exec('rollback');return rows.map(r=>r.id);
    }catch(e){await db.exec('rollback');throw e;}
  }
  try{
    await db.exec(`
      create role authenticated nologin;create role anon nologin;
      create schema auth;grant usage on schema auth to authenticated,anon;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table social_follows(follower_id uuid,followed_id uuid);
      create table social_blocks(blocker_id uuid,blocked_id uuid);
      create table social_mutes(muter_id uuid,muted_id uuid);
      create table social_posts(id uuid primary key,author_id uuid,created_at timestamptz default now(),
        parent_post_id uuid,reply_to_post_id uuid,circle_id uuid,visibility text default 'public',
        post_status text default 'published',deleted_at timestamptz,moderation_state text default 'visible');
      alter table social_posts enable row level security;
      create policy caller_posts on social_posts for select to authenticated using (
        (visibility='public' or (visibility='followers' and exists(select from social_follows f where f.follower_id=auth.uid() and f.followed_id=author_id)))
        and not exists(select from social_blocks b where (b.blocker_id=auth.uid() and b.blocked_id=author_id) or (b.blocked_id=auth.uid() and b.blocker_id=author_id))
        and not exists(select from social_mutes m where m.muter_id=auth.uid() and m.muted_id=author_id));
      grant select on social_posts,social_follows,social_blocks,social_mutes to authenticated;
      insert into social_posts(id,author_id,created_at) values
        ('${id(10)}','${author}',now()-interval '2 minutes'),
        ('${id(11)}','${other}',now()-interval '1 minute'),
        ('${id(12)}','${viewer}',now());
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261220032217_home_new_posts_pointers.sql',import.meta.url),'utf8'));
    assert.deepEqual(await read(),[id(11),id(10)]);
    assert.deepEqual(await read('following'),[]);
    await db.query('insert into social_follows values($1,$2)',[viewer,author]);
    assert.deepEqual(await read('following'),[id(10)]);
    assert.deepEqual(await read('short_videos'),[]);
    await db.exec(`insert into social_posts(id,author_id,visibility) values('${id(13)}','${other}','followers');`);
    assert.ok(!(await read()).includes(id(13)));
    const excluded=[['parent_post_id',`'${id(10)}'::uuid`],['reply_to_post_id',`'${id(10)}'::uuid`],
      ['circle_id',`'${id(99)}'::uuid`],['post_status',"'draft'"],['deleted_at','now()'],['moderation_state',"'removed'"]];
    for(const [col,value] of excluded){
      await db.exec(`update social_posts set ${col}=${value} where id='${id(10)}'`);
      assert.deepEqual(await read('following'),[],col);
      await db.exec(`update social_posts set ${col}=${col==='post_status'?"'published'":col==='moderation_state'?"'visible'":'null'} where id='${id(10)}'`);
    }
    for(const [table,a,b] of [['social_blocks',viewer,author],['social_blocks',author,viewer],['social_mutes',viewer,author]]){
      await db.query(`insert into ${table} values($1,$2)`,[a,b]);
      assert.deepEqual(await read('following'),[]);
      await db.exec(`delete from ${table}`);
    }
    await db.exec(`insert into social_posts(id,author_id,created_at) select
      ('22222222-2222-4222-8222-'||lpad(n::text,12,'0'))::uuid,'${author}',now()+n*interval '1 second' from generate_series(20,30) n;`);
    assert.deepEqual(await read(),[30,29,28,27,26].map(id));
    await db.exec('begin;set local role anon');
    await assert.rejects(db.query("select * from public.social_home_new_posts_v1('for_you')"),/permission denied/);
    await db.exec('rollback');
    assert.equal((await db.query("select prosecdef from pg_proc where proname='social_home_new_posts_v1'")).rows[0].prosecdef,false);
  }finally{await db.close();}
});
