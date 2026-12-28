import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {reconcilePostCards,postCardContentKey} from '../src/post-card-reconcile.js';

class Node {
 constructor(id=''){this.dataset={postId:id};this.children=[];this.parentNode=null;this.media={position:14,buffer:'retained'};}
 get firstElementChild(){return this.children[0]||null;} get firstChild(){return this.firstElementChild;}
 get nextElementSibling(){const a=this.parentNode?.children||[];return a[a.indexOf(this)+1]||null;}get nextSibling(){return this.nextElementSibling;}
 get childElementCount(){return this.children.length;}
 append(node){this.insertBefore(node,null);}
 insertBefore(node,anchor){node.remove();this.children.splice(anchor?this.children.indexOf(anchor):this.children.length,0,node);node.parentNode=this;}
 moveBefore(node,anchor){this.insertBefore(node,anchor);}
 remove(){if(this.parentNode){this.parentNode.children.splice(this.parentNode.children.indexOf(this),1);this.parentNode=null;}}
 replaceWith(node){this.parentNode.insertBefore(node,this);this.remove();}
 querySelector(){return null;}
}
const item=(id,extra={})=>({post:{id,body:'Caption',like_count:1,...extra},liked:false});
const create=data=>{const n=new Node(data.post.id);n.dataset.contentSignature=postCardContentKey(data);return n;};
test('Saved and Discover preserve buffered media while refreshing counts and order',()=>{
 const root=new Node(),a=item('a'),b=item('b');reconcilePostCards(root,[a,b],{create});const [first,second]=root.children;
 reconcilePostCards(root,[{...b,liked:true},item('a',{like_count:20})],{create,update:(card,data)=>card.likes=data.post.like_count});
 assert.deepEqual(root.children,[second,first]);assert.equal(first.media.position,14);assert.equal(first.likes,20);
});
test('a successful access refresh removes revoked/absent cards and replaces changed text',()=>{
 const root=new Node();reconcilePostCards(root,[item('a'),item('b')],{create});const old=root.children[0];
 reconcilePostCards(root,[item('a',{body:'Edited caption'})],{create});assert.equal(root.children.length,1);assert.notEqual(root.children[0],old);assert.equal(old.parentNode,null);
});
async function home(){const raw=await readFile(new URL('../src/app.js',import.meta.url),'utf8');const start=raw.indexOf('function renderStreamRows('),end=raw.indexOf('\nasync function loadQuotedPostMap',start);const root=new Node(),empty={},more={};let updates=0;
 const c=vm.createContext({Map,Set,Event,postCardContentKey,createSautiCard:create,updateRetainedPostCard:()=>updates++,rankedFeed:{order:()=>['a','b']},HOME_FEED_COPY:{'for-you':{rpcMode:'for_you'}},activeHomeFeed:'for-you',currentMemberId:'owner',streamHasMore:true,memberSurfaceRetention:{completed(){}},window:{dispatchEvent(){}},byId:id=>id==='stream-feed'?root:id==='stream-empty'?empty:more});
 vm.runInContext(raw.slice(start,end)+'\nthis.render=renderStreamRows;',c);return {root,render:c.render,updates:()=>updates};}
test('New Posts and ranked pointers for the same post never duplicate or reset its media',async()=>{
 const h=await home(),row=item('a');h.render([{...row,event_key:'new-post:a'}]);const first=h.root.children[0];first.dataset.newPost='true';
 h.render([{...row,event_key:'ranked:a',post:{...row.post,like_count:2}}]);assert.equal(h.root.children.length,1);assert.equal(h.root.children[0],first);assert.equal(first.media.position,14);assert.equal(h.updates(),1);
});
test('pagination keeps genuine newly inserted posts outside the previous rank snapshot',async()=>{
 const h=await home(),fresh=create(item('new'));fresh.dataset.newPost='true';h.root.append(fresh);h.render([item('a'),item('b')]);assert.deepEqual(h.root.children.map(n=>n.dataset.postId),['new','a','b']);
});
