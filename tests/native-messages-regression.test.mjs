import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {createProfileEditorNavigation} from '../src/profile-editor-navigation.js';

const source=(await readFile(new URL('../src/native-messages-presentation.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replaceAll('export function','function');
class Element{
 constructor(tag='div',cls='',id=''){this.tagName=tag;this.className=cls;this.id=id;this.children=[];this.dataset={};this.attrs={};this.events={};this.value='';this.hidden=false;this.disabled=false;this.classList={add:c=>{if(!this.className.split(' ').includes(c))this.className+=' '+c;}};}
 get lastElementChild(){return this.children.at(-1);}
 append(...nodes){for(const n of nodes){n.remove();n.parentElement=this;this.children.push(n);}}
 prepend(n){this.insertBefore(n,this.children[0]);}
 insertBefore(n,before){n.remove();n.parentElement=this;const i=this.children.indexOf(before);this.children.splice(i<0?this.children.length:i,0,n);}
 remove(){if(this.parentElement){const a=this.parentElement.children;a.splice(a.indexOf(this),1);this.parentElement=null;}}
 replaceChildren(...nodes){for(const n of [...this.children])n.remove();this.append(...nodes);}
 setAttribute(k,v){this.attrs[k]=v;}
 getAttribute(k){return this.attrs[k]??null;}
 addEventListener(k,fn){this.events[k]=fn;}
 querySelector(selector){const match=n=>{if(selector.includes(':not([hidden])')&&n.hidden)return false;const s=selector.split(':')[0];return s.startsWith('#')?n.id===s.slice(1):s.startsWith('.')?n.className.trim().split(' ').includes(s.slice(1)):n.tagName===s;};for(const n of this.children){if(match(n))return n;const found=n.querySelector(selector);if(found)return found;}return null;}
}
function composer(){
 let update;const context={document:{createElement:t=>new Element(t)},memberIcon:()=>new Element('svg'),requestAnimationFrame:fn=>fn(),Event:class{},MutationObserver:class{constructor(fn){update=fn;}observe(){}}};
 runInNewContext(source+';this.install=installNativeDmComposer;',context);
 const form=new Element('form'),row=new Element('div','message-media-controls'),input=new Element('textarea','','message-body'),send=new Element('button','','message-send'),voice=new Element('button','','message-voice-button'),attach=new Element('button','','message-attachment-button');
 send.disabled=true;attach.disabled=false;send.transport=()=>{};row.append(attach,voice);form.append(input,row,send);context.install(form);
 return{form,row,input,send,voice,attach,update};
}
test('typing, attachment state and late sticker editor preserve one draft and the send handler',()=>{
 const h=composer(),handler=h.send.transport;assert.equal(h.send.hidden,true);assert.equal(h.voice.hidden,false);
 h.input.value='An unsent draft';h.input.events.input();assert.equal(h.send.hidden,false);assert.equal(h.voice.hidden,true);assert.equal(h.send.disabled,true);
 const editor=new Element('div','sl-sticker-draft-editor'),sticker=new Element('button','sl-sticker-open');h.form.prepend(editor);h.form.append(sticker);h.update();
 const field=h.row.querySelector('.native-dm-field');assert.equal(editor.parentElement,field);assert.equal(sticker.parentElement,field);assert.equal(h.input.value,'An unsent draft');assert.equal(h.send.transport,handler);
 for(let i=0;i<12;i++)h.update();assert.equal(h.row.children.filter(n=>n.className==='native-dm-field').length,1);assert.equal(h.row.children.filter(n=>n.className==='native-dm-camera').length,1);
 h.input.value='';const preview=new Element('div','','message-attachment-preview');h.form.append(preview);h.update();assert.equal(h.send.hidden,false);preview.hidden=true;h.update();assert.equal(h.send.hidden,true);
 h.attach.disabled=true;h.update();assert.equal(h.row.querySelector('.native-dm-camera').disabled,true);
});
test('in-flight send progress is retained until the original transport finishes',()=>{
 const h=composer();h.send.setAttribute('aria-busy','true');const progress=new Element('progress');h.send.replaceChildren(progress);h.update();assert.equal(h.send.children[0],progress);assert.equal(h.send.hidden,false);
 h.send.setAttribute('aria-busy','false');h.send.replaceChildren();h.update();assert.ok(h.send.querySelector('svg'));
});
test('Back closes only the editor; explicit Cancel does not reload the profile or feed',()=>{
 let pop,closes=0,stopped=0,backs=0,pushes=0;const browser={location:{href:'https://sautilink.com/u/example'},addEventListener:(type,fn)=>pop=fn,history:{state:{route:'profile'},pushState(s){this.state=s;pushes++;},replaceState(s){this.state=s;},back(){backs++;}}};
 const nav=createProfileEditorNavigation(browser,()=>closes++),event={stopImmediatePropagation(){stopped++;}};
 nav.open();nav.open();assert.equal(pushes,1);browser.history.state={route:'profile'};pop(event);assert.equal(closes,1);assert.equal(stopped,1);
 nav.open();nav.close({back:true});browser.history.state={route:'profile'};pop(event);assert.equal(backs,1);assert.equal(closes,1);assert.equal(stopped,2);
 nav.open();nav.close();assert.equal(browser.history.state.sautilinkProfileEditor,undefined);assert.equal(browser.history.state.route,'profile');
});
test('a failed notification load stays an error even when late announcements are synchronized',async()=>{
 const text=(await readFile(new URL('../src/notification-inbox.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replaceAll('export function','function');const context={};runInNewContext(text+';this.visible=notificationEmptyVisible;',context);
 assert.equal(context.visible({busy:true,failed:false,count:0}),false);
 assert.equal(context.visible({busy:false,failed:true,count:0}),false);
 assert.equal(context.visible({busy:false,failed:true,count:1}),false);
 assert.equal(context.visible({busy:false,failed:false,count:1}),false);
 assert.equal(context.visible({busy:false,failed:false,count:0}),true);
});

test('late inbox rows and realtime updates retain the active search and Unread filter',()=>{
 const context={};runInNewContext(source+';this.hidden=messageInboxRowHidden;',context);
 const hidden=context.hidden;
 assert.equal(hidden({query:'drch',searchText:'Dr. Charles @drcharlestz'}),false);
 assert.equal(hidden({query:'drch',searchText:'Mc angelo @mcangelo'}),true);
 assert.equal(hidden({query:'DRCH',searchText:'Dr. Charles @drcharlestz',unreadOnly:true,unread:false}),true);
 assert.equal(hidden({query:'drch',searchText:'Dr. Charles @drcharlestz',unreadOnly:true,unread:true}),false);
 assert.equal(hidden({query:'char',searchText:'A server-matched public account',accountResult:true}),false);
 assert.equal(hidden({query:'',searchText:'Mc angelo @mcangelo'}),false);
});
