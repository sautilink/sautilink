import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const code=(await readFile(new URL('../src/desktop-workspace.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'').replaceAll('export ','');
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.className='';this.classList={add:(...names)=>this.className+=' '+names};}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
 setAttribute(key,value){this.attrs[key]=value;}
 cloneNode(){return new Element(this.tagName);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
}
function setup(matches=false){
 const classes=new Set(),body=new Element('body'),nav=new Element('nav'),brand=new Element('a'),mediaNode={currentTime:24.5},calls=[],events=[];
 const originals=[new Element('button'),new Element('button')];nav.append(...originals);
 const media={matches,addEventListener(_,fn){this.change=fn;},removeEventListener(){delete this.change;}};
 const doc={body,documentElement:{classList:{toggle:(key,on)=>on?classes.add(key):classes.delete(key),remove:key=>classes.delete(key)}},createElement:tag=>new Element(tag),querySelector:selector=>selector==='.mobile-nav'?nav:selector==='.desktop-brand'?brand:selector.includes('data-home-feed-tab')?{click:()=>calls.push('trending')}:body.children.find(n=>n.className==='desktop-workspace-header')};
 const win={matchMedia:query=>{assert.equal(query,'(min-width: 1100px)');return media;},dispatchEvent:event=>events.push(event.type)};
 const ctx={document:doc,window:win,Event,memberIcon:()=>new Element('svg')};runInNewContext(code+';this.install=installDesktopWorkspace;',ctx);
 const api=ctx.install({doc,win,navigate:path=>calls.push(path),openComposer:()=>calls.push('compose')});
 return {api,body,nav,originals,mediaNode,calls,events,media,classes,install:()=>ctx.install({doc,win})};
}
test('desktop navigation preserves original controllers and survives desktop/phone resize without touching media',()=>{
 const h=setup();assert.equal(h.classes.has('member-desktop'),false);assert.deepEqual(h.nav.children.slice(0,2),h.originals);
 h.media.matches=true;h.media.change();assert.equal(h.classes.has('member-desktop'),true);
 h.nav.children[2].onclick();h.nav.children[3].onclick();assert.deepEqual(h.calls,['/saved','compose']);
 h.media.matches=false;h.media.change();assert.equal(h.classes.has('member-desktop'),false);assert.equal(h.mediaNode.currentTime,24.5);
 assert.equal(h.events.length,3);assert.equal(h.install(),undefined);h.api.destroy();assert.deepEqual(h.nav.children,h.originals);assert.equal(h.body.children.length,0);
});
test('desktop search uses the existing discover route and safely encodes punctuation',()=>{
 const h=setup(true),form=h.body.children[0].children[1],input=form.children[0];let prevented=false;
 input.value='  <SautiLink> & creators?  ';form.onsubmit({preventDefault(){prevented=true;}});
 assert.equal(prevented,true);assert.deepEqual(h.calls,['/discover?q=%3CSautiLink%3E%20%26%20creators%3F']);
 input.value=' ';form.onsubmit({preventDefault(){}});assert.equal(h.calls[1],'/discover');
});
test('Trending selects the existing feed tab; desktop links retain product routes',()=>{
 const h=setup(true),links=h.body.children[1].children[1];
 links.children[0].onclick({preventDefault(){}});assert.deepEqual(h.calls,['/home','trending']);
 assert.deepEqual(links.children.slice(1).map(n=>n.href),['/settings','/privacy','/help','/about','/terms','/menu']);
});
