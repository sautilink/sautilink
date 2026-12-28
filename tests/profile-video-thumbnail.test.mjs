import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
const source=await readFile(new URL('../src/profile-activity.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('function createProfileActivityMedia('),source.indexOf('function createProfileActivityCard('));
function harness(){const queued=[],calls=[],gallery={parentNode:{},classList:{add(){}},style:{setProperty(){}},setAttribute(){},dataset:{}};const context={document:{createElement:()=>gallery},homeVideoAspect:(w,h)=>w/h,profileActivityFeedRequest:1,queueMicrotask:fn=>queued.push(fn),window:{SautiLinkPostMedia:{hydrate:(...args)=>calls.push(args)}}};return {context,queued,calls,gallery,create:runInNewContext(helper+'\ncreateProfileActivityMedia',context)};}
test('profile video posters use the same authorized media and retained player as Home',()=>{const h=harness(),rows=[{id:'video-id',kind:'video',width:1080,height:1920}];assert.equal(h.create(rows,1,'post-id'),h.gallery);h.queued[0]();assert.equal(h.calls[0][0],'post-id');assert.equal(h.calls[0][1],h.gallery);assert.equal(h.calls[0][2][0].id,'video-id');assert.equal(h.calls[0][2][0].media_kind,'video');});
test('a superseded profile read never hydrates its old video or poster',()=>{const h=harness();h.create([{id:'old-video'}],1,'post-id');h.context.profileActivityFeedRequest=2;h.queued[0]();assert.equal(h.calls.length,0);});
test('production HTML requests the current profile video bundle version', async () => {
  const [builder, html] = await Promise.all([
    readFile(new URL('../scripts/build-production-release.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../app/index.html', import.meta.url), 'utf8'),
  ]);
  assert.match(builder, /profile=20261007-video-poster1/);
  assert.match(html, /profile=20261007-video-poster1/);
});
