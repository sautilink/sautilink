import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
async function harness(read){
 const s=await readFile(new URL('../src/app.js',import.meta.url),'utf8'),start=s.indexOf('let sharedPostRequest=0;'),end=s.indexOf("\nwindow.addEventListener('sautilink:member-account'",start);
 const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{dataset:{},children:[],hidden:true,get childElementCount(){return this.children.length;},replaceChildren(...rows){this.children=rows;}});return nodes.get(id);};
 const homePlayer={currentTime:17.2,buffered:'original buffer'};node('stream-feed').children=[homePlayer];
 const c=vm.createContext({currentMemberId:'owner',THREAD_POST_SELECT:'id,author_id',byId:node,setMemberNavigation(name){node('post-surface').hidden=name!=='post';},supabase:{from(){return {select(){return this;},eq(){return this;},maybeSingle:read};}},hydrateDirectPosts:async posts=>posts.map(post=>({post})),createSautiCard(){},updateRetainedPostCard(){},reconcilePostCards(feed,rows){if(feed.children[0]?.id!==rows[0].post.id)feed.children=[{id:rows[0].post.id,video:{currentTime:4}}];}});
 vm.runInContext(s.slice(start,end)+'\nthis.load=loadSharedSautiTarget;',c);return {c,node,homePlayer,load:c.load};
}
test('Post and its revalidation keep Home untouched and retain the same Post player',async()=>{
 const h=await harness(async()=>({data:{id:'post'}}));await h.load('post');const player=h.node('shared-post-feed').children[0].video;await h.load('post');assert.equal(h.node('stream-feed').children[0],h.homePlayer);assert.equal(h.homePlayer.currentTime,17.2);assert.equal(h.node('shared-post-feed').children[0].video,player);assert.equal(h.node('shared-post-loading').hidden,true);
});
test('a Post refresh outage keeps previously admitted media; an access denial clears it',async()=>{
 let response={data:{id:'post'}};const h=await harness(async()=>response);await h.load('post');response={error:{message:'offline'}};await h.load('post');assert.equal(h.node('shared-post-feed').childElementCount,1);response={error:{code:'42501'}};await h.load('post');assert.equal(h.node('shared-post-feed').childElementCount,0);assert.equal(h.node('stream-feed').children[0],h.homePlayer);
});
test('a late shared Post read cannot display private content after the owner changes',async()=>{
 let finish;const h=await harness(()=>new Promise(r=>finish=r));const request=h.load('post');h.c.currentMemberId='new-owner';finish({data:{id:'post'}});await request;assert.equal(h.node('shared-post-feed').childElementCount,0);
});
