import test from 'node:test';import assert from 'node:assert/strict';
import {createHomeChromePolicy} from '../src/home-navigation.js';
import {createRankedFeed} from '../src/ranked-feed.js';
import {captionLimitError,changedFieldLimitError,textLength} from '../src/content-limits.js';
import {groupedActorLabel} from '../src/notification-inbox.js';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('Home keeps chrome hidden until two actual posts have been crossed upward',()=>{
 const p=createHomeChromePolicy();assert.equal(p.move(20,12),true);assert.equal(p.move(-20,12),true);assert.equal(p.move(-400,11),true);assert.equal(p.move(-300,10),false);
});
test('Home restores near the first two posts and restarts the threshold after changing direction',()=>{
 const p=createHomeChromePolicy();p.move(20,8);p.move(-20,8);p.move(-20,7);p.move(20,8);assert.equal(p.move(-30,7),true);assert.equal(p.move(-30,1),false);
});
test('Ranked pagination shares one snapshot and refresh rotates exactly one seed',async()=>{
 const calls=[];const client={rpc:async(name,args)=>{calls.push({name,args});return {data:Array.from({length:70},(_,n)=>({post_id:id(n),rank_score:n}))};}};
 const rank=createRankedFeed(client);const [a,b]=await Promise.all([rank.page({ownerId:'one',mode:'for_you',limit:5}),rank.page({ownerId:'one',mode:'for_you',offset:5,limit:50})]);
 assert.equal(calls.length,1);assert.equal(a.data.length,5);assert.equal(b.data.length,50);assert.equal(b.data[0].post_id,id(5));
 rank.reset('for_you');await rank.page({ownerId:'one',mode:'for_you'});assert.equal(calls.length,2);assert.notEqual(calls[0].args.p_seed,calls[1].args.p_seed);assert.equal(calls[0].name,'social_home_feed_ranked_v3');
});
test('An old account response can never enter the new account feed',async()=>{
 let finish;const rank=createRankedFeed({rpc:()=>new Promise(resolve=>finish=resolve)});const pending=rank.page({ownerId:'one',mode:'for_you'});rank.account('two');finish({data:[{post_id:id(1)}]});const result=await pending;assert.equal(result.data,null);assert.equal(result.error.name,'AbortError');assert.equal(rank.order('for_you','two'),null);
});
test('A failed rank request is retried without silently using the old chronological algorithm',async()=>{
 let calls=0;const rank=createRankedFeed({rpc:async()=>++calls===1?{error:new Error('offline')}:{data:[{post_id:id(1)}]}});
 assert.ok((await rank.page({ownerId:'one',mode:'for_you'})).error);assert.equal((await rank.page({ownerId:'one',mode:'for_you'})).data.length,1);assert.equal(calls,2);
});
test('Existing oversized profile text remains valid until that field is changed',()=>{
 const legacy='a'.repeat(60);assert.equal(changedFieldLimitError(legacy,legacy,30),'');assert.ok(changedFieldLimitError(legacy+'b',legacy,30));assert.equal(changedFieldLimitError('New name',legacy,30),'');
});
test('Caption tags and mentions count toward the same text limit',()=>{
 assert.equal(captionLimitError('#a #b #c #d #e'),'');assert.match(captionLimitError('#a #b #c #d #e #f'),/5 hashtags/);assert.match(captionLimitError(Array.from({length:11},(_,i)=>'@person'+i).join(' ')),/10 mentions/);assert.match(captionLimitError('x'.repeat(2001)),/2,000/);assert.equal(textLength('🙂🙂'),2);
});
test('Grouped notifications retain two names and use a true additional actor count',()=>{
 const actors=new Map([['a',{username:'one'}],['b',{username:'two'}]]);
 assert.equal(groupedActorLabel({actor_ids:['a','b'],actor_count:2},actors),'@one and @two');assert.equal(groupedActorLabel({actor_ids:['a','b'],actor_count:12},actors),'@one and 11 others');
});
test('sound control counts only ten seconds of playback and does not restart after looping',async()=>{
 const {createSoundControlClock}=await import('../src/media-sound-control.js');let time=0,scheduled,expired=false;
 const clock=createSoundControlClock({classList:{add(){expired=true;}},setAttribute(){},tabIndex:0},{now:()=>time,setTimer:fn=>{scheduled=fn;return 1;},clearTimer(){}});
 clock.start();time=4000;clock.pause();assert.equal(clock.remaining(),6000);time=30000;assert.equal(clock.remaining(),6000);
 clock.start();time=36000;scheduled();assert.equal(expired,true);clock.start();assert.equal(clock.remaining(),0);
});
