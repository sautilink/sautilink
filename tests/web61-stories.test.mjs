import test from 'node:test';import assert from 'node:assert/strict';
import {createStoriesClient,storyReplyBody,parseStoryReply,safeStoryPlayback,activeStory} from '../src/stories-client.js';
import {storyUploadDestination} from '../src/story-creator.js';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const now=Date.parse('2026-12-28T10:00:00Z'),story=()=>({id,owner_id:owner,media_kind:'image',expires_at:new Date(now+300000).toISOString()});
const session=get=>({auth:{getSession:async()=>({data:{session:{user:{id:get()},access_token:'test-token'}}})}});
test('story replies use the native readable envelope and reject invalid IDs or oversized messages',()=>{
 const body=storyReplyBody(id,' Hello ');assert.equal(body,`Replied to your story\nhttps://sautilink.com/stories/${id}\n\nHello`);assert.deepEqual(parseStoryReply(body),{id,message:'Hello'});
 assert.equal(parseStoryReply('Replied to your story\nhttps://other.example/stories/'+id+'\n\nHello'),null);
 assert.throws(()=>storyReplyBody('../post','hello'));assert.throws(()=>storyReplyBody(id,'a'.repeat(501)));assert.equal(activeStory({...story(),expires_at:new Date(now-1).toISOString()},now),false);
});
test('story video capabilities and one-time uploads stay within their exact approved destinations',()=>{
 const value={type:'hls',url:`https://sautilink.com/api/stories/${id}/hls/master?c=cap.${'a'.repeat(43)}`,expires_at:new Date(now+300000).toISOString()};
 assert.ok(safeStoryPlayback(value,id,'https://sautilink.com',now));assert.equal(safeStoryPlayback({...value,url:value.url.replace(id,other)},id,'https://sautilink.com',now),null);
 assert.equal(safeStoryPlayback({...value,url:value.url+'&extra=1'},id,'https://sautilink.com',now),null);
 assert.equal(storyUploadDestination('https://upload.cloudflarestream.com/'+'a'.repeat(32),id,'video','https://sautilink.com'),'https://upload.cloudflarestream.com/'+'a'.repeat(32));
 assert.equal(storyUploadDestination('https://upload.cloudflarestream.com.attacker.example/'+'a'.repeat(32),id,'video','https://sautilink.com'),null);
 assert.equal(storyUploadDestination('https://sautilink.com/api/stories/uploads/'+id,id,'image','https://sautilink.com'),'https://sautilink.com/api/stories/uploads/'+id);
});
test('an old account feed response cannot become another account story strip',async()=>{
 let account=owner,finish;const api=createStoriesClient({client:session(()=>account),owner:()=>account,now:()=>now,fetcher:()=>new Promise(resolve=>finish=resolve)});
 const request=api.feed();await new Promise(setImmediate);account=other;finish(new Response(JSON.stringify({ok:true,data:{groups:[{author:{id:owner},stories:[story()]}]}})));
 await assert.rejects(request,/Account changed/);api.clear();
});
test('warming and opening the same image share one private request and retain it for back navigation',async()=>{
 let calls=0;const api=createStoriesClient({client:session(()=>owner),owner:()=>owner,now:()=>now,fetcher:async(path,options)=>{calls++;assert.equal(path,`/api/stories/${id}/media`);assert.equal(options.headers.Authorization,'Bearer test-token');return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/jpeg'}});}});
 try{const [first,second]=await Promise.all([api.image(story()),api.image(story())]);assert.equal(first,second);assert.equal(await api.image(story()),first);assert.equal(calls,1);}finally{api.clear();}
});
test('expiry and foreign API paths fail before retrieving private image bytes',async()=>{
 let calls=0;const api=createStoriesClient({client:session(()=>owner),owner:()=>owner,now:()=>now,fetcher:async()=>{calls++;return new Response();}});
 await assert.rejects(api.image({...story(),expires_at:new Date(now-1).toISOString()}));await assert.rejects(api.request('https://other.example/api/stories'));assert.equal(calls,0);api.clear();
});
