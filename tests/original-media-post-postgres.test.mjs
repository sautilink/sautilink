import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const id=n=>`55555555-5555-4555-8555-${String(n).padStart(12,'0')}`;
const owner=id(1),other=id(2),worker='synthetic-worker-key-for-collaboration-tests';
async function actor(db,who,sql,args=[]){
 await db.exec('begin');
 try{await db.query("select set_config('request.jwt.claim.sub',$1,true)",[who]);await db.exec('set local role authenticated');
  const r=await db.query(sql,args);await db.exec('commit');return r.rows;
 }catch(e){await db.exec('rollback');throw e;}
}
async function setup(){
 const db=new PGlite();
 await db.exec(await readFile(new URL('./fixtures/collaboration-schema.sql',import.meta.url),'utf8'));
 const stories=await readFile(new URL('../supabase/migrations/20261021061842_enable_native_stories.sql',import.meta.url),'utf8');
 await db.exec(stories.slice(stories.indexOf('create function private.story_assert_worker'),stories.indexOf('create function private.story_account_available')));
 await db.exec(`alter table social_posts add column has_collaboration boolean not null default false;
  create policy fixture_owner_read on social_posts for select to authenticated using(author_id=auth.uid());
  insert into auth.users(id) values('${owner}'),('${other}');
  create table fixture_publish_notifications(post_id uuid);
  create function private.fixture_notice() returns trigger language plpgsql as $$begin
   insert into public.fixture_publish_notifications values(new.id); return new; end$$;
  create trigger fixture_notice after insert on social_posts for each row execute function private.fixture_notice();`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261220183337_atomic_original_post_media.sql',import.meta.url),'utf8'));
 return db;
}
async function upload(db,media,who=owner){await db.query(`insert into social_post_media(id,owner_id,upload_status,media_kind,width,height,expires_at)
 values($1,$2,'ready','image',1080,1350,now()+interval '1 hour')`,[media,who]);}
async function publish(db,{request=id(100),who=owner,media=[{id:id(10),alt_text:''}],key=worker,body='Photo fixture'}={}){
 return (await actor(db,who,'select public.publish_original_media_post_v1($1,$2,\'public\',\'everyone\',$3::jsonb,null,$4) post',
  [request,body,JSON.stringify(media),key]))[0].post;
}
test('ordinary publication atomically attaches all media and exact retries share one post',async()=>{
 const db=await setup();try{
  await upload(db,id(10));await upload(db,id(11));
  const media=[{id:id(11),alt_text:'second upload first'},{id:id(10),alt_text:''}];
  const p=await publish(db,{media});const again=await publish(db,{media});assert.equal(again.id,p.id);
  const rows=(await db.query('select * from social_post_media where post_id=$1 order by position',[p.id])).rows;
  assert.deepEqual(rows.map(r=>r.id),media.map(r=>r.id));assert.ok(rows.every(r=>r.upload_status==='attached'&&r.expires_at));
  assert.equal((await db.query('select count(*)::int n from social_posts')).rows[0].n,1);
  assert.equal((await db.query('select count(*)::int n from fixture_publish_notifications')).rows[0].n,1);
  const status=(await actor(db,owner,'select public.original_media_post_status_v1($1) s',[id(100)]))[0].s;
  assert.equal(status.post.id,p.id);assert.deepEqual(status.media,media);
  assert.equal((await actor(db,other,'select public.original_media_post_status_v1($1) s',[id(100)]))[0].s,null);
  await assert.rejects(publish(db,{media,body:'Changed intent'}),/MEDIA_POST_REQUEST_CHANGED/);
 }finally{await db.close();}
});
test('a second attachment failure rolls back post, first attachment and notification while uploads remain retryable',async()=>{
 const db=await setup();try{
  await upload(db,id(10));await upload(db,id(11));
  await db.exec(`create function private.fixture_hold() returns trigger language plpgsql as $$begin
   if new.id='${id(11)}' and new.upload_status='attached' then raise exception 'MEDIA_HELD_FOR_ROOM_REVIEW'; end if;
   return new; end$$;
   create trigger fixture_hold before update on social_post_media for each row execute function private.fixture_hold();`);
  await assert.rejects(publish(db,{media:[{id:id(10),alt_text:''},{id:id(11),alt_text:''}]}),/MEDIA_HELD_FOR_ROOM_REVIEW/);
  assert.equal((await db.query('select count(*)::int n from social_posts')).rows[0].n,0);
  assert.equal((await db.query('select count(*)::int n from fixture_publish_notifications')).rows[0].n,0);
  assert.ok((await db.query('select * from social_post_media')).rows.every(r=>r.post_id===null&&r.upload_status==='ready'));
 }finally{await db.close();}
});
test('missing, foreign, expired and duplicate media fail closed; attestation and caller scope are mandatory',async()=>{
 const db=await setup();try{
  await upload(db,id(10),other);
  await assert.rejects(publish(db),/MEDIA_POST_NOT_READY/);
  await db.query('update social_post_media set owner_id=$1,expires_at=now()-interval \'1 second\' where id=$2',[owner,id(10)]);
  await assert.rejects(publish(db),/MEDIA_POST_NOT_READY/);
  await assert.rejects(publish(db,{media:[{id:id(99),alt_text:''}]}),/MEDIA_POST_NOT_READY/);
  await assert.rejects(publish(db,{media:[{id:id(10),alt_text:''},{id:id(10),alt_text:''}]}),/MEDIA_POST_INVALID/);
  await assert.rejects(publish(db,{key:'incorrect'}),/STORIES_WORKER_REQUIRED/);
  await assert.rejects(publish(db,{who:null}),/MEDIA_POST_AUTH_REQUIRED/);
  assert.equal((await db.query('select count(*)::int n from social_posts')).rows[0].n,0);
  const grants=(await db.query(`select has_function_privilege('anon','public.publish_original_media_post_v1(uuid,text,text,text,jsonb,jsonb,text)','EXECUTE') allowed`)).rows[0];
  assert.equal(grants.allowed,false);
 }finally{await db.close();}
});
