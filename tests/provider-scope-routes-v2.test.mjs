import test from 'node:test';
import assert from 'node:assert/strict';
import {runScopedProviderWrite,rootProviderEnv} from '../src/provider-write-scope-v2.js';
import {handleSautiMediaRequest} from '../src/sauti-media-api.js';
import {handleSautiRequest} from '../src/sauti-posts-api.js';
import {handleStoriesRequest} from '../src/stories-api.js';
import {handleDmMediaRequest} from '../src/dm-media-api.js';
import {handleRoomMediaRequest} from '../src/room-media-api.js';
import {createSautiStoryStreamUpload} from '../src/sauti-stream-lifecycle.js';

const A='10000000-0000-4000-8000-000000000401';
const B='10000000-0000-4000-8000-000000000402';
const ID='10000000-0000-4000-8000-000000000403';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/3ZkAAAAASUVORK5CYII=','base64');
const json=x=>new Response(JSON.stringify(x));
const req=(path,method,body,headers={})=>new Request('https://preview.example.invalid'+path,{method,body,headers:{Authorization:'Bearer synthetic-token',...headers}});
function fixture(){
 const events=[],active=new Map(),modes=new Map(),objects=new Map();
 let defaultMode='tracked',broken=false,settleFail=false;
 const binding={
  async begin(owner,kind,operationId){
   events.push(['begin',owner,kind]);const mode=modes.get(owner)||defaultMode;
   if(mode==='tracked')active.set(operationId,owner);
   return {mode,ownerId:owner,operationId};
  },
  async beginDm(owner,conversationId,operationId){
   const permit=await this.begin(owner,'dm_attachment',operationId);
   events.push(['dm_scope',owner,conversationId]);
   return {...permit,conversationId};
  },
  async settle(owner,operationId,outcome){
   assert.equal(active.get(operationId),owner);events.push(['settle',owner,outcome]);
   if(settleFail)return false;active.delete(operationId);return true;
  }
 };
 const bucket={
  async head(key){return objects.get(key)||null},
  async get(key){return objects.get(key)||null},
  async put(key,data,opts={}){
   events.push(['put',key]);if(broken)throw Error('response lost');
   const prior=objects.get(key);
   if(opts.onlyIf?.etagDoesNotMatch==='*'&&prior)return null;
   if(opts.onlyIf?.etagMatches&&opts.onlyIf.etagMatches!==prior?.etag)return null;
   const text=typeof data==='string'?data:'';
   const object={etag:crypto.randomUUID(),size:typeof data==='string'?Buffer.byteLength(data):data.byteLength,
    customMetadata:opts.customMetadata,text:async()=>text};
   objects.set(key,object);return object;
  },
  async delete(key){events.push(['delete',key]);if(broken)throw Error('response lost');for(const k of Array.isArray(key)?key:[key])objects.delete(k);},
  async createMultipartUpload(key){
   events.push(['multipart',key]);
   return {async uploadPart(part){events.push(['part',part]);return {partNumber:part,etag:'e'}},
    async complete(){events.push(['complete']);return {etag:'done'}},async abort(){events.push(['abort'])}};
  }
 };
 const env={LIFECYCLE_PROVIDER_WRITES_ENABLED:'true',LIFECYCLE_PROVIDER_WRITES:binding,SAUTI_MEDIA:bucket,PROFILE_MEDIA:bucket,
  SAUTI_MEDIA_BEGIN_LIMITER:{limit:async()=>({success:true})},SAUTI_CREATE_LIMITER:{limit:async()=>({success:true})},
  SAUTI_DELETE_LIMITER:{limit:async()=>({success:true})},DM_MEDIA_UPLOAD_LIMITER:{limit:async()=>({success:true})},
  DM_MEDIA_SUPABASE_URL:'https://synthetic.supabase.co',DM_MEDIA_SUPABASE_KEY:'synthetic',
  SAUTI_STORIES_ENABLED:'true',SAUTI_STORIES_WORKER_KEY:'synthetic',SAUTI_STREAM_ENABLED:'true',
  SAUTI_STREAM_ORIGIN:'https://customer-test.cloudflarestream.com',SAUTI_STREAM_SOURCE_KEY:'A'.repeat(43),
  SAUTI_STREAM_STORAGE_SECONDS:'1000',SAUTI_STREAM_INITIAL_SECONDS:'0',
  STREAM:{video:()=>({async details(){return null},async delete(){events.push(['stream-delete'])}}),
   videos:{async list(){return []}},async upload(){throw Error('unused')},
   async createDirectUpload(spec){events.push(['direct-upload',spec.creator]);return {uid:'a'.repeat(32),uploadURL:'https://upload.videodelivery.net/'+'b'.repeat(32)}}}
 };
 return {events,active,modes,env,objects,mode(v){defaultMode=v},break(v){broken=v},failSettle(v){settleFail=v}};
}
const settlement=f=>f.events.filter(x=>x[0]==='settle').at(-1)?.[2];
const count=(f,kind)=>f.events.filter(x=>x[0]===kind).length;

test('exact DM writer permit rejects unknown and cross-conversation provider keys before mutation',async()=>{
 const f=fixture();const opts={conversationId:ID};
 await assert.rejects(runScopedProviderWrite(f.env,A,'dm_attachment',env=>env.SAUTI_MEDIA.put(`dm/${B}/${A}/${ID}.png`,'x'),opts),/DM_PROVIDER_KEY_OUTSIDE_SCOPE/);
 assert.equal(count(f,'put'),0);assert.equal(settlement(f),'uncertain');
 await assert.rejects(runScopedProviderWrite(f.env,A,'dm_attachment',env=>env.SAUTI_MEDIA.put('x','x')),/DM_WRITE_SCOPE_INVALID/);
 await runScopedProviderWrite(f.env,A,'dm_attachment',env=>env.SAUTI_MEDIA.put(`dm/${ID}/${A}/${B}.png`,'x'),opts);
 assert.equal(count(f,'put'),1);assert.equal(settlement(f),'completed');
});

test('direct story capability registers before provider call, durably issues only after R2 save and replays only proof-backed URLs',async()=>{
 const f=fixture(),binding=f.env.LIFECYCLE_PROVIDER_WRITES,receipts=new Map();let allowRegister=true,allowReplay=true;
 f.env.LIFECYCLE_STREAM_UPLOAD_RECEIPTS_ENABLED='true';
 binding.registerDirectUpload=async(owner,operationId,r)=>{
  assert.equal(f.active.get(operationId),owner);f.events.push(['receipt-register',r.storyId]);
  if(!allowRegister)return false;receipts.set(operationId,r);return true;
 };
 binding.finishDirectUpload=async(owner,operationId,r)=>{
  assert.equal(f.active.get(operationId),owner);assert.equal(receipts.get(operationId).generation,r.generation);
  assert.equal(JSON.parse(await f.objects.get('stream-jobs/v2/story/'+r.storyId+'.json').text()).stream_uid,r.uid);
  f.events.push(['receipt-issued',r.uid]);f.active.delete(operationId);return true;
 };
 binding.verifyDirectUploadReplay=async(owner,r)=>{assert.equal(owner,A);return allowReplay&&[...receipts.values()].some(x=>x.storyId===r.storyId&&x.generation===r.generation)};
 const story={id:ID,owner_id:A};
 const result=await createSautiStoryStreamUpload(f.env,story,1000);
 assert.equal(result.stream_uid,'a'.repeat(32));assert.equal(count(f,'receipt-register'),1);assert.equal(count(f,'receipt-issued'),1);
 assert.ok(f.events.findIndex(x=>x[0]==='receipt-register')<f.events.findIndex(x=>x[0]==='direct-upload'));
 assert.equal(count(f,'settle'),0);
 assert.equal((await createSautiStoryStreamUpload(f.env,story,1001)).upload_url,result.upload_url);
 assert.equal(count(f,'direct-upload'),1);allowReplay=false;
 assert.equal(await createSautiStoryStreamUpload(f.env,story,1001),null);
 allowRegister=false;await assert.rejects(createSautiStoryStreamUpload(f.env,{id:B,owner_id:A},1000),/STREAM_RECEIPT_UNAVAILABLE/);
 assert.equal(count(f,'direct-upload'),1);assert.equal(settlement(f),'uncertain');
});

test('lost direct response never produces issued receipt or replayable URL',async()=>{
 const f=fixture(),binding=f.env.LIFECYCLE_PROVIDER_WRITES;
 f.env.LIFECYCLE_STREAM_UPLOAD_RECEIPTS_ENABLED='true';
 binding.registerDirectUpload=async()=>true;
 binding.finishDirectUpload=async()=>{assert.fail('unknown result must never issue')};
 f.env.STREAM.createDirectUpload=async()=>{throw Error('provider response lost')};
 assert.equal(await createSautiStoryStreamUpload(f.env,{id:ID,owner_id:A},1000),null);
 assert.equal(settlement(f),'uncertain');
 const job=JSON.parse(await f.objects.get('stream-jobs/v2/story/'+ID+'.json').text());
 assert.equal(job.state,'unknown');assert.equal(job.upload_url,undefined);
});

test('logical scope: blocked, outside cohort, disabled, lost provider response, missing settlement',async()=>{
 const f=fixture();const run=()=>runScopedProviderWrite(f.env,A,'post_upload',async env=>{await env.SAUTI_MEDIA.put('a',new Uint8Array(1));return 'ok'});
 f.mode('blocked');await assert.rejects(run,/ACCOUNT_WRITE_UNAVAILABLE/);assert.equal(count(f,'put'),0);
 f.mode('tracked');assert.equal(await run(),'ok');assert.equal(settlement(f),'completed');assert.equal(f.active.size,0);
 f.break(true);
 await runScopedProviderWrite(f.env,A,'post_upload',async env=>{await env.SAUTI_MEDIA.delete('a').catch(()=>{});return 'ok'});
 assert.equal(settlement(f),'uncertain');
 f.break(false);f.mode('outside_canary');let old=count(f,'settle');assert.equal(await run(),'ok');assert.equal(count(f,'settle'),old);
 f.env.LIFECYCLE_PROVIDER_WRITES_ENABLED='false';old=count(f,'begin');assert.equal(await run(),'ok');assert.equal(count(f,'begin'),old);
 f.env.LIFECYCLE_PROVIDER_WRITES_ENABLED='true';f.mode('tracked');f.failSettle(true);
 await assert.rejects(run,/WRITE_SETTLEMENT_UNAVAILABLE/);assert.equal(f.active.size,1);
});

test('multipart completes or aborts under permit; abandoned and late work are unresolved',async()=>{
 const f=fixture();let escaped;
 await runScopedProviderWrite(f.env,A,'post_upload',async env=>{
  escaped=env;const u=await env.SAUTI_MEDIA.createMultipartUpload('a');await u.uploadPart(1,'x');await u.complete([]);
 });assert.equal(settlement(f),'completed');
 await assert.rejects(async()=>escaped.SAUTI_MEDIA.put('late','x'),/WRITE_SCOPE_CLOSED/);
 assert.equal(count(f,'put'),0);
 await runScopedProviderWrite(f.env,A,'post_upload',async env=>{const u=await env.SAUTI_MEDIA.createMultipartUpload('a');await u.abort()});
 assert.equal(settlement(f),'completed');
 await runScopedProviderWrite(f.env,A,'post_upload',async env=>{await env.SAUTI_MEDIA.createMultipartUpload('a')});
 assert.equal(settlement(f),'uncertain');
});

test('nested owner and shared actor/room scopes retain both fences',async()=>{
 const f=fixture();
 await runScopedProviderWrite(f.env,A,'room_media',async env=>{
  assert.equal(rootProviderEnv(env),f.env);
  await runScopedProviderWrite(env,A,'room_media',async env=>{await env.PROFILE_MEDIA.put('room','x')});
 });
 assert.equal(count(f,'begin'),1);assert.equal(settlement(f),'completed');
 f.modes.set(B,'outside_canary');f.break(true);
 await runScopedProviderWrite(f.env,A,'room_media',env=>runScopedProviderWrite(env,B,'room_media',async env=>{await env.PROFILE_MEDIA.delete('room').catch(()=>{})}));
 assert.equal(settlement(f),'uncertain');
 f.modes.set(B,'blocked');const writes=count(f,'delete');
 await assert.rejects(runScopedProviderWrite(f.env,A,'room_media',env=>runScopedProviderWrite(env,B,'room_media',async env=>{await env.PROFILE_MEDIA.delete('room')})),/ACCOUNT_WRITE_UNAVAILABLE/);
 assert.equal(count(f,'delete'),writes);
});

test('actual post image begin/upload/finalize/delete routes perform no provider or DB mutation while blocked',async()=>{
 const f=fixture();const old=fetch;let row=null,db=0;
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(String(input));if(url.pathname==='/auth/v1/user')return json({id:A});
  if(url.pathname==='/rest/v1/social_posts'){db++;return json([{id:ID}])}
  assert.equal(url.pathname,'/rest/v1/social_post_media');
  if(options.method==='POST'){db++;row={...JSON.parse(options.body),post_id:null};return json([row])}
  if(options.method==='PATCH'){db++;Object.assign(row,JSON.parse(options.body));return json([row])}
  if(options.method==='DELETE'){db++;const prior=row;row=null;return json([prior])}
  if(url.searchParams.has('expires_at'))return json([]);
  return json(row?[row]:[]);
 };
 try{
  const begin=()=>handleSautiMediaRequest(req('/api/sauti-media/begin','POST',JSON.stringify({content_type:'image/png',size_bytes:png.length})),f.env);
  f.mode('blocked');assert.equal((await begin()).status,409);assert.equal(db,0);
  f.mode('tracked');assert.equal((await begin()).status,201);const id=row.id;
  const upload=()=>handleSautiMediaRequest(req('/api/sauti-media/upload/'+id,'PUT',png,{'Content-Type':'image/png'}),f.env);
  f.mode('blocked');assert.equal((await upload()).status,409);assert.equal(count(f,'put'),0);
  f.mode('tracked');assert.equal((await upload()).status,200);assert.equal(settlement(f),'completed');
  assert.equal((await handleSautiMediaRequest(req('/api/sauti-media/finalize/'+id,'POST'),f.env)).status,200);
  f.mode('blocked');assert.equal((await handleSautiRequest(req('/api/sauti/'+ID,'DELETE'),f.env)).status,409);
  assert.equal((await handleSautiMediaRequest(req('/api/sauti-media/'+id,'DELETE'),f.env)).status,409);
  f.mode('tracked');assert.equal((await handleSautiMediaRequest(req('/api/sauti-media/'+id,'DELETE'),f.env)).status,200);
  assert.equal(f.objects.size,0);assert.equal(settlement(f),'completed');
 }finally{globalThis.fetch=old;}
});

test('actual story image route denies dormant owner before provider put; direct video URL holds unresolved receipt',async()=>{
 const f=fixture();const old=fetch;
 const row={id:ID,owner_id:A,media_kind:'image',content_type:'image/png',size_bytes:png.length,object_key:`stories/${A}/${ID}.png`,status:'pending'};
 globalThis.fetch=async input=>{assert.equal(new URL(String(input)).pathname,'/rest/v1/rpc/stories_upload');return json(row)};
 try{
  const upload=()=>handleStoriesRequest(req('/api/stories/uploads/'+ID,'PUT',png,{'Content-Type':'image/png'}),f.env);
  f.mode('blocked');assert.equal((await upload()).status,409);assert.equal(count(f,'put'),0);
  f.mode('tracked');assert.equal((await upload()).status,200);assert.equal(settlement(f),'completed');
  const direct=await createSautiStoryStreamUpload(f.env,{id:ID,owner_id:A},1000);
  assert.equal(direct.stream_uid,'a'.repeat(32));assert.equal(count(f,'direct-upload'),1);
  assert.equal(settlement(f),'uncertain');
  f.mode('blocked');assert.equal(await createSautiStoryStreamUpload(f.env,{id:ID,owner_id:A},1001),null);
  assert.equal(count(f,'direct-upload'),1);
 }finally{globalThis.fetch=old;}
});

test('actual chunk PUT uses the authenticated owner fence, exact chunk key, and durable response-loss hold',async()=>{
 const f=fixture();const old=fetch;
 const row={id:ID,owner_id:A,media_kind:'video',content_type:'video/mp4',size_bytes:8*1024*1024+1,
  object_key:`sauti/${A}/${ID}.mp4`,upload_status:'pending',post_id:null,expires_at:new Date(Date.now()+60000).toISOString()};
 globalThis.fetch=async input=>new URL(String(input)).pathname==='/auth/v1/user'?json({id:A}):json([row]);
 try{
  const upload=()=>handleSautiMediaRequest(req('/api/sauti-media/upload/'+ID+'?part=2','PUT',new Uint8Array([42]),{'Content-Type':'video/mp4'}),f.env);
  f.mode('blocked');assert.equal((await upload()).status,409);assert.equal(count(f,'put'),0);
  f.mode('tracked');assert.equal((await upload()).status,200);
  assert.ok(f.objects.has(`post-upload-parts/v1/${A}/${ID}/2`));assert.equal(settlement(f),'completed');
  f.break(true);assert.equal((await upload()).status,502);assert.equal(settlement(f),'uncertain');
 }finally{globalThis.fetch=old;}
});

test('actual DM upload gate and Room cover owner gate stop writes; existing DM cleanup never deletes bytes on failed DB removal',async()=>{
 const f=fixture();const old=fetch;let db=0,dmRpc=0;
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(String(input));if(url.pathname==='/auth/v1/user')return json({id:A});
  if(url.pathname==='/rest/v1/dm_message_attachments'&&options.method==='DELETE')return json([]);
  if(url.pathname==='/rest/v1/dm_message_attachments'&&options.method==='POST'){db++;return json([JSON.parse(options.body)])}
  if(url.pathname==='/rest/v1/dm_message_attachments'&&options.method==='PATCH'){db++;return json([{id:ID}])}
  if(url.pathname==='/rest/v1/dm_message_attachments')return json([{id:ID,conversation_id:B,object_key:`dm/${B}/${A}/${ID}.png`}]);
  if(url.pathname==='/rest/v1/dm_conversations')return json([{id:B,member_one_id:A,member_two_id:B}]);
  if(url.pathname==='/rest/v1/rpc/dm_write_available_v2'){dmRpc++;return json(true);}
  if(url.pathname==='/rest/v1/social_circles'&&options.method==='PATCH'){db++;assert.equal(url.searchParams.get('owner_id'),'eq.'+B);return json([{id:ID}])}
  if(url.pathname==='/rest/v1/social_circles')return json([{id:ID,owner_id:B,slug:'qa-room',cover_key:`rooms/${ID}/cover/${A}.png`}]);
  if(url.pathname==='/rest/v1/social_circle_members')return json([{member_role:'admin'}]);
  throw Error('unexpected synthetic route '+url.pathname);
 };
 try{
  const upload=()=>handleDmMediaRequest(req('/api/dm-media/upload','POST',png,{'Content-Type':'image/png','X-Sauti-Conversation-ID':B,'X-Sauti-Media-Kind':'photo','X-Sauti-Size-Bytes':String(png.length)}),f.env);
  f.mode('blocked');assert.equal((await upload()).status,409);assert.equal(count(f,'put'),0);
  f.mode('tracked');assert.equal((await upload()).status,201);assert.equal(count(f,'delete'),0);assert.equal(db,2);
  f.modes.set(B,'blocked');const remove=()=>handleRoomMediaRequest(req('/api/room-media/remove','DELETE',JSON.stringify({room_id:ID})),f.env);
  assert.equal((await remove()).status,409);assert.equal(db,2);
  f.modes.set(B,'tracked');assert.equal((await remove()).status,200);assert.equal(db,3);
  assert.equal(count(f,'delete'),1);
  const rpcBefore=dmRpc;const beginsBefore=count(f,'begin');
  f.env.LIFECYCLE_PROVIDER_WRITES_ENABLED='false';f.mode('blocked');
  assert.equal((await upload()).status,201);assert.equal(dmRpc,rpcBefore);assert.equal(count(f,'begin'),beginsBefore);
 }finally{globalThis.fetch=old;}
});
