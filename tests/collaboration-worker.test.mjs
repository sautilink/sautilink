import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSautiRequest} from '../src/sauti-posts-api.js';
import {recoverCollaborativePost,publishCollaborativePost} from '../src/post-collaborations-api.js';

const primary='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const requestId='33333333-3333-4333-8333-333333333333',postId='44444444-4444-4444-8444-444444444444';
const session={auth:'Bearer synthetic-session',user:{id:primary}};
const args={requestId,collaboratorId:other,body:'A shared post',visibility:'public',replyAccess:'everyone',media:[],audio:null};
const json=(v,status=200)=>Response.json(v,{status});
async function mock(fn,run){const old=globalThis.fetch;globalThis.fetch=fn;try{return await run();}finally{globalThis.fetch=old;}}

test('lost acknowledgement recovers only the exact committed post without writing again',async()=>{
 let calls=0;
 const committed={id:postId,author_id:primary,body:args.body,visibility:'public',reply_access:'everyone',audio_selection:null};
 await mock(async(url,init)=>{
   calls++;assert.ok(String(url).endsWith('/collaboration_publish_status_v1'));
   assert.equal(init.headers.Authorization,session.auth);
   assert.deepEqual(JSON.parse(init.body),{p_request:requestId});
   return json({post:committed,collaborator_id:other,media:[]});
 },async()=>{
   assert.equal((await recoverCollaborativePost(session,args)).post.id,postId);
   const conflict=await recoverCollaborativePost(session,{...args,body:'Changed intent'});
   assert.equal(conflict.error.status,409);
 });
 assert.equal(calls,2);
});
test('worker attestation is sent server to server and never returned in an error',async()=>{
 await mock(async(url,init)=>{
   assert.ok(String(url).endsWith('/collaboration_publish_v1'));
   assert.equal(JSON.parse(init.body).p_worker_key,'synthetic-worker-secret');
   return json({message:'unexpected database details synthetic-worker-secret'},500);
 },async()=>{
   const r=await publishCollaborativePost(session,{SAUTI_STORIES_WORKER_KEY:'synthetic-worker-secret'},args);
   assert.equal(r.error.status,503);assert.doesNotMatch(await r.error.text(),/synthetic-worker-secret|unexpected database/);
 });
 const unavailable=await publishCollaborativePost(session,{},args);assert.equal(unavailable.error.status,503);
});
test('existing normal publication path does not call collaboration RPCs',async()=>{
 const paths=[];
 await mock(async(url,init={})=>{
   const u=new URL(url);paths.push(u.pathname);
   if(u.pathname.endsWith('/auth/v1/user'))return json({id:primary});
   if(u.pathname.endsWith('/social_posts')&&init.method==='POST')return json([{id:postId,author_id:primary}],201);
   throw new Error('Unexpected request '+u.pathname);
 },async()=>{
   const r=await handleSautiRequest(new Request('https://sautilink.com/api/sauti',{
     method:'POST',headers:{Authorization:session.auth,'Content-Type':'application/json'},body:JSON.stringify({body:'Ordinary post'})
   }),{SAUTI_CREATE_LIMITER:{limit:async()=>({success:true})}});
   assert.equal(r.status,201,await r.clone().text());
 });
 assert.equal(paths.some(p=>p.includes('collaboration_')),false);
});
test('collaboration publication validates creator scope and commits through its atomic RPC only',async()=>{
 const paths=[];
 await mock(async(url,init={})=>{
   const u=new URL(url);paths.push(u.pathname);
   if(u.pathname.endsWith('/auth/v1/user'))return json({id:primary});
   if(u.pathname.endsWith('/collaboration_publish_status_v1'))return json(null);
   if(u.pathname.endsWith('/collaboration_publish_v1')){
     const p=JSON.parse(init.body);assert.equal(p.p_invitee,other);assert.equal(p.p_request,requestId);
     return json({id:postId,author_id:primary});
   }
   throw new Error('Unexpected request '+u.pathname);
 },async()=>{
   const request=()=>new Request('https://sautilink.com/api/sauti',{method:'POST',headers:{Authorization:session.auth,'Content-Type':'application/json'},
     body:JSON.stringify({body:args.body,collaborator_id:other,client_request_id:requestId})});
   const r=await handleSautiRequest(request(),{SAUTI_CREATE_LIMITER:{limit:async()=>({success:true})},SAUTI_STORIES_WORKER_KEY:'synthetic-worker-secret'});
   assert.equal(r.status,201,await r.clone().text());
   assert.equal((await r.json()).data.post.id,postId);
 });
 assert.equal(paths.filter(p=>p.endsWith('/collaboration_publish_v1')).length,1);
 assert.equal(paths.some(p=>p.endsWith('/social_posts')),false);
});
