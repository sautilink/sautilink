import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const id=n=>`33333333-3333-4333-8333-${String(n).padStart(12,'0')}`;
const primary=id(1),collaborator=id(2),primaryFollower=id(3),coFollower=id(4),outsider=id(5);
const worker='synthetic-worker-key-for-collaboration-tests';
async function actor(db,user,sql,args=[]){
  await db.exec('begin');
  try{
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
    await db.exec('set local role authenticated');
    const result=await db.query(sql,args);await db.exec('commit');return result.rows;
  }catch(e){await db.exec('rollback');throw e;}
}
async function setup(){
  const db=new PGlite();
  try{
    await db.exec(await readFile(new URL('./fixtures/collaboration-schema.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261217164946_separate_discovery_from_public_participation.sql',import.meta.url),'utf8'));
    const stories=await readFile(new URL('../supabase/migrations/20261021061842_enable_native_stories.sql',import.meta.url),'utf8');
    await db.exec(stories.slice(stories.indexOf('create function private.story_assert_worker'),stories.indexOf('create function private.story_account_available')));
    await db.exec(`insert into auth.users(id) values('${primary}'),('${collaborator}'),('${primaryFollower}'),('${coFollower}'),('${outsider}');
      insert into social_profiles(id,username,display_name,is_verified) values
      ('${primary}','ester','Esther',true),('${collaborator}','dukuduku','Dukuduku',true),
      ('${primaryFollower}','follower_one','Follower One',false),('${coFollower}','follower_two','Follower Two',false),('${outsider}','outsider','Outsider',false);
      insert into social_follows values('${primaryFollower}','${primary}'),('${coFollower}','${collaborator}');
      insert into social_member_preferences(user_id) values('${primaryFollower}'),('${coFollower}');`);
    await db.exec(await readFile(new URL('../supabase/migrations/20261220111917_two_creator_collaborations_preview.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261220131811_preserve_collaboration_media_expiry.sql',import.meta.url),'utf8'));
    await db.exec(`create trigger fixture_insert before insert on social_posts for each row execute function private.enforce_phase26_post_insert();
      create trigger fixture_follower_notifications after insert on social_posts for each row execute function private.notify_followers_of_post();`);
    return db;
  }catch(e){await db.close();throw e;}
}
async function publish(db,{who=primary,invitee=collaborator,visibility='public',request=id(100),media=[],key=worker}={}){
  return (await actor(db,who,'select public.collaboration_publish_v1($1,$2,$3,$4,$5,$6::jsonb,null,$7) post',
    [request,invitee,'Collaboration fixture',visibility,'everyone',JSON.stringify(media),key]))[0].post;
}
async function invitation(db,post){return (await db.query('select * from social_post_collaborations where post_id=$1 order by invited_at desc,id desc limit 1',[post.id])).rows[0];}
async function respond(db,user,invite,action){return (await actor(db,user,'select public.collaboration_respond_v1($1,$2) state',[invite.id,action]))[0].state;}
async function visible(db,user,post){return (await actor(db,user,'select id from social_posts where id=$1',[post.id])).length>0;}

test('collaboration transaction and caller RLS use one post and one invitation',async(t)=>{
  const db=await setup();
  try{
    await t.test('Preview is limited to chosen testers and publication replay is idempotent',async()=>{
      await assert.rejects(publish(db,{who:outsider,request:id(101)}),/COLLABORATION_PREVIEW_ONLY/);
      await assert.rejects(publish(db,{key:'wrong-key'}),/STORIES_WORKER_REQUIRED/);
      const post=await publish(db);
      const retry=await publish(db);
      assert.equal(retry.id,post.id);
      assert.equal((await db.query('select count(*)::int n from social_post_collaborations where post_id=$1',[post.id])).rows[0].n,1);
      assert.equal(await visible(db,outsider,post),false);
      const invite=await invitation(db,post);
      assert.equal((await actor(db,primary,'select private.collaboration_creators($1) names',[post.id]))[0].names.length,0);
      await respond(db,collaborator,invite,'accept');
      assert.equal(await visible(db,outsider,post),false);
      assert.equal((await db.query("select count(*)::int n from social_notifications where notification_type='following_post'")).rows[0].n,0);
      assert.equal((await actor(db,collaborator,'select private.collaboration_creators($1) names',[post.id]))[0].names.length,2);
      assert.deepEqual(await actor(db,collaborator,'delete from social_posts where id=$1 returning id',[post.id]),[]);
      await assert.rejects(actor(db,collaborator,'update social_posts set body=\'forged edit\' where id=$1',[post.id]),/permission denied/);
    });
    await db.exec('update private.collaboration_settings set enabled=true');
    await t.test('enabling general release never exposes earlier Preview test posts',async()=>{
      const post=(await db.query('select * from social_posts where client_request_id=$1',[id(100)])).rows[0];
      assert.equal(await visible(db,outsider,post),false);
      assert.deepEqual((await db.query('select * from public.public_share_post_v1($1)',[post.id])).rows,[]);
      assert.deepEqual((await db.query('select * from public.external_index_post_v1($1)',[post.id])).rows,[]);
    });
    let shared,invite;
    await t.test('pending invite preserves single attribution and grants only the invitee a review',async()=>{
      shared=await publish(db,{request:id(102),visibility:'followers'});invite=await invitation(db,shared);
      assert.equal(await visible(db,primaryFollower,shared),true);
      assert.equal(await visible(db,collaborator,shared),true,'invited account can review before accepting');
      assert.equal(await visible(db,coFollower,shared),false);
      assert.deepEqual((await actor(db,collaborator,'select private.collaboration_creators($1) names',[shared.id]))[0].names,[]);
      await assert.rejects(respond(db,outsider,invite,'accept'),/COLLABORATION_UNAVAILABLE/);
      await assert.rejects(respond(db,primary,invite,'accept'),/COLLABORATION_ACTION_UNAVAILABLE/);
      await assert.rejects(actor(db,primary,'select public.collaboration_invite_v1($1,$2)',[shared.id,outsider]),/ONE_COLLABORATOR_ONLY/);
    });
    await t.test('accept shares one thread with both follower audiences and both profile grids',async()=>{
      assert.equal((await respond(db,collaborator,invite,'accept')).status,'accepted');
      assert.equal((await respond(db,collaborator,invite,'accept')).status,'accepted','same Accept replay stays idempotent');
      assert.equal(await visible(db,primaryFollower,shared),true);assert.equal(await visible(db,coFollower,shared),true);
      assert.equal(await visible(db,outsider,shared),false,'followers-only does not become Public');
      await db.query('update social_posts set like_count=7,comment_count=3 where id=$1',[shared.id]);
      for(const username of ['ester','dukuduku']){
        const result=(await actor(db,coFollower,"select public.profile_activity_feed_phase33($1,'posts',40,0) feed",[username]))[0].feed;
        const item=result.items.find(p=>p.id===shared.id);
        assert.ok(item,username);assert.equal(item.like_count,7);assert.equal(item.comment_count,3);
        assert.equal(item.creators.length,2);
        assert.deepEqual(item.creators.map(c=>c.is_verified),[true,true]);
      }
      const following=await actor(db,coFollower,"select post_id from public.social_home_feed_ranked_v3('following',1000,0,null)");
      assert.equal(following.filter(p=>p.post_id===shared.id).length,1);
      const notices=(await db.query("select count(*)::int n from social_notifications where collaboration_id=$1 and notification_event='collaboration_accepted'",[invite.id])).rows[0].n;
      assert.equal(notices,1);
    });
    await t.test('one blocked creator is masked while two blocked creators hide the post',async()=>{
      await db.query('insert into social_blocks values($1,$2)',[coFollower,primary]);
      assert.equal(await visible(db,coFollower,shared),true);
      let names=(await actor(db,coFollower,'select private.collaboration_creators($1) names',[shared.id]))[0].names;
      assert.equal(names[0].username,'dukuduku');assert.equal(names[1].display_name,'SautiLink member 2');
      assert.equal(names[1].masked,true);assert.equal(names[1].id,undefined);assert.equal(names[1].username,undefined);
      const feed=(await actor(db,coFollower,"select public.profile_activity_feed_phase33('dukuduku','posts',40,0) feed"))[0].feed;
      assert.ok(feed.items.some(p=>p.id===shared.id),'masked primary does not drop collaborator profile entry');
      await db.query('insert into social_blocks values($1,$2)',[coFollower,collaborator]);
      assert.equal(await visible(db,coFollower,shared),false);
      await db.exec('delete from social_blocks');
      await db.query('insert into social_blocks values($1,$2)',[primaryFollower,collaborator]);
      names=(await actor(db,primaryFollower,'select private.collaboration_creators($1) names',[shared.id]))[0].names;
      assert.equal(names[0].username,'ester');assert.equal(names[1].masked,true);
      await db.exec('delete from social_blocks');
    });
    await t.test('a stale follow of a blocked creator cannot grant followers-only access',async()=>{
      await db.query('insert into social_blocks values($1,$2)',[primaryFollower,primary]);
      assert.equal(await visible(db,primaryFollower,shared),false);
      await db.exec('delete from social_blocks');
    });
    await t.test('Mute and parent-account availability still restrict shared media/posts',async()=>{
      await db.query('insert into social_mutes values($1,$2)',[coFollower,primary]);
      assert.equal(await visible(db,coFollower,shared),false);await db.exec('delete from social_mutes');
      await db.query("insert into social_account_deletion_requests values($1,'pending')",[primary]);
      assert.equal(await visible(db,coFollower,shared),false);
      await assert.rejects(actor(db,collaborator,'select public.collaboration_state_v1(null,$1)',[invite.id]),/COLLABORATION_UNAVAILABLE/);
      await db.exec('delete from social_account_deletion_requests');
    });
    await t.test('collaborator can leave without deleting the original; primary can reinvite and cancel',async()=>{
      assert.equal((await respond(db,collaborator,invite,'leave')).status,'left');
      assert.equal(await visible(db,primaryFollower,shared),true);assert.equal(await visible(db,coFollower,shared),false);
      assert.equal((await db.query('select count(*)::int n from social_posts where id=$1',[shared.id])).rows[0].n,1);
      const newer=(await actor(db,primary,'select public.collaboration_invite_v1($1,$2) id',[shared.id,collaborator]))[0].id;
      const cancelled=await respond(db,primary,{id:newer},'cancel');
      assert.equal(cancelled.status,'cancelled');
      await assert.rejects(respond(db,collaborator,{id:newer},'accept'),/COLLABORATION_ACTION_UNAVAILABLE/);
    });
    await t.test('seven-day expiry is enforced by action time, independent of cleanup schedule',async()=>{
      const post=await publish(db,{request:id(103)});const expiring=await invitation(db,post);
      await db.query("update social_post_collaborations set invited_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[expiring.id]);
      const state=(await actor(db,collaborator,'select public.collaboration_state_v1(null,$1) s',[expiring.id]))[0].s;
      assert.equal(state.status,'expired');
      assert.equal((await respond(db,collaborator,expiring,'accept')).status,'expired');
      assert.equal((await db.query('select has_collaboration from social_posts where id=$1',[post.id])).rows[0].has_collaboration,false);
    });
    await t.test('creator-to-creator Block ends acceptance and does not delete primary content',async()=>{
      const post=await publish(db,{request:id(104)});const record=await invitation(db,post);
      await respond(db,collaborator,record,'accept');
      await db.query('insert into social_blocks values($1,$2)',[collaborator,primary]);
      assert.equal((await db.query('select status from social_post_collaborations where id=$1',[record.id])).rows[0].status,'removed');
      assert.equal((await db.query('select count(*)::int n from social_posts where id=$1',[post.id])).rows[0].n,1);
      await db.exec('delete from social_blocks');
    });
    await t.test('media and post roll back together; no forged or foreign attachment is published',async()=>{
      const media=id(200);
      await db.query("insert into social_post_media(id,owner_id,upload_status,media_kind,width,height,expires_at) values($1,$2,'ready','image',1000,1000,now()+interval '1 hour')",[media,collaborator]);
      await assert.rejects(publish(db,{request:id(105),media:[{id:media,alt_text:''}]}),/COLLABORATION_MEDIA_NOT_READY/);
      assert.equal((await db.query('select count(*)::int n from social_posts where client_request_id=$1',[id(105)])).rows[0].n,0);
      await db.query('update social_post_media set owner_id=$1 where id=$2',[primary,media]);
      const post=await publish(db,{request:id(105),media:[{id:media,alt_text:''}]});
      const row=(await db.query('select * from social_post_media where id=$1',[media])).rows[0];
      assert.equal(row.post_id,post.id);assert.equal(row.position,0);assert.equal(row.upload_status,'attached');assert.ok(row.expires_at,'attachment preserves the production NOT NULL expiry field');
    });
    await t.test('private creator invitations require the invitee to follow the primary creator',async()=>{
      await db.query('update social_profiles set is_discoverable=false where id=$1',[primary]);
      await assert.rejects(publish(db,{request:id(106)}),/COLLABORATOR_MUST_FOLLOW_PRIVATE_CREATOR/);
      await db.query('insert into social_follows values($1,$2)',[collaborator,primary]);
      const post=await publish(db,{request:id(106)});assert.ok(post.id);
      await db.query('update social_profiles set is_discoverable=true where id=$1',[primary]);
    });
  }finally{await db.close();}
});

test('collaboration boundaries, notification delivery and public projections',async(t)=>{
  const db=await setup();
  try{
    await t.test('Preview cannot turn an already public post into a test collaboration',async()=>{
      const ordinary=id(501);
      await db.query('insert into social_posts(id,author_id,audience_owner_id) values($1,$2,$2)',[ordinary,primary]);
      await assert.rejects(actor(db,primary,'select public.collaboration_invite_v1($1,$2)',[ordinary,collaborator]),/COLLABORATION_PREVIEW_NEW_POST_REQUIRED/);
      assert.equal((await db.query('select is_collaboration_preview,has_collaboration from social_posts where id=$1',[ordinary])).rows[0].has_collaboration,false);
    });
    await db.exec('update private.collaboration_settings set enabled=true');
    const post=await publish(db,{request:id(502)}),invite=await invitation(db,post);
    await t.test('decline, reinvite and primary removal are explicit idempotent transitions',async()=>{
      assert.equal((await respond(db,collaborator,invite,'decline')).status,'declined');
      await assert.rejects(respond(db,collaborator,invite,'accept'),/COLLABORATION_ACTION_UNAVAILABLE/);
      const next=(await actor(db,primary,'select public.collaboration_invite_v1($1,$2) id',[post.id,collaborator]))[0];
      await respond(db,collaborator,next,'accept');
      assert.equal((await respond(db,primary,next,'remove')).status,'removed');
      assert.equal((await respond(db,primary,next,'remove')).status,'removed');
      assert.equal(await visible(db,outsider,post),true);
    });
    await t.test('moderated content cannot gain an accepted coauthor',async()=>{
      const next=(await actor(db,primary,'select public.collaboration_invite_v1($1,$2) id',[post.id,collaborator]))[0];
      await db.query("update social_posts set moderation_state='removed' where id=$1",[post.id]);
      await assert.rejects(respond(db,collaborator,next,'accept'),/COLLABORATION_UNAVAILABLE/);
      await db.query("update social_posts set moderation_state='visible' where id=$1",[post.id]);
      await respond(db,collaborator,next,'accept');
    });
    await t.test('guest preview includes two badges and the same post; Block never leaks the hidden name',async()=>{
      let value=(await db.query('select public.public_share_post_v2($1) post',[post.id])).rows[0].post;
      assert.equal(value.post_id,post.id);assert.equal(value.creators.length,2);
      assert.deepEqual(value.creators.map(c=>c.is_verified),[true,true]);
      await db.query('insert into social_blocks values($1,$2)',[outsider,primary]);
      value=(await actor(db,outsider,'select public.public_share_post_v2($1) post',[post.id]))[0].post;
      assert.equal(value.author_username,undefined);assert.equal(value.creators.find(c=>c.masked).username,undefined);assert.equal(value.creators[0].username,'dukuduku');
      await db.query('insert into social_blocks values($1,$2)',[outsider,collaborator]);
      assert.deepEqual(await actor(db,outsider,'select public.public_share_post_v2($1) post',[post.id]),[]);
      await db.exec('delete from social_blocks');
    });
    await t.test('activity is shared once; unrelated comment likes and self-actions are not copied',async()=>{
      const event=(await db.query("insert into social_notifications(recipient_id,actor_id,post_id,notification_type) values($1,$2,$3,'like') returning id",[primary,outsider,post.id])).rows[0];
      const copied=(await db.query('select * from social_notifications where collaboration_source_notification=$1',[event.id])).rows;
      assert.equal(copied.length,1);assert.equal(copied[0].recipient_id,collaborator);assert.equal(copied[0].post_id,post.id);
      await db.query("insert into social_notifications(recipient_id,actor_id,post_id,notification_type) values($1,$2,$3,'like')",[primary,collaborator,post.id]);
      assert.equal((await db.query('select count(*)::int n from social_notifications where collaboration_source_notification is not null')).rows[0].n,1);
      const reply=id(503);await actor(db,outsider,'insert into social_posts(id,author_id,body,parent_post_id) values($1,$2,$3,$4)',[reply,outsider,'Reply',post.id]);
      await db.query("insert into social_notifications(recipient_id,actor_id,post_id,notification_type) values($1,$2,$3,'like')",[primary,outsider,reply]);
      assert.equal((await db.query('select count(*)::int n from social_notifications where collaboration_source_notification is not null')).rows[0].n,1);
    });
    await t.test('stale queued invitation, Block and disabled activity preference suppress delivery',async()=>{
      const notice=(await db.query("select id from social_notifications where collaboration_id=$1 and notification_event='collaboration_invited'",[invite.id])).rows[0];
      assert.equal((await db.query('select private.collaboration_push_allowed($1,$2) allowed',[notice.id,collaborator])).rows[0].allowed,false);
      const current=(await invitation(db,post));
      const accepted=(await db.query("select id from social_notifications where collaboration_id=$1 and notification_event='collaboration_accepted'",[current.id])).rows[0];
      assert.equal((await db.query('select private.collaboration_push_allowed($1,$2) allowed',[accepted.id,primary])).rows[0].allowed,true);
      await db.query('insert into social_member_preferences(user_id,notify_post_activity) values($1,false)',[primary]);
      assert.equal((await db.query('select private.collaboration_push_allowed($1,$2) allowed',[accepted.id,primary])).rows[0].allowed,false);
    });
    await t.test('direct invitation inserts, marker forgery and anonymous RPC calls are denied',async()=>{
      await assert.rejects(actor(db,primary,"insert into social_post_collaborations(post_id,primary_creator_id,collaborator_id,status) values($1,$2,$3,'accepted')",[post.id,primary,collaborator]),/permission denied/);
      await assert.rejects(actor(db,primary,'update social_posts set has_collaboration=true where id=$1',[post.id]),/permission denied/);
      await db.exec('set role anon');
      await assert.rejects(db.query('select public.collaboration_respond_v1($1,$2)',[invite.id,'accept']),/permission denied/);
      await db.exec('reset role');
    });
    await t.test('coauthor replies inherit the shared followers-only audience and comment permissions',async()=>{
      const shared=await publish(db,{request:id(505),visibility:'followers'}),record=await invitation(db,shared);
      await respond(db,collaborator,record,'accept');
      await db.query("update social_posts set reply_access='following' where id=$1",[shared.id]);
      const reply=id(506);
      await actor(db,collaborator,'insert into social_posts(id,author_id,body,parent_post_id) values($1,$2,$3,$4)',
        [reply,collaborator,'Coauthor reply',shared.id]);
      assert.equal(await visible(db,coFollower,{id:reply}),true);
      assert.equal(await visible(db,primaryFollower,{id:reply}),true);
      assert.equal(await visible(db,outsider,{id:reply}),false);
      const duration=(await db.query('select extract(epoch from (expires_at-invited_at))::integer seconds from social_post_collaborations where id=$1',[record.id])).rows[0].seconds;
      assert.equal(duration,7*24*60*60);
    });
    await t.test('cleanup expires invitations and a replay never makes another post or invitation',async()=>{
      const expiring=await publish(db,{request:id(504)}),record=await invitation(db,expiring);
      await db.query("update social_post_collaborations set invited_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[record.id]);
      assert.ok((await db.query('select private.collaboration_expire() n')).rows[0].n>=1);
      assert.equal((await invitation(db,expiring)).status,'expired');
      assert.equal((await publish(db,{request:id(504)})).id,expiring.id);
      assert.equal((await db.query('select count(*)::int n from social_post_collaborations where post_id=$1',[expiring.id])).rows[0].n,1);
    });
  }finally{await db.close();}
});
