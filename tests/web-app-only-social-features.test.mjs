import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {appOnlyFeatureForPath} from '../src/app-only-features.js';

const source=(await readFile(new URL('../src/app-only-features.js',import.meta.url),'utf8'))
 .replaceAll('export ','').split("if(typeof document!=='undefined'")[0];
class Node {
 constructor(tag='div'){this.tagName=tag;this.attrs={};this.dataset={};this.children=[];this.isConnected=true;this.events={};}
 setAttribute(k,v){this.attrs[k]=v;}
 hasAttribute(k){return k in this.attrs;}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
 closest(){return this;}
 matches(selector){return selector==='a[href]'&&this.tagName==='a'&&!!this.href;}
 addEventListener(k,fn){this.events[k]=fn;}
 showModal(){this.open=true;}
 close(){this.open=false;this.events.close?.();}
 remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
 focus(options){this.focused=options;}
}
function setup(){
 const body=new Node('body'),events={},winEvents={},focus=new Node('button');
 const doc={body,activeElement:focus,createElement:t=>new Node(t),querySelector:()=>body.children.find(n=>n.className==='sauti-glass app-only-notice'),addEventListener:(k,fn)=>events[k]=fn};
 const win={location:{origin:'https://sautilink.com',pathname:'/u/ester',search:'',hash:''},addEventListener:(k,fn)=>winEvents[k]=fn};
 const context={document:doc,window:win,URL,Set};runInNewContext(source+';this.api={installAppOnlyFeatureGate,openAppOnlyFeature,rememberAppOnlyReturnPath,appOnlyReturnPath};',context);context.api.installAppOnlyFeatureGate(doc,win);
 const click=target=>{const event={target,button:0,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};events.click(event);return event;};
 return {body,win,winEvents,focus,click,api:context.api};
}
test('direct feature links and legacy Room aliases are gated without treating post comments or external sites as Messages',()=>{
 for(const [path,label] of [['/messages','Messages'],['/app/messages/thread?message=9','Messages'],['/rooms/dev','Rooms'],['/sautify/dev','Rooms'],['/app/circles/dev','Rooms'],['/stories/create','Create Story'],['/app/stories/new','Create Story']])assert.equal(appOnlyFeatureForPath(path),label);
 for(const path of ['/home','/post/123?view=comments','/conversation/123','/u/ester','/api/stories','/stories/123','/app/stories/123','https://other.example/messages'])assert.equal(appOnlyFeatureForPath(path),'');
});
test('clicking Messages and Rooms entry points leaves the origin unchanged and Back restores focus',()=>{
 for(const kind of ['messages','circles','link','notification','profile']){
  const h=setup(),target=new Node(kind==='link'?'a':'button');
  if(kind==='messages'||kind==='circles')target.dataset.memberView=kind;
  if(kind==='link')target.href='https://sautilink.com/rooms/dev';
  if(kind==='notification')target.dataset.notificationRoute='/messages/thread';
  if(kind==='profile')target.id='profile-message-button';
  const event=h.click(target);assert.equal(event.prevented,true);assert.equal(event.stopped,true);assert.equal(h.win.location.pathname,'/u/ester');
  const dialog=h.body.children[0],actions=dialog.children[2];assert.equal(actions.children[0].textContent,'Back');assert.equal(actions.children[1].textContent,'Download App');assert.equal(actions.children[1].href,'https://app.sautilink.com/');
  actions.children[0].onclick();assert.equal(h.body.children.length,0);assert.equal(h.focus.focused.preventScroll,true);
 }
});
test('repeated entry attempts share a single short notice and profile/foreign links retain their normal behaviour',()=>{
 const h=setup();h.api.openAppOnlyFeature('Create Story');h.api.openAppOnlyFeature('Messages');assert.equal(h.body.children.length,1);
 for(const href of ['https://other.example/messages','https://sautilink.com/u/ester']){const link=new Node('a');link.href=href;assert.equal(h.click(link).prevented,undefined);}
});
test('return destination keeps profiles and post locations, rejects unsafe or restricted destinations, and follows route changes',()=>{
 const h=setup();assert.equal(h.api.appOnlyReturnPath(),'/u/ester');
 h.api.rememberAppOnlyReturnPath('/post/123?view=post');assert.equal(h.api.appOnlyReturnPath(),'/post/123?view=post');
 for(const path of ['//other.example','https://other.example','/messages/thread','/app/rooms/dev','/stories/create','/u/ester\\other'])h.api.rememberAppOnlyReturnPath(path);
 assert.equal(h.api.appOnlyReturnPath(),'/post/123?view=post');h.win.location.pathname='/settings';h.winEvents['sautilink:routechange']();assert.equal(h.api.appOnlyReturnPath(),'/settings');
});
test('story viewing links retain their normal viewer routing while creation is app-only',async()=>{
 const h=setup();for(const href of ['https://sautilink.com/stories/33333333-3333-4333-8333-333333333333','https://sautilink.com/app/stories/33333333-3333-4333-8333-333333333333']){const link=new Node('a');link.href=href;assert.equal(h.click(link).prevented,undefined);}
 const text=await readFile(new URL('../src/member-stories.js',import.meta.url),'utf8');const start=text.indexOf(' function create(){'),end=text.indexOf('\n function avatarNode',start);assert.ok(start>=0&&end>start);
 const notices=[];const context={owner:()=> 'owner',openAppOnlyFeature:name=>notices.push(name)};
 runInNewContext(text.slice(start,end)+';create();',context);assert.deepEqual(notices,['Create Story']);
});
