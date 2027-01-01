import test from 'node:test';
import assert from 'node:assert/strict';
import {handleProfileMediaRequest} from '../src/profile-media-api.js';
const OWNER='10000000-0000-4000-8000-000000000401',OLD=`profiles/${OWNER}/avatar/10000000-0000-4000-8000-000000000402.png`;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/3ZkAAAAASUVORK5CYII=','base64');
function upload(valid=true){const body=new FormData();body.set('slot',valid?'avatar':'invalid');body.set('file',new File([png],'test.png',{type:'image/png'}));return new Request('https://sautilink.example.invalid/api/profile-media/upload',{method:'POST',headers:{Authorization:'Bearer synthetic-token'},body});}
function remove(){return new Request('https://sautilink.example.invalid/api/profile-media/remove',{method:'POST',headers:{Authorization:'Bearer synthetic-token','Content-Type':'application/json'},body:JSON.stringify({slot:'avatar'})});}
test('profile upload/remove use internal binding with exact verified user, settle uncertain and preserve existing behavior when disabled',async()=>{
 const real=globalThis.fetch;let key=OLD;let providerCalls=0,dbWrites=0,permits=0,settlements=[],mode='tracked',failDelete=false,failSettlement=false;
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(String(input));assert.equal(url.origin,'https://rggpyiterdbbugluejcs.supabase.co');
  if(url.pathname==='/auth/v1/user')return new Response(JSON.stringify({id:OWNER}),{status:200});
  assert.equal(url.pathname,'/rest/v1/social_profiles');assert.equal(url.searchParams.get('id'),'eq.'+OWNER);
  if(options.method==='PATCH'){dbWrites++;key=JSON.parse(options.body).avatar_key;return new Response(JSON.stringify([{id:OWNER,avatar_key:key}]),{status:200});}
  return new Response(JSON.stringify([{id:OWNER,username:'qa_test',avatar_key:key,header_key:null,is_discoverable:true}]),{status:200});
 };
 const env={LIFECYCLE_PROVIDER_WRITES_ENABLED:'true',LIFECYCLE_PROVIDER_WRITES:{
  async begin(owner,kind,operationId){permits++;assert.equal(owner,OWNER);assert.equal(kind,'profile');assert.match(operationId,/^[a-f0-9-]{36}$/);return {mode,ownerId:owner,operationId};},
  async settle(owner,operationId,outcome){assert.equal(owner,OWNER);settlements.push(outcome);return !failSettlement;}
 },PROFILE_MEDIA:{async put(){providerCalls++},async delete(){providerCalls++;if(failDelete)throw Error('ambiguous provider result')}}};
 try{
  let r=await handleProfileMediaRequest(upload(false),env);assert.equal(r.status,400);assert.equal(permits,0);
  mode='blocked';r=await handleProfileMediaRequest(upload(),env);assert.equal(r.status,409);assert.equal(providerCalls,0);assert.equal(dbWrites,0);
  mode='tracked';r=await handleProfileMediaRequest(upload(),env);assert.equal(r.status,200);assert.equal(dbWrites,1);assert.equal(providerCalls,2);assert.equal(settlements.at(-1),'completed');
  failDelete=true;r=await handleProfileMediaRequest(upload(),env);assert.equal(r.status,200);assert.equal(settlements.at(-1),'uncertain');
  r=await handleProfileMediaRequest(remove(),env);assert.equal(r.status,200);assert.equal((await r.json()).data.cleanupPending,true);assert.equal(settlements.at(-1),'uncertain');
  key=OLD;failDelete=false;failSettlement=true;r=await handleProfileMediaRequest(remove(),env);assert.equal(r.status,503);
  const before=permits;key=OLD;r=await handleProfileMediaRequest(remove(),{...env,LIFECYCLE_PROVIDER_WRITES_ENABLED:'false'});assert.equal(r.status,200);assert.equal(permits,before);
  key=OLD;const calls=providerCalls;r=await handleProfileMediaRequest(remove(),{...env,LIFECYCLE_PROVIDER_WRITES:undefined});assert.equal(r.status,503);assert.equal(providerCalls,calls);
 }finally{globalThis.fetch=real}
});
