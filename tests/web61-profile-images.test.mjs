import test from 'node:test';import assert from 'node:assert/strict';import {createProfileMediaCache} from '../src/profile-media-cache.js';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const client=get=>({auth:{getSession:async()=>({data:{session:{user:{id:get()},access_token:'test-token'}}})}});
test('the same profile image request is shared and original bytes survive route return',async()=>{
 let count=0;const bytes=new Uint8Array([0,5,9,15]);const cache=createProfileMediaCache({client:client(()=>a),owner:()=>a,fetcher:async(url,options)=>{count++;assert.equal(url,'/api/profile-media/creator/avatar?v=version-1');assert.equal(options.headers.Authorization,'Bearer test-token');return new Response(bytes,{headers:{'Content-Type':'image/jpeg'}});}});
 try{const [one,two]=await Promise.all([cache.get('creator','avatar','version-1'),cache.get('creator','avatar','version-1')]);assert.equal(one,two);assert.equal(await cache.get('creator','avatar','version-1'),one);assert.equal(count,1);assert.deepEqual(new Uint8Array(await (await fetch(one)).arrayBuffer()),bytes);}finally{cache.clear();}
});
test('changing an image version refreshes it without re-fetching the previous immutable version',async()=>{
 let count=0;const cache=createProfileMediaCache({client:client(()=>a),owner:()=>a,fetcher:async()=>{count++;return new Response('bytes',{headers:{'Content-Type':'image/png'}});}});
 try{const first=await cache.get('creator','header','one'),second=await cache.get('creator','header','two');assert.notEqual(first,second);assert.equal(await cache.get('creator','header','two'),second);assert.equal(count,2);}finally{cache.clear();}
});
test('an account switch cannot commit a completed image from the previous account',async()=>{
 let owner=a,finish;const cache=createProfileMediaCache({client:client(()=>owner),owner:()=>owner,fetcher:()=>new Promise(resolve=>finish=resolve)});
 const pending=cache.get('creator','avatar','one');await new Promise(setImmediate);owner=b;finish(new Response('private',{headers:{'Content-Type':'image/jpeg'}}));await assert.rejects(pending,/Account changed/);assert.equal(cache.peek('creator','avatar','one'),undefined);cache.clear();
});
test('avatar fetching is bounded to three concurrent requests across a long feed',async()=>{
 let active=0,peak=0;const cache=createProfileMediaCache({client:client(()=>a),owner:()=>a,fetcher:async()=>{active++;peak=Math.max(peak,active);await new Promise(setImmediate);active--;return new Response('image',{headers:{'Content-Type':'image/webp'}});}});
 try{await Promise.all(Array.from({length:50},(_,i)=>cache.get('creator'+i,'avatar','one')));assert.equal(peak,3);assert.equal(cache.snapshot().entries,50);}finally{cache.clear();}
});
test('missing images have a short negative cache and uploaded replacements can invalidate it',async()=>{
 let count=0;const cache=createProfileMediaCache({client:client(()=>a),owner:()=>a,fetcher:async()=>{count++;return new Response(null,{status:404});}});
 try{assert.equal(await cache.get('creator','avatar'),null);assert.equal(await cache.get('creator','avatar'),null);assert.equal(count,1);cache.invalidate('creator');await cache.get('creator','avatar');assert.equal(count,2);}finally{cache.clear();}
});
