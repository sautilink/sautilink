import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=(await readFile(new URL('../src/story-viewer.js',import.meta.url),'utf8'))
 .replace(/^import .*;\r?\n/gm,'').replace('export function','function');
class Node{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attrs={};this.events={};this.classList={toggle(){},add(){},remove(){}};this.style={setProperty(){}};}
 setAttribute(k,v){this.attrs[k]=v;}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 addEventListener(k,fn){this.events[k]=fn;}
 showModal(){this.open=true;}
 close(){this.open=false;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
}
function viewer(ownStory){
 const body=new Node('body'),notices=[],requests=[],images=[];
 const doc={body,createElement:tag=>new Node(tag),addEventListener(){},removeEventListener(){}};
 const context={document:doc,window:{addEventListener(){},removeEventListener(){}},activeStory:()=>true,memberIcon:()=>new Node('svg'),openAppOnlyFeature:(name,options)=>notices.push({name,options}),cancelAnimationFrame(){},clearTimeout(){}};
 runInNewContext(source+';this.open=openStoryViewer;',context);
 const api={image:story=>{images.push(story.id);return new Promise(()=>{});},request:(...args)=>{requests.push(args);throw Error('No analytics or mutation request expected');}};
 const control=context.open({api,groups:[{author:{id:ownStory?'owner':'other',username:ownStory?'ester':'drcharlestz'},stories:[{id:'story',owner_id:ownStory?'owner':'other',media_kind:'image',caption:'A story',created_at:new Date().toISOString(),expires_at:new Date(Date.now()+60000).toISOString()}]}],startId:'story',owner:()=> 'owner',avatar(){},badge(){},profile(){},isFollowing:async()=>true,follow:async()=>{},reply:async()=>{throw Error('Web must not send a DM');}});
 const nodes=n=>[n,...n.children.flatMap(nodes)];
 return {body,control,notices,requests,images,buttons:()=>nodes(body).filter(n=>n.tagName==='BUTTON')};
}
test('own app-created Story opens as a viewer without metrics, replies, editing or deletion controls',()=>{
 const h=viewer(true),labels=h.buttons().map(n=>n.attrs['aria-label']);
 assert.equal(h.images.length,1);assert.ok(labels.includes('Close story'));assert.ok(labels.includes('Share story'));
 for(const label of ['Story viewers','Story options','Edit caption','Delete story','Message creator','Send reply','Like story'])assert.ok(!labels.includes(label),label);
 assert.equal(h.requests.length,0);assert.equal(h.notices.length,0);h.control.close();assert.equal(h.body.children.length,0);
});
test('other creators Stories remain viewable and Message opens the app notice without sending a reply',()=>{
 const h=viewer(false),reply=h.buttons().find(n=>n.attrs['aria-label']==='Message creator');
 assert.equal(h.images.length,1);assert.ok(h.buttons().some(n=>n.attrs['aria-label']==='Like story'));assert.ok(reply);
 reply.onclick();assert.equal(h.notices[0].name,'Messages');assert.equal(typeof h.notices[0].options.onClose,'function');assert.equal(h.requests.length,0);h.control.close();
});
