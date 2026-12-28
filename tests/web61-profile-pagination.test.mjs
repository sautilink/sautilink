import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
async function harness(read){
 const s=await readFile(new URL('../src/profile-activity.js',import.meta.url),'utf8'),start=s.indexOf('async function loadMoreProfileActivity()'),end=s.indexOf('\nasync function loadProfileActivityTab',start);
 const nodes={feed:{clears:0,replaceChildren(){this.clears++;}},pinnedList:{clears:0,replaceChildren(){this.clears++;}}},button={},renders=[],calls=[];let key='owner:profile:posts';
 const page={key,rows:Array.from({length:50},(_,i)=>({id:String(i)})),offset:50,more:true,loading:false};
 const c=vm.createContext({profileActivityPage:page,profileActivityFeedKey:()=>key,profileActivityFeedRequest:1,profileActivityTab:'posts',profileActivityUsername:'person',profileActivityPageObserver:{disconnect(){}},profileActivityPinnedIds:new Set(),document:{getElementById:()=>button},watchProfileActivityPage(){},profileActivityRpc:async(name,args)=>{calls.push({name,args});return read();},profileActivityNodes:()=>nodes,setProfileActivityStatus(){},renderProfileActivityFeed:(rows,options)=>renders.push({ids:rows.map(row=>row.id),options})});
 vm.runInContext(s.slice(start,end)+'\nthis.more=loadMoreProfileActivity;',c);return {page,button,nodes,renders,calls,more:c.more,changeOwner(){key='new-owner:profile:posts';c.profileActivityFeedRequest++;}};
}
test('Profile continues in fifty-item windows without replacing previously viewed media',async()=>{
 const h=await harness(async()=>({allowed:true,items:[{id:'49'},{id:'50'}]}));await h.more();assert.equal(h.calls.length,1);assert.equal(h.calls[0].args.p_offset,50);assert.equal(h.calls[0].args.p_limit,50);assert.equal(h.page.rows.length,51);assert.equal(h.page.more,false);assert.equal(h.nodes.feed.clears,0);assert.equal(h.renders.length,1);
});
test('rapid intersections share one page read and an old account response never commits',async()=>{
 let finish;const h=await harness(()=>new Promise(r=>finish=r));const a=h.more();await h.more();assert.equal(h.calls.length,1);h.changeOwner();finish({allowed:true,items:[{id:'51'}]});await a;assert.equal(h.renders.length,0);assert.equal(h.page.rows.length,50);
});
test('a pagination outage retains content and disables automatic retry until user retries',async()=>{
 let calls=0;const h=await harness(async()=>{if(++calls===1)throw Error('offline');return {allowed:true,items:[{id:'51'}]};});await h.more();assert.equal(h.page.failed,true);assert.equal(h.page.offset,50);assert.equal(h.nodes.feed.clears,0);await h.more();assert.equal(h.page.failed,false);assert.equal(h.page.offset,51);
});
test('a denied later page clears private content rather than retaining an old access decision',async()=>{
 const h=await harness(async()=>({allowed:false}));await h.more();assert.equal(h.nodes.feed.clears,1);assert.equal(h.nodes.pinnedList.clears,1);assert.equal(h.page.more,false);assert.equal(h.renders.length,0);
});
