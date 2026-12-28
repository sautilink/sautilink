import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const source=(await readFile(new URL('../src/composer-policy-menu.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace('export function','function');
function harness(){
 const events=new Map(),document={activeElement:null,addEventListener:(name,fn)=>events.set(name,fn)};
 class Element{
  constructor(){this.children=[];this.dataset={};this.attributes=new Map();this.listeners=new Map();this.style={};this.disabled=false;this.hidden=false;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=[...nodes];}
  setAttribute(k,v){this.attributes.set(k,String(v));}
  getAttribute(k){return this.attributes.get(k)||null;}
  addEventListener(k,fn){this.listeners.set(k,fn);}
  dispatchEvent(e){this.listeners.get(e.type)?.(e);}
  focus(){document.activeElement=this;}
  contains(node){return this===node||this.children.includes(node);}
  closest(){return null;}
  getBoundingClientRect(){return {left:20,bottom:90,width:175};}
  querySelector(){return this.children.find(n=>n.getAttribute?.('aria-selected')==='true');}
  querySelectorAll(){return this.children.filter(n=>!n.disabled);}
  get textContent(){return this.copy??this.children.map(n=>n.textContent||'').join('');}
  set textContent(value){this.copy=String(value);}
 }
 document.createElement=()=>new Element();document.createTextNode=text=>({textContent:text});
 const select=new Element();select.id='sauti-audience';select.options=[{value:'public',textContent:'Public'},{value:'followers',textContent:'Followers'},{value:'blocked',textContent:'Disabled',disabled:true},{value:'room',textContent:'Members',parentElement:{tagName:'OPTGROUP',label:'Room',disabled:true}},{value:'hidden',textContent:'Hidden',hidden:true}];
 for(const option of select.options)if(!option.parentElement)option.parentElement=select;select.tagName='SELECT';
 let value='public';Object.defineProperty(select,'value',{configurable:true,get:()=>value,set:v=>{value=v;select.options.forEach(o=>o.selected=o.value===v);}});
 Object.defineProperty(select,'selectedIndex',{configurable:true,get:()=>select.options.findIndex(o=>o.selected),set:i=>{select.value=select.options[i]?.value||'';}});
 Object.defineProperty(select,'selectedOptions',{get:()=>select.options.filter(o=>o.selected)});select.value='public';select.matches=()=>select.disabled;
 let button,menu;select.after=(b,m)=>{button=b;menu=m;};
 const observers=[];const context={document,innerWidth:390,innerHeight:844,memberIcon:()=>new Element(),Event,addEventListener(){},queueMicrotask:fn=>fn(),MutationObserver:class{constructor(fn){observers.push(fn);}observe(){}}};
 runInNewContext(source+'\ninstallComposerPolicyMenu',context)(select);
 const click=()=>button.onclick({preventDefault(){}});return {select,button,menu,document,click,events,observers};
}
test('compose glass menu preserves visible options, selected check and disabled Room groups',()=>{
 const h=harness();assert.equal(h.select.hidden,true);assert.equal(h.button.textContent,'Public');h.click();
 assert.equal(h.menu.children.length,4);assert.equal(h.menu.children[0].getAttribute('aria-selected'),'true');
 assert.equal(h.menu.children[3].textContent,'Room: Members');assert.equal(h.menu.children[3].disabled,true);
 h.menu.children[3].onclick({preventDefault(){}});assert.equal(h.select.value,'public');
 h.menu.children[1].onclick({preventDefault(){}});assert.equal(h.select.value,'followers');assert.equal(h.button.textContent,'Followers');assert.equal(h.menu.hidden,true);
});
test('silent restored drafts update the glass control and disabling it dismisses an open menu',()=>{
 const h=harness();h.select.value='followers';assert.equal(h.button.textContent,'Followers');h.select.selectedIndex=0;assert.equal(h.button.textContent,'Public');
 h.click();h.select.disabled=true;h.observers[0]();assert.equal(h.button.disabled,true);assert.equal(h.menu.hidden,true);
});
test('compose options support keyboard navigation and dismiss without a backdrop or page mutation',()=>{
 const h=harness();h.button.onkeydown({key:'ArrowDown',preventDefault(){}});assert.equal(h.menu.hidden,false);
 h.menu.onkeydown({key:'End',preventDefault(){}});assert.equal(h.document.activeElement,h.menu.children[1]);
 h.menu.onkeydown({key:'Escape',preventDefault(){}});assert.equal(h.menu.hidden,true);assert.equal(h.document.activeElement,h.button);
 h.click();h.events.get('pointerdown')({target:{}});assert.equal(h.menu.hidden,true);
 assert.doesNotMatch(source,/showModal|backdrop|document\.body|filter\s*=/);
});
test('the integrated media controller keeps one Image or Video action and admits both media kinds',async()=>{
 const formats=await readFile(new URL('../src/composer-formats.js',import.meta.url),'utf8');
 const start=formats.indexOf('function installComposerTools('),end=formats.indexOf('function pollHeaders(',start);
 const clicks=[];let mode='';const photo={replaceChildren(...nodes){this.nodes=nodes;},addEventListener(type,fn){if(type==='click')clicks.push(fn);}},file={addEventListener(){}},textarea={},video={hidden:false};
 runInNewContext(formats.slice(start,end)+'\ninstallComposerTools();',{
  document:{getElementById:id=>({'sauti-media-add':photo,'sauti-media-file':file,'sauti-body':textarea})[id],querySelector:()=>null,createTextNode:text=>({textContent:text})},
  memberIcon:()=>({}),loadStylesheet(){},updateMediaCopy(){},setPickerMode:value=>mode=value,validateSelectedShortVideo(){},buildVideoTool:()=>video,installPostTextTools(){},installUploadZone(){},buildPollEditor(){},installNativeComposerPresentation(){},
 });
 assert.equal(photo.nodes[1].textContent,'Image or Video');assert.equal(video.hidden,true);clicks[0]();assert.equal(mode,'all');
});
