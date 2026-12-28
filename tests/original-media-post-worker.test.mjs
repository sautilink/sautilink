import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSautiRequest} from '../src/sauti-posts-api.js';
import {publishOriginalMediaPost,recoverOriginalMediaPost} from '../src/original-media-post-publication.js';
const owner='11111111-1111-4111-8111-111111111111',media='22222222-2222-4222-8222-222222222222';
const postId='33333333-3333-4333-8333-333333333333';
const session={auth:'Bearer synthetic-session',user:{id:owner}};
const args={requestId:media,body:'Photo fixture',visibility:'public',replyAccess:'everyone',audio:null,media:[{id:media,alt_text:''}]};
const post={id:postId,author_id:owner,body:args.body,visibility:'public',reply_access:'everyone',media_count:1,audio_selection:null};
const json=(value,status=200)=>Response.json(value,{status});
async function mock(fn,run){const old=globalThis.fetch;globalThis.fetch=fn;try{return await run();}finally{globalThis.fetch=old;}}
const request=()=>new Request('https://sautilink.com/api/sauti',{method:'POST',headers:{Authorization:session.auth,'Content-Type':'application/json','X-SautiLink-Publish-Protocol':'atomic-media-v1'},
 body:JSON.stringify({body:args.body,media:args.media})});
const env={SAUTI_CREATE_LIMITER:{limit:async()=>({success:true})},SAUTI_STORIES_WORKER_KEY:'synthetic-worker-secret',
 SAUTI_MEDIA:{head:async()=>({size:99,customMetadata:{ownerId:owner,mediaId:media,validated:'true'}})}};
test('ordinary media uses a stable old-client retry key and one atomic RPC after storage and hold checks',async()=>{
 const paths=[];
 await mock(async(url,init={})=>{
  const u=new URL(url);paths.push([u.pathname,init.method||'GET']);
  if(u.pathname.endsWith('/auth/v1/user'))return json({id:owner});
  if(u.pathname.endsWith('/original_media_post_status_v1')){assert.equal(JSON.parse(init.body).p_request,media);return json(null);}
  if(u.pathname.endsWith('/social_post_media'))return json([{id:media,owner_id:owner,object_key:'synthetic',media_kind:'image',content_type:'image/png',size_bytes:99,width:1080,height:1350}]);
  if(u.pathname.endsWith('/room_held_media_uploads'))return json([]);
  if(u.pathname.endsWith('/publish_original_media_post_v1')){const p=JSON.parse(init.body);assert.equal(p.p_request,media);assert.equal(p.p_worker_key,env.SAUTI_STORIES_WORKER_KEY);return json(post);}
  throw Error('Unexpected '+u.pathname);
 },async()=>{const response=await handleSautiRequest(request(),env);assert.equal(response.status,201,await response.clone().text());});
 assert.equal(paths.filter(([path])=>path.endsWith('/publish_original_media_post_v1')).length,1);
 assert.equal(paths.some(([path,method])=>path.endsWith('/social_posts')||['PATCH','DELETE'].includes(method)),false);
});
test('lost response recovers exact original media without a second create, attachment or R2 fetch',async()=>{
 const calls=[];
 await mock(async(url)=>{const path=new URL(url).pathname;calls.push(path);
  if(path.endsWith('/auth/v1/user'))return json({id:owner});
  if(path.endsWith('/original_media_post_status_v1'))return json({post,media:args.media});
  throw Error('Recovery must not perform '+path);
 },async()=>{const response=await handleSautiRequest(request(),{...env,SAUTI_MEDIA:{head:()=>{throw Error('No R2 retry read');}}});
  assert.equal(response.status,201,await response.clone().text());assert.equal((await response.json()).data.post.id,postId);});
 assert.equal(calls.length,2);
});
test('changed recovery intent and foreign response never confirm a successful post',async()=>{
 await mock(async()=>json({post:{...post,author_id:'foreign'},media:args.media}),async()=>{
  assert.equal((await recoverOriginalMediaPost(session,args)).error.status,409);
 });
 await mock(async()=>json({post,media:args.media}),async()=>{
  assert.equal((await recoverOriginalMediaPost(session,{...args,body:'Different caption'})).error.status,409);
 });
});
test('database failure keeps the draft retryable and does not expose attestation or database diagnostics',async()=>{
 await mock(async()=>json({message:'private failure synthetic-worker-secret'},500),async()=>{
  const result=await publishOriginalMediaPost(session,env,args);assert.equal(result.error.status,503);
  assert.doesNotMatch(await result.error.text(),/synthetic-worker-secret|private failure/);
 });
 assert.equal((await publishOriginalMediaPost(session,{},args)).error.status,503);
});
test('released clients without the opt-in protocol retain the existing publication path',async()=>{
 const paths=[];
 await mock(async(url,init={})=>{const path=new URL(url).pathname;paths.push(path);
  if(path.endsWith('/auth/v1/user'))return json({id:owner});
  if(path.endsWith('/room_held_media_uploads'))return json([]);
  if(path.endsWith('/social_post_media'))return init.method==='PATCH'?json([{id:media}]):json([{id:media,owner_id:owner,
    object_key:'synthetic',media_kind:'image',content_type:'image/png',size_bytes:99,width:1080,height:1350}]);
  if(path.endsWith('/social_posts')&&init.method==='POST')return json([post],201);
  throw Error('Unexpected legacy request '+path);
 },async()=>{
  const legacy=request();legacy.headers.delete('X-SautiLink-Publish-Protocol');
  const response=await handleSautiRequest(legacy,env);assert.equal(response.status,201,await response.clone().text());
 });
 assert.equal(paths.some(path=>path.includes('original_media_post')),false);
});
