import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudioClipCache, soundtrackClock } from '../src/audio-clip-cache.js';
import { homeVideoAspect, trendingFeedEvents } from '../src/home57-chrome.js';
import { transferVideoPosition } from '../src/shorts57-controls.js';
import { stickerPreviewText } from '../src/sticker-preview.js';
import { findCaptionEntities, findProfileBioEntities } from '../src/caption-entities.js';
import { notificationPostDestination } from '../src/notification-destinations.js';

test('tall Home videos fill 2:3 while wider videos keep their actual proportions', () => {
  assert.equal(homeVideoAspect(1080,1920),2/3);
  assert.equal(homeVideoAspect(1080,1350),4/5);
  assert.equal(homeVideoAspect(1920,1080),16/9);
  assert.equal(homeVideoAspect(0,0),2/3);
});
test('Trending uses the authorized all-time chart and preserves ranks and event identities', async () => {
  let request;
  const data = await trendingFeedEvents({rpc:async(name,args)=>{
    request={name,args}; return {data:[{id:'p1',author_id:'u1',created_at:'2025-01-01',chart_rank:1}]};
  }},6,0);
  assert.deepEqual(request,{name:'social_trending_chart_v2',args:{p_limit:6,p_offset:0}});
  assert.equal(data.data[0].post_id,'p1'); assert.equal(data.data[0].chart_rank,1);
  assert.equal(data.data[0].event_key,'trending:p1');
});
test('audio cache coalesces concurrent loads, retains loops, and revokes only unleased clips', async () => {
  let loads=0,time=0;const revoked=[];
  const cache=createAudioClipCache({now:()=>time,ttlMs:45,maxBytes:16,
    fetcher:async()=>{loads++;return new Response(new Uint8Array(8),{headers:{'Content-Type':'audio/wav'}});},
    createUrl:()=>`blob:${loads}`,revokeUrl:url=>revoked.push(url)});
  const path='/api/music/tracks/test-track/preview?startMs=5000&durationMs=10000';
  const [a,b]=await Promise.all([cache.acquire(path),cache.acquire(path)]);
  assert.equal(loads,1);assert.equal(a.url,b.url);a.release();
  time=46;cache.clear();assert.deepEqual(revoked,[]);b.release();assert.deepEqual(revoked,['blob:1']);
  const c=await cache.acquire(path);c.release();const d=await cache.acquire(path);d.release();assert.equal(loads,2);
  await assert.rejects(cache.acquire('/api/private/export?x=1'));
});
test('audio cache declines oversized buffers and does not retain failed requests', async () => {
  let calls=0;
  const cache=createAudioClipCache({maxBytes:4,fetcher:async()=>{
    calls++;return calls===1 ? new Response('',{status:503}) : new Response(new Uint8Array(5));
  }});
  const path='/api/music/tracks/test/preview?startMs=0&durationMs=1000';
  await assert.rejects(cache.acquire(path));const clip=await cache.acquire(path);
  assert.equal(clip.url,path);assert.equal(cache.sizeBytes,0);clip.release();
});
test('music corrects ordinary drift without repeated seeking, but follows scrubs and loops', () => {
  assert.equal(soundtrackClock(5,4.8,10).seek,false);
  assert.ok(soundtrackClock(5,4.8,10).playbackRate>1);
  assert.equal(soundtrackClock(6,2,10).seek,true);
  assert.equal(soundtrackClock(.1,9.9,10).seek,true);
  assert.equal(soundtrackClock(5,5,10,1,true).seek,true);
});
test('video handoff waits for metadata and preserves position, volume and mute', () => {
  let ready;const target={readyState:0,duration:10,addEventListener(name,callback){assert.equal(name,'loadedmetadata');ready=callback;}};
  transferVideoPosition({currentTime:7.5,muted:true,volume:.4,playbackRate:1.25},target);
  assert.equal(target.currentTime,undefined);ready();assert.equal(target.currentTime,7.5);
  assert.equal(target.muted,true);assert.equal(target.volume,.4);assert.equal(target.playbackRate,1.25);
});
test('sticker previews hide tokens and retain recognizable Noto emoji',()=>{
  assert.equal(stickerPreviewText('[[sl-sticker:noto-1f60d]]'),'😍 Sticker');
  assert.equal(stickerPreviewText('Hello [[sl-sticker:sl-happy]]'),'Hello Sticker');
  assert.equal(stickerPreviewText('[[sl-sticker:noto-0061]]'),'Sticker');
  assert.equal(stickerPreviewText('[[sl-sticker:noto-1f'),'Sticker');
});
test('email links work in captions, comments and bios without splitting URL or mention entities',()=>{
  const result=findCaptionEntities('Email team+help@sautilink.com, @drcharlestz #SautiLink https://example.com/a@b.com');
  assert.deepEqual(result.map(x=>x.type),['email','mention','hashtag','url']);
  assert.equal(result[0].href,'mailto:team%2Bhelp%40sautilink.com');
  assert.equal(findProfileBioEntities('team@sautilink.com')[0].type,'email');
  assert.equal(notificationPostDestination({notification_type:'following_post'},{id:'one'}),'/post/one?view=post');
});
