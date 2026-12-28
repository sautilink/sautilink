import test from 'node:test';
import assert from 'node:assert/strict';
import {collaborationCreators} from '../src/post-collaboration-identity.js';
import {handlePublicIndexingRoutes} from '../src/public-indexing-routes.js';

test('web attribution waits for acceptance and keeps individual verification indicators',()=>{
 const post={author:{username:'ester',display_name:'Esther',is_verified:true,verification_badge_type:'team'},
   collaboration:[{status:'pending',collaborator:{username:'dukuduku',display_name:'Dukuduku',is_verified:true}}]};
 assert.deepEqual(collaborationCreators(post),[]);
 post.collaboration[0].status='accepted';
 const names=collaborationCreators(post);
 assert.deepEqual(names.map(c=>c.username),['ester','dukuduku']);
 assert.deepEqual(names.map(c=>c.is_verified),[true,true]);
 assert.equal(names[0].verification_badge_type,'team');assert.equal(names[1].primary,false);
});
test('a server-masked creator never retains a handle, avatar, ID or badge in web display data',()=>{
 const names=collaborationCreators({creators:[{username:'ester',display_name:'Esther',primary:true},
   {masked:true,username:'secret',id:'secret-id',avatar_key:'secret-avatar',is_verified:true}]});
 assert.deepEqual(names[1],{masked:true,primary:false,display_name:'SautiLink member 2'});
});
test('public collaboration page exposes one permalink with both authors and their verification',async()=>{
 const id='123e4567-e89b-42d3-a456-426614174000';
 const original=globalThis.fetch;
 globalThis.fetch=async(url)=>{
   assert.ok(String(url).includes('/rpc/public_share_post_v2'));
   return Response.json([{post_id:id,body:'Shared content',created_at:'2026-12-20T00:00:00Z',media:[],
     author_username:'ester',author_display_name:'Esther',author_is_verified:true,search_indexable:false,
     creators:[{username:'ester',display_name:'Esther',is_verified:true},{username:'dukuduku',display_name:'Dukuduku',is_verified:true}]}]);
 };
 try{
   const r=await handlePublicIndexingRoutes(new Request(`https://sautilink.com/post/${id}`),{
     ASSETS:{fetch:async()=>new Response('<html><head><title>Post</title></head><body></body></html>',{headers:{'Content-Type':'text/html'}})}});
   assert.equal(r.status,200);const html=await r.text();
   assert.match(html,/Esther and Dukuduku/);assert.match(html,/@ester/);assert.match(html,/@dukuduku/);
   assert.match(html,/"author":\[/);assert.equal(r.headers.get('X-Robots-Tag'),'noindex, nofollow, noarchive');
 }finally{globalThis.fetch=original;}
});
