import test from 'node:test';
import assert from 'node:assert/strict';
import {createPostMediaMetadataCache} from '../src/post-media-metadata-cache.js';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const row=n=>({post_id:id(n),id:id(100+n),media_kind:'video',width:720,height:1280});
test('fifty future posts share the metadata request with opening an already warming post',async()=>{
 let calls=0,finish;const cache=createPostMediaMetadataCache({owner:()=>id(1),read:async ids=>{calls++;assert.equal(ids.length,50);return new Promise(resolve=>finish=resolve);}});
 const warm=cache.get(Array.from({length:50},(_,i)=>id(i+1))),open=cache.get([id(12)]);
 await Promise.resolve();finish(Array.from({length:50},(_,i)=>row(i+1)));
 assert.equal((await warm).size,50);assert.equal((await open).get(id(12))[0].height,1280);
 assert.equal((await cache.get([id(12)])).get(id(12))[0].width,720);assert.equal(calls,1);
});
test('changing accounts discards even a late metadata response and empty results expire',async()=>{
 let owner=id(1),time=0,finish,calls=0;
 const cache=createPostMediaMetadataCache({owner:()=>owner,now:()=>time,ttl:60,read:async()=>{calls++;if(calls===1)return new Promise(resolve=>finish=resolve);return [];}});
 const first=cache.get([id(2)]);await Promise.resolve();owner=id(3);cache.account();finish([row(2)]);
 await assert.rejects(first,/AUTH_CHANGED/);
 assert.deepEqual((await cache.get([id(2)])).get(id(2)),[]);await cache.get([id(2)]);assert.equal(calls,2);
 time=61;await cache.get([id(2)]);assert.equal(calls,3);
});
test('failed metadata reads are retried and cannot turn into a permanent text-only post',async()=>{
 let calls=0;const cache=createPostMediaMetadataCache({owner:()=>id(1),read:async()=>{if(++calls===1)throw Error('offline');return [row(2)];}});
 await assert.rejects(cache.get([id(2)]),/offline/);assert.equal((await cache.get([id(2)])).get(id(2)).length,1);
});
test('rapid scrolling keeps two metadata reads active and promotes the post the reader actually opens',async()=>{
 const started=[],releases=[];let active=0,peak=0;
 const cache=createPostMediaMetadataCache({owner:()=>id(1),read:async ids=>{
  active++;peak=Math.max(peak,active);started.push(ids[0]);
  return new Promise(resolve=>releases.push(()=>{active--;resolve([]);}));
 }});
 const requests=Array.from({length:20},(_,i)=>cache.get([id(i+1)],{background:true}).catch(()=>null));
 await new Promise(setImmediate);assert.equal(started.length,2);
 const opened=cache.get([id(20)]);releases.shift()();await new Promise(setImmediate);
 assert.equal(started[2],id(20),'the newly opened post precedes stale background windows');
 for(let i=0;i<8;i++){for(const release of releases.splice(0))release();await new Promise(setImmediate);}
 await Promise.all([...requests,opened]);assert.equal(peak,2);assert.ok(started.length<=6);
});
