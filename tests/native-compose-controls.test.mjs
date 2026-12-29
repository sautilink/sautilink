import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

// A DOM ownership model exercises the real presenter without browser transport.
class Element {
  constructor(tag='div',cls='',id=''){this.tagName=tag;this.className=cls;this.id=id;this.children=[];this.attrs={};this.dataset={};this.disabled=false;}
  get firstElementChild(){return this.children[0];}
  append(...nodes){for(const n of nodes){n.remove();n.parentElement=this;this.children.push(n);}}
  prepend(n){this.insertBefore(n,this.children[0]);}
  insertBefore(n,before){n.remove();n.parentElement=this;const index=this.children.indexOf(before);this.children.splice(index<0?this.children.length:index,0,n);}
  remove(){if(this.parentElement){const a=this.parentElement.children;a.splice(a.indexOf(this),1);this.parentElement=null;}}
  replaceChildren(...nodes){for(const n of [...this.children])n.remove();this.append(...nodes);}
  setAttribute(k,v){this.attrs[k]=v;}
  getAttribute(k){return this.attrs[k]??null;}
  querySelector(selector){const match=n=>selector.startsWith('#')?n.id===selector.slice(1):selector.startsWith('.')?n.className.split(' ').includes(selector.slice(1)):n.tagName===selector;for(const child of this.children){if(match(child))return child;const found=child.querySelector(selector);if(found)return found;}return null;}
}
const source=(await readFile(new URL('../src/native-compose-controls.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replaceAll('export function','function');
function setup(room){
 const context={document:{createElement:tag=>new Element(tag)},memberIcon:()=>new Element('svg'),MutationObserver:class{observe(){}}};
 runInNewContext(source+';this.enhance=enhanceNativeComposer;',context);
 const form=new Element('form'),row=new Element('div',room?'circle-sauti-actions':'conversation-reply-compose');
 const input=new Element('textarea','',room?'circle-sauti-body':'conversation-reply-body');input.placeholder='Write a comment…';
 const send=new Element('button','',room?'circle-sauti-submit':'conversation-reply-submit');send.disabled=true;send.transportHandler=()=>{};
 const sticker=new Element('button','sl-sticker-open');row.append(sticker,send);form.append(input,row);
 if(!room)row.prepend(input);
 return {form,row,input,send,sticker,enhance:()=>context.enhance(form,{room})};
}
test('Room composer retains the original transport field, send handler and late sticker editor',()=>{
 const h=setup(true),handler=h.send.transportHandler;h.input.value='Retained draft';h.enhance();
 const field=h.row.querySelector('.room-compose-field');assert.equal(h.input.parentElement,field);
 const editor=new Element('div','sl-sticker-draft-editor');h.form.prepend(editor);h.enhance();
 assert.equal(editor.parentElement,field);assert.equal(field.firstElementChild,h.sticker);
 assert.equal(h.input.value,'Retained draft');assert.equal(h.send.transportHandler,handler);assert.equal(h.send.disabled,true);
 const before=h.form.children.length;for(let i=0;i<10;i++)h.enhance();assert.equal(h.form.children.length,before);
 assert.equal(field.children.filter(n=>n.className==='room-message-options').length,1);
});
test('Comment composer keeps the editable draft and disabled/submission state while replacing captions with icons',()=>{
 const h=setup(false);h.input.value='Draft';h.enhance();assert.equal(h.row.firstElementChild,h.sticker);assert.equal(h.send.getAttribute('aria-label'),'Post comment');
 assert.ok(h.send.querySelector('svg'));assert.equal(h.input.value,'Draft');assert.equal(h.send.disabled,true);
 h.send.setAttribute('aria-busy','true');const progress=new Element('progress');h.send.replaceChildren(progress);h.enhance();assert.equal(h.send.firstElementChild,progress);
 h.send.setAttribute('aria-busy','false');h.enhance();assert.ok(h.send.querySelector('svg'));
 h.input.placeholder='Write a reply…';h.enhance();assert.equal(h.send.getAttribute('aria-label'),'Post reply');
});
