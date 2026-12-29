import {iconData} from './member61-icon-data.js';
import {navigationArtwork} from './member-navigation-artwork.js';
const NS='http://www.w3.org/2000/svg';
const aliases={home:'home-0-1',messages:'chat-circle',notifications:'notification',profile:'user',
 circles:'user-group',rooms:'user-group',discover:'search',more:'more-horizontal',menu:'menu-0-1',
 like:'heart',comments:'chat-circle',comment:'chat-circle',repost:'repeat',save:'bookmark',share:'send',
 close:'cancel-0-1',edit:'edit-0-2',image:'image-0-1',video:'video-0-1',settings:'settings-0-1',
 forward:'charm:forward',live:'live-streaming-01'};
function draw(node,inherited={}){
 const attrs={...inherited,...node.attrs},normal=node.normal||{};
 const el=document.createElementNS(NS,node.tag);
 for(const [key,value] of Object.entries(node.attrs||{})){
  if(['viewBox','d','x','y','x1','x2','y1','y2','width','height','rx','ry','cx','cy','r','points','fill','fill-rule','clip-rule','stroke','stroke-width','stroke-linecap','stroke-linejoin','transform','opacity'].includes(key))el.setAttribute(key,['fill','stroke'].includes(key)&&/^(?:#000(?:000)?|#ff000000|#141b34|black)$/i.test(String(value))?'currentColor':String(value));
 }
 const opacity=normal.opacity??node.style?.opacity;
 if(opacity!=null)el.setAttribute('opacity',String(opacity));
 if(normal.strokeWidth!=null)el.setAttribute('stroke-width',String(normal.strokeWidth));
 for(const child of node.children||[])el.append(draw(child,attrs));
 return el;
}
/** The same local resting geometry as the native app. Unknown names fail visibly in development. */
export function memberIcon(name,{filled=false}={}){
 const menuPaths = {
  'sticker-face':'M8 9h.01M16 9h.01M8 14c2 3 6 3 8 0',
  'sticker-sheet':'M12.72 21.84H7.2Q1.92 21.84 1.92 16.56V7.44Q1.92 2.16 7.2 2.16H16.56Q21.84 2.16 21.84 7.44V12.72Q21.84 18.24 12.72 21.84L13.68 15.6Q14.16 13.68 16.32 13.68L21.84 12.72',
 'send-up':'M12 20V4m-6 6 6-6 6 6',
  tune:'M4 6h3m4 0h9M4 12h9m4 0h3M4 18h3m4 0h9M7 3v6m10 0v6M7 15v6',
  captions:'M4 5h16v14H4zM10 10H8v4h2m6-4h-2v4h2',
  'post-view':'M4 4h16v16H4zM15 4v16M7 8h5M7 12h5',
  'not-interested':'M8 9h.01M16 9h.01M8 16c2-3 6-3 8 0',
 };
 if(menuPaths[name]){
  const svg=document.createElementNS(NS,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value);
  if(['not-interested','sticker-face'].includes(name)){const circle=document.createElementNS(NS,'circle');circle.setAttribute('cx','12');circle.setAttribute('cy','12');circle.setAttribute('r','9');svg.append(circle);}
  const path=document.createElementNS(NS,'path');path.setAttribute('d',menuPaths[name]);svg.append(path);svg.dataset.memberIcon=name;return svg;
 }
 if(name==='menu'){
  const svg=document.createElementNS(NS,'svg');for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','aria-hidden':'true'}))svg.setAttribute(key,value);const path=document.createElementNS(NS,'path');path.setAttribute('d','M4 8H20 M4 16H20');svg.append(path);svg.dataset.memberIcon='menu';svg.classList.add('sauti-canonical-icon');svg.setAttribute('width','24');svg.setAttribute('height','24');svg.setAttribute('focusable','false');return svg;
 }
 if(name==='forward'){
  const svg=document.createElementNS(NS,'svg');for(const [key,value] of Object.entries({viewBox:'0 0 16 16',fill:'none',stroke:'currentColor','stroke-width':'1.5','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);const path=document.createElementNS(NS,'path');path.setAttribute('d','M1.75 13.25c.5-6 5.5-7.5 8-7v-3.5l4.5 5.25-4.5 5.25v-3.5c-2.5-.5-6.5.5-8 3.5Z');svg.append(path);svg.dataset.memberIcon='charm:forward';svg.classList.add('sauti-canonical-icon');svg.setAttribute('width','24');svg.setAttribute('height','24');svg.setAttribute('focusable','false');return svg;
 }
 name=aliases[name]||name;
 const def=filled&&iconData.filledDefinitions[name]||iconData.definitions[name];
 if(!def)throw new Error(`Unknown approved SautiLink icon: ${name}`);
 const svg=draw(def);svg.dataset.memberIcon=name;svg.classList.add('sauti-canonical-icon');
 svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 svg.setAttribute('width','24');svg.setAttribute('height','24');
 if(filled&&!iconData.filledDefinitions[name])svg.classList.add('is-filled');
 if(def.opticalScale&&def.opticalScale!==1){const group=document.createElementNS(NS,'g');const box=(def.attrs?.viewBox||'0 0 24 24').split(/\s+/).map(Number);group.setAttribute('transform',`translate(${box[2]/2} ${box[3]/2}) scale(${def.opticalScale}) translate(${-box[2]/2} ${-box[3]/2})`);group.append(...svg.childNodes);svg.append(group);}
 return svg;
}
export function replaceMemberIcon(button,name,options){
 if(!button)return;
 const old=button.querySelector('svg');const next=memberIcon(name,options);
 if(old)old.replaceWith(next);else button.prepend(next);
}
export function replaceNavigationIcon(button,name,{filled=false}={}){
 if(!button)return;const definition=navigationArtwork[name]?.[filled?'filled':'outline'];
 const icon=definition?draw(definition):memberIcon(name==='profile'?'user-profile-classic':name);
 icon.classList.add('sauti-canonical-icon');icon.dataset.memberIcon=name;icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');icon.setAttribute('width','24');icon.setAttribute('height','24');
 const previous=button.querySelector('svg');if(previous)previous.replaceWith(icon);else button.prepend(icon);
}
export function animateMemberIcon(button){
 const icon=button?.querySelector('svg');if(!icon||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const name=icon.dataset.memberIcon;const duration=name==='repeat'?440:360;
 const angle=['notification','settings-0-1'].includes(name)?9:name==='repeat'?8:['edit-0-2','send'].includes(name)?-6:0;
 icon.animate([{transform:'scale(1) rotate(0)'},{transform:`scale(${name==='heart'?1.12:1.055}) rotate(${angle}deg)`},{transform:'scale(1) rotate(0)'}],{duration,easing:'cubic-bezier(.2,.8,.2,1)'});
}
