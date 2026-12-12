import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
const source=fs.readFileSync(new URL('../supabase/functions/sautilink-push-dispatch/index.ts',import.meta.url),'utf8');
const start=source.indexOf('async function buildSocialPayload');
const fn=stripTypeScriptTypes(`(${source.slice(start,source.indexOf('async function buildMessagePayload',start)).trim()})`);
const id='00000000-0000-4000-8000-000000000001', recipient='00000000-0000-4000-8000-000000000002';
async function payload({type='like',count=1,depth=0,latest='42',allowed=true,grouping=true}={}) {
 const build=vm.runInNewContext(fn,{
  clean:v=>String(v??'').trim(),isUuid:v=>/^[a-f0-9-]{36}$/.test(v),memberNoticeCopy:()=>'',
  actorName:()=> '@first',getActor:async()=>({username:'first'}),
  adminRest:async(path)=> {
   if(path.startsWith('social_notifications?')) return {ok:true,body:[{notification_type:type,actor_id:recipient,post_id:id}]};
   if(path.startsWith('social_member_preferences?')) return {ok:true,body:[{notification_grouping_v2:grouping}]};
   if(path.startsWith('social_posts?')) return {ok:true,body:[{id,parent_post_id:depth?id:null,root_post_id:id,thread_depth:depth}]};
   if(path==='rpc/social_push_notification_group_v2') return {ok:true,body:allowed?{
    head_id:latest,actor_count:count,actor_names:['@first','@second'],notification_tag:`sl:${recipient}:${type}:${id}`,
   }:null};
   throw Error(`Unexpected ${path}`);
  }
 });
 return build('42',recipient);
}
test('push combines actors and uses a stable replacement tag',async()=>{
 assert.equal((await payload()).body,'@first liked your post.');
 assert.equal((await payload({count:2})).body,'@first and @second liked your post.');
 const many=await payload({count:3});assert.equal(many.body,'@first and 2 others liked your post.');
 assert.equal(many.notificationTag,`sl:${recipient}:like:${id}`);
});
test('post comments, nested replies and comment likes have accurate copy',async()=>{
 assert.equal((await payload({type:'reply',depth:1})).body,'@first commented on your post.');
 assert.equal((await payload({type:'reply',depth:2})).body,'@first replied to your comment.');
 assert.equal((await payload({depth:1})).body,'@first liked your comment.');
});
test('stale queued events and newly suppressed activity cannot overwrite a group',async()=>{
 assert.equal(await payload({latest:'43'}),null);
 assert.equal(await payload({allowed:false}),null);
});
test('accounts without a new Preview/client retain their existing ungrouped push delivery',async()=>{
 const result=await payload({grouping:false,count:3});
 assert.equal(result.notificationTag,'');assert.equal(result.body,'@first liked your post.');
});
test('FCM background and foreground payloads share the same tag',async()=>{
 const begin=source.indexOf('async function sendFcm('),end=source.indexOf('async function sendWebPush',begin);
 let sent;
 const send=vm.runInNewContext(stripTypeScriptTypes(`(${source.slice(begin,end).trim()})`),{
  config:()=>({firebase:{projectId:'test'}}),googleAccessToken:async()=> 'test',REQUEST_TIMEOUT_MS:5000,
  AbortController,DOMException,setTimeout,clearTimeout,
  fetch:async(_,request)=>{sent=JSON.parse(request.body);return {ok:true,status:200,json:async()=>({})};}
 });
 const data=await payload({count:2});await send('test-device',data);
 assert.equal(sent.message.android.notification.tag,data.notificationTag);
 assert.equal(sent.message.data.notification_tag,data.notificationTag);
 assert.equal(sent.message.notification.body,data.body);
});
