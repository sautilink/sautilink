import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {homeChromeOffset,homeSurfaceVisible} from '../src/home-navigation.js';

const source=(await readFile(new URL('../src/home-navigation.js',import.meta.url),'utf8')).replaceAll('export ','');
class Node{
 constructor(id='',height=0){this.id=id;this.children=[];this.hidden=false;this.height=height;this.attrs={};this.events={};this.style={setProperty(){},removeProperty(){}};}
 get nextSibling(){const list=this.parentNode?.children||[];return list[list.indexOf(this)+1]||null;}
 append(...nodes){for(const n of nodes){n.remove();n.parentNode=this;this.children.push(n);}}
 before(n){this.parentNode.insertBefore(n,this);}
 insertBefore(n,ref){n.remove();n.parentNode=this;const i=this.children.indexOf(ref);this.children.splice(i<0?this.children.length:i,0,n);}
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}
 getBoundingClientRect(){return {height:this.hidden?0:this.height,top:this.top?.()||0};}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,fn){this.events[k]=fn;}
 removeEventListener(k){delete this.events[k];}
 querySelectorAll(){return this.children;}
}
function setup(reduced=false){
 const body=new Node(),root=new Node(),member=new Node('member-view'),surface=new Node('stream-surface'),header=new Node('header',60),tabs=new Node('home-feed-tabs',44),feed=new Node('stream-feed');
 const classes=new Set(),listeners={},frames=new Map();let now=0,next=0;
 root.classList={contains:c=>classes.has(c),add:c=>classes.add(c),remove:c=>classes.delete(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c)};
 const win={scrollY:0,location:{pathname:'/home'},performance:{now:()=>now},matchMedia:()=>({matches:reduced}),requestAnimationFrame:fn=>{const id=++next;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),setTimeout:()=>++next,clearTimeout(){},addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener:k=>delete listeners[k],scrollTo({top}){this.scrollY=top;}};
 body.append(header,member);member.append(surface);surface.append(tabs,feed);
 for(let i=0;i<14;i++){const card=new Node('post-'+i);card.top=()=>124+i*400-win.scrollY;card.player={currentTime:9.25};feed.append(card);}
 const ids=new Map([member,surface,tabs,feed].map(n=>[n.id,n]));
 const doc={body,documentElement:root,getElementById:id=>ids.get(id),querySelector:selector=>selector==='.mobile-header'?header:null,createElement:tag=>new Node(tag,tag==='div'?124:0)};
 const context={document:doc,window:win,Date:{now:()=>now},MutationObserver:class{observe(){}disconnect(){}},ResizeObserver:class{observe(){}disconnect(){}}};
 runInNewContext(source+';this.install=installHomeChrome;',context);const chromeApi=context.install({win,doc}),chrome=header.parentNode;
 const tick=ms=>{const end=now+ms;while(now<end){now=Math.min(end,now+16);const work=[...frames.values()];frames.clear();for(const fn of work)fn(now);}};
 const scroll=y=>{listeners.wheel({type:'wheel',target:feed});win.scrollY=y;listeners.scroll();tick(16);};
 return {win,header,tabs,feed,chrome,chromeApi,classes,tick,scroll,surface,member,route:()=>listeners['sautilink:routechange'](),offset:()=>Number(/,([-\d.]+)px,/.exec(chrome.style.transform)?.[1]||0)};
}
test('mounted Home remains Home behind Compose and other overlay URLs',()=>{
 const member={hidden:false},surface={hidden:false};assert.equal(homeSurfaceVisible(member,surface),true);
 member.hidden=true;assert.equal(homeSurfaceVisible(member,surface),false);member.hidden=false;surface.hidden=true;assert.equal(homeSurfaceVisible(member,surface),false);
 const h=setup();h.scroll(300);h.tick(300);const offset=h.offset();h.win.location.pathname='/compose';h.route();h.tick(16);
 assert.equal(h.chrome.hidden,false);assert.equal(h.header.parentNode,h.tabs.parentNode);assert.equal(h.offset(),offset);assert.equal(h.classes.has('home-chrome-hidden'),true);h.chromeApi.destroy();
});
test('header translation never reveals unscrolled initial padding, even with fast or reduced-motion scrolling',()=>{
 for(const y of [-50,0,1,12,80,123,124,800])for(const progress of [0,.1,.5,.9,1]){
  const offset=homeChromeOffset(progress,124,y);assert.ok(offset<=0&&offset>=-124);assert.ok(offset>=-Math.max(0,y));
 }
 for(const reduced of [false,true]){const h=setup(reduced),card=h.feed.children[0],player=card.player;h.scroll(20);h.tick(400);assert.equal(h.offset(),-20);assert.equal(124+h.offset(),card.getBoundingClientRect().top);assert.equal(h.win.scrollY,20);assert.equal(h.feed.children[0],card);assert.equal(card.player,player);assert.equal(player.currentTime,9.25);h.chromeApi.destroy();}
});
test('logo header and tabs animate together and restore without changing the feed or scroll anchor',()=>{
 const h=setup(),cards=[...h.feed.children];h.scroll(300);h.tick(120);assert.ok(h.offset()<0&&h.offset()>-124);h.tick(180);assert.equal(h.offset(),-124);
 assert.equal(h.header.style.transform,undefined);assert.equal(h.tabs.style.transform,undefined);
 h.scroll(280);h.tick(120);assert.ok(h.offset()>-124&&h.offset()<0);h.tick(250);assert.equal(h.offset(),0);assert.equal(h.win.scrollY,280);assert.deepEqual(h.feed.children,cards);
 h.surface.hidden=true;h.route();assert.equal(h.chrome.hidden,true);h.surface.hidden=false;h.route();assert.equal(h.chrome.hidden,false);assert.equal(h.offset(),0);h.chromeApi.destroy();assert.equal(h.tabs.parentNode,h.surface);
});
test('overlay locks do not count as user-driven Home header changes',()=>{
 const h=setup();h.scroll(500);h.tick(300);const offset=h.offset();h.classes.add('sauti-overlay-scroll-locked');h.scroll(480);h.tick(400);assert.equal(h.offset(),offset);assert.equal(h.classes.has('home-chrome-hidden'),true);h.chromeApi.destroy();
});

test('desktop tabs stay visible while the same mounted media survives resizing back to mobile',()=>{
 const h=setup(),card=h.feed.children[0],player=card.player;
 h.classes.add('member-desktop');h.scroll(900);h.tick(400);
 assert.equal(h.offset(),0);assert.equal(h.chrome.inert,false);assert.equal(h.classes.has('home-chrome-hidden'),false);
 h.classes.delete('member-desktop');h.route();h.scroll(950);h.tick(400);
 assert.equal(h.offset(),-124);assert.equal(h.chrome.inert,true);
 assert.equal(h.feed.children[0],card);assert.equal(card.player,player);assert.equal(player.currentTime,9.25);
 h.chromeApi.destroy();
});
