import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source = (await readFile(new URL('../src/overlay-scroll-lock.js',import.meta.url),'utf8'))
  .replace('export function','function').split("if (typeof document !== 'undefined'")[0];
class Node {
  constructor(tag='DIV') {this.tagName=tag;this.nodeType=1;this.isConnected=true;this.open=true;this.hidden=false;this.children=[];this.parentElement=null;this.scrollTop=0;this.scrollLeft=0;this.scrollHeight=100;this.clientHeight=100;this.scrollWidth=100;this.clientWidth=100;this.styles={overflowY:'visible',overflowX:'visible',visibility:'visible',paddingRight:'0px'};this.attrs={};}
  append(n){n.parentElement=this;this.children.push(n);}
  contains(n){return n===this||this.children.some(c=>c.contains(n));}
  matches(selector){if(selector===':popover-open')return this.popoverOpen;return this.tagName==='DIALOG'||this.tagName==='DETAILS'||this.attrs['aria-modal']==='true'||['menu','listbox'].includes(this.attrs.role)||'popover' in this.attrs||this.creationChoices;}
  closest(selector){for(let n=this;n;n=n.parentElement){if(selector.includes('[hidden]')&&(n.hidden||(n.tagName==='DIALOG'&&!n.open)))return n;if(selector.includes('input[')&&n.slider)return n;}return null;}
  hasAttribute(k){return k in this.attrs;}
  getClientRects(){return this.hidden?[]:[{}];}
  querySelectorAll(){return this.children.flatMap(n=>[...(n.matches('candidates')?[n]:[]),...n.querySelectorAll()]);}
}
function setup(){
  const body=new Node('BODY'),root=new Node('HTML'),events={};let changed;const props=new Map([['padding-right','7px']]);const classes=new Set();
  root.clientWidth=400;root.style={getPropertyValue:k=>props.get(k)||'',getPropertyPriority:()=>'',setProperty:(k,v)=>props.set(k,v),removeProperty:k=>props.delete(k)};
  root.classList={add:c=>{classes.add(c);root.clientWidth=415;},remove:c=>{classes.delete(c);root.clientWidth=400;}};
  const doc={body,documentElement:root,querySelectorAll:()=>body.querySelectorAll(),addEventListener:(k,f)=>events[k]=f,removeEventListener:k=>delete events[k]};
  const win={scrollY:672,getComputedStyle:n=>({...n.styles,paddingRight:n===root?(props.get('padding-right')||'0px'):n.styles.paddingRight})};
  const context={document:doc,window:win,MutationObserver:class{constructor(fn){changed=fn;}observe(){}disconnect(){}}};
  runInNewContext(source+';this.install=installOverlayScrollLock;',context);const lock=context.install(doc,win);
  const insert=n=>{body.append(n);changed([{type:'childList',addedNodes:[n],removedNodes:[]}]);};
  const wheel=(target,dy=50)=>{const e={target,deltaY:dy,deltaX:0,preventDefault(){this.prevented=true;}};events.wheel(e);return !!e.prevented;};
  return {body,root,win,props,classes,events,insert,wheel,lock};
}
test('opening and closing a sheet freezes the page without resetting its position or existing inline spacing',()=>{
 const h=setup(),page=new Node();h.body.append(page);assert.equal(h.wheel(page),false);
 const modal=new Node('DIALOG');h.insert(modal);assert.ok(h.classes.has('sauti-overlay-scroll-locked'));assert.equal(h.wheel(page),true);assert.equal(h.win.scrollY,672);assert.equal(h.props.get('padding-right'),'22px');
 modal.open=false;h.lock.sync();assert.equal(h.classes.size,0);assert.equal(h.props.get('padding-right'),'7px');assert.equal(h.wheel(page),false);assert.equal(h.win.scrollY,672);
});
test('scrolling remains available inside the active sheet and stops at its boundaries',()=>{
 const h=setup(),modal=new Node('DIALOG'),list=new Node();list.styles.overflowY='auto';list.scrollHeight=500;modal.append(list);h.insert(modal);
 assert.equal(h.wheel(list,50),false);assert.equal(h.wheel(list,-50),true);list.scrollTop=400;assert.equal(h.wheel(list,50),true);assert.equal(h.wheel(list,-50),false);
});
test('floating Create choices, listboxes and conversation menus release the lock when hidden or closed',()=>{
 const h=setup(),choices=new Node();choices.creationChoices=true;choices.hidden=true;h.insert(choices);assert.equal(h.classes.size,0);
 choices.hidden=false;h.lock.sync();assert.equal(h.classes.size,1);choices.hidden=true;h.lock.sync();assert.equal(h.classes.size,0);
 const details=new Node('DETAILS');details.open=false;h.insert(details);assert.equal(h.classes.size,0);details.open=true;h.lock.sync();assert.equal(h.classes.size,1);details.open=false;h.lock.sync();assert.equal(h.classes.size,0);
 const listbox=new Node();listbox.attrs.role='listbox';h.insert(listbox);assert.equal(h.classes.size,1);listbox.isConnected=false;h.lock.sync();assert.equal(h.classes.size,0);
});
test('closing a nested overlay keeps its parent locked, including dynamically removed dialogs and Shorts',()=>{
 const h=setup(),shorts=new Node();shorts.attrs['aria-modal']='true';shorts.styles.overflowY='auto';shorts.scrollHeight=500;h.insert(shorts);
 const sheet=new Node('DIALOG');h.insert(sheet);assert.equal(h.wheel(shorts),true);
 sheet.isConnected=false;h.lock.sync();assert.equal(h.wheel(shorts),false);assert.equal(h.classes.size,1);
 shorts.hidden=true;h.lock.sync();assert.equal(h.classes.size,0);
});
test('touch boundaries do not leak to the page; pinch zoom and media slider gestures are retained',()=>{
 const h=setup(),modal=new Node('DIALOG'),slider=new Node('INPUT');slider.slider=true;modal.append(slider);h.insert(modal);
 const touch=(target,points)=>({target,touches:points.map(([x,y])=>({clientX:x,clientY:y})),preventDefault(){this.prevented=true;}});
 h.events.touchstart(touch(modal,[[10,100]]));let e=touch(modal,[[10,50]]);h.events.touchmove(e);assert.equal(e.prevented,true);
 h.events.touchstart(touch(slider,[[10,100]]));e=touch(slider,[[20,50]]);h.events.touchmove(e);assert.equal(e.prevented,undefined);
 e=touch(modal,[[10,50],[20,50]]);h.events.touchmove(e);assert.equal(e.prevented,undefined);
 h.lock.destroy();assert.equal(h.classes.size,0);assert.equal(Object.keys(h.events).length,0);
});
