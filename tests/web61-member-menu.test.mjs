import test from 'node:test';import assert from 'node:assert/strict';
import {renderNativeMenu,profileSummaryCard} from '../src/member-menu.js';
import {memberIcon} from '../src/member61-icons.js';
import {iconData} from '../src/member61-icon-data.js';
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes=new Map();this.copy='';this.classList={add:()=>{}};}
 get childNodes(){return this.children;}get textContent(){return this.copy+this.children.map(n=>n.textContent).join('');}set textContent(value){this.copy=String(value);this.children=[];}
 append(...nodes){this.children.push(...nodes);}prepend(...nodes){this.children.unshift(...nodes);}replaceChildren(...nodes){this.copy='';this.children=nodes;}
 setAttribute(k,v){this.attributes.set(k,String(v));}getAttribute(k){return this.attributes.get(k)||null;}
}
const previous=globalThis.document;
function documentFixture(){globalThis.document={documentElement:{dataset:{theme:'light'}},createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),querySelector:()=>null};}
test('canonical member icons, including menu and forwarding, have intrinsic bounds and reject unknown fallbacks',()=>{documentFixture();try{for(const name of [...Object.keys(iconData.definitions),'menu','forward']){const svg=memberIcon(name);assert.equal(svg.getAttribute('width'),'24',name);assert.equal(svg.getAttribute('height'),'24',name);assert.equal(svg.getAttribute('focusable'),'false',name);}assert.throws(()=>memberIcon('invented-fallback'));}finally{globalThis.document=previous;}});
test('Menu delegates settings, notifications, privacy, verification and sign-out to their actual controllers',()=>{documentFixture();try{
 const root=new Element('section'),calls=[];renderNativeMenu(root,{username:'member',display_name:'Member'},{avatar:()=>{},onProfile:()=>calls.push('profile'),onView:v=>calls.push(v),onSection:v=>calls.push(v),onVerify:()=>calls.push('verify'),onTheme:()=>calls.push('theme'),onSignOut:()=>calls.push('signout')});
 const walk=n=>[n,...n.children.flatMap(walk)];for(const label of ['Settings','Notifications','Privacy','Verification','Theme','Sign out']){const row=walk(root).find(n=>n.tagName==='button'&&(n.textContent===label||n.children.some(c=>c.tagName==='span'&&c.textContent===label)));assert.ok(row,label);row.onclick();}
 assert.deepEqual(calls,['settings','notifications','privacy','verify','theme','signout']);assert.ok(root.textContent.includes('@member'));
 }finally{globalThis.document=previous;}});
test('a settings identity uses the supplied account picture and username, with email only when requested',()=>{documentFixture();try{let pictured;const profile={username:'one',display_name:'One'};const card=profileSummaryCard(profile,{avatar:(_host,p)=>pictured=p,onOpen:()=>{}});assert.equal(pictured,profile);assert.ok(card.textContent.includes('@one'));assert.ok(!card.textContent.includes('undefined'));const settings=profileSummaryCard(profile,{avatar:()=>{},email:'one@example.test'});assert.ok(settings.textContent.includes('one@example.test'));}finally{globalThis.document=previous;}});
