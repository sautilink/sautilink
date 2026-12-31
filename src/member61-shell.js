import {homeSurfaceVisible} from './home-navigation.js';
import {installDesktopWorkspace} from './desktop-workspace.js';
import {installComposerPolicyMenu} from './composer-policy-menu.js';
import {memberIcon,replaceMemberIcon,replaceNavigationIcon,animateMemberIcon} from './member61-icons.js';
const el=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
const action=(label,icon,run)=>{const b=el('button','member-icon-button');b.type='button';b.setAttribute('aria-label',label);b.append(memberIcon(icon));b.onclick=run;return b;};
/** First-paint member layout; existing application controllers retain data/authorization ownership. */
export function installMemberUi({navigate,openComposer,refreshSettings=()=>{},openStoryComposer=()=>window.dispatchEvent(new Event('sautilink:create-story'))}={}){
 const pageHeader=document.querySelector('.stream-column>.stream-header');
 if(pageHeader){const back=action('Back','arrow-left-0-2',()=>history.length>1?history.back():navigate('/home'));back.classList.add('native-page-back');pageHeader.prepend(back);const refresh=action('Refresh','refresh-0-1',()=>{if(document.getElementById('post-surface')?.hidden===false)window.dispatchEvent(new Event('sautilink:refresh-post'));else refreshSettings();});refresh.classList.add('native-settings-refresh');pageHeader.querySelector('.stream-header-actions')?.append(refresh);}
 const header=document.querySelector('.mobile-header'),brand=header?.querySelector('.app-brand');
 if(header&&brand){
  const menu=action('Menu','menu',()=>navigate('/menu'));menu.classList.add('home-menu');
  const search=action('Search','search',()=>navigate('/discover'));
  const divider=el('span','home-header-divider','|');divider.setAttribute('aria-hidden','true');
  const rooms=action('Rooms','rooms',()=>navigate('/rooms'));
  const actions=el('div','home-header-actions');actions.append(search,divider,rooms);
  const hooks=el('div','retired-header-hooks');hooks.hidden=true;hooks.append(...[...header.children].filter(n=>n!==brand));
  header.replaceChildren(menu,brand,actions,hooks);
 }
 for(const brand of document.querySelectorAll('.mobile-header .app-brand,.desktop-brand')){
  const original=brand.querySelector(':scope>span');if(!original)continue;const span=el('picture','native-wordmark');original.replaceWith(span);
  for(const [theme,file] of [['light','dark'],['dark','white']]){const image=el('img',`native-wordmark-${theme}`);image.alt='SautiLink';image.src=`/app/assets/sautilink-wordmark-xmas-${file}.png`;span.append(image);}
 }
 const nav=document.querySelector('.mobile-nav');nav?.querySelector('[data-member-view="discover"]')?.remove();
 for(const button of document.querySelectorAll('.mobile-nav button')){
  const name=button.hasAttribute('data-mobile-shorts')?'shorts':button.dataset.memberView==='stream'?'home':button.dataset.memberView;
  if(['home','messages','notifications','shorts','profile'].includes(name))replaceNavigationIcon(button,name,{filled:button.classList.contains('active')});
 }
 const fab=action('Create','add-0-1',()=>setExpanded(!expanded));fab.className='creation-fab';fab.setAttribute('aria-expanded','false');
 const choices=el('div','creation-choices');choices.id='creation-choices';choices.hidden=true;fab.setAttribute('aria-controls',choices.id);
 const post=action('Create Post','edit',()=>{setExpanded(false);openComposer();});post.append(el('span','','Create Post'));
 const story=action('Create Story','image',()=>{setExpanded(false);openStoryComposer();});story.append(el('span','','Create Story'));
 choices.append(post,story);document.body.append(choices,fab);let expanded=false,closeTimer;
 function setExpanded(next){expanded=next;clearTimeout(closeTimer);fab.setAttribute('aria-expanded',String(next));if(next){choices.hidden=false;requestAnimationFrame(()=>choices.classList.add('is-open'));}else{choices.classList.remove('is-open');closeTimer=setTimeout(()=>{if(!expanded)choices.hidden=true;},220);}}
 document.addEventListener('pointerdown',e=>{if(expanded&&!choices.contains(e.target)&&!fab.contains(e.target))setExpanded(false);},{passive:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){setExpanded(false);fab.focus();}});
 const member=document.getElementById('member-view'),stream=document.getElementById('stream-surface');
 let pull=null;
 document.addEventListener('touchstart',event=>{if(!document.documentElement.classList.contains('member-home')||scrollY>0||document.querySelector('dialog[open]')||event.touches.length!==1)return;pull={x:event.touches[0].clientX,y:event.touches[0].clientY,ready:false};},{passive:true});
 document.addEventListener('touchmove',event=>{if(!pull)return;const touch=event.touches[0];if(!touch||Math.abs(touch.clientX-pull.x)>40){pull=null;return;}pull.ready=touch.clientY-pull.y>100&&scrollY<=0;},{passive:true});
 document.addEventListener('touchend',()=>{if(pull?.ready)window.dispatchEvent(new Event('sautilink:refresh-home'));pull=null;},{passive:true});
 function route(){const home=homeSurfaceVisible(member,stream);document.documentElement.classList.toggle('member-home',home);fab.hidden=!home;if(!home)setExpanded(false);}
 const routeObserver=new MutationObserver(route);for(const node of [member,stream])if(node)routeObserver.observe(node,{attributes:true,attributeFilter:['hidden']});
 addEventListener('popstate',route);addEventListener('sautilink:routechange',route);route();
 nav&&new MutationObserver(changes=>{for(const change of changes){const button=change.target;if(button.tagName!=='BUTTON')continue;const name=button.hasAttribute('data-mobile-shorts')?'shorts':button.dataset.memberView==='stream'?'home':button.dataset.memberView;if(['home','messages','notifications','shorts','profile'].includes(name))replaceNavigationIcon(button,name,{filled:button.classList.contains('active')});}}).observe(nav,{subtree:true,attributes:true,attributeFilter:['class','aria-current']});
 document.addEventListener('click',e=>{const button=e.target.closest('button');if(button&&!button.disabled)animateMemberIcon(button);},{passive:true});
 document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest?.('a[href]');if(!link||link.hasAttribute('download')||link.target==='_blank'||link.closest('[data-native-story]'))return;
  const url=new URL(link.href,location.origin);
  if(url.origin!==location.origin||!/^\/(?:home|app|discover|messages|notifications|rooms|settings|menu|saved|appeals|u\/[a-z0-9._]+|post\/[0-9a-f-]{36})(?:\/|$)/i.test(url.pathname))return;
  event.preventDefault();event.stopImmediatePropagation();navigate(url.pathname+url.search+url.hash);
 },true);
 document.getElementById('shared-post-retry')?.addEventListener('click',()=>window.dispatchEvent(new Event('sautilink:refresh-post')));
 installComposerLayout();installDiscoverLayout(navigate);installProfileHeader();installGlassSurfaces();installOfflineNotice();
 installDesktopWorkspace({navigate,openComposer});
}
function installDiscoverLayout(navigate){
 const root=document.getElementById('discover-surface'),form=document.getElementById('discover-form'),input=document.getElementById('discover-query');
 if(!root||!form||root.querySelector('.native-discover-header'))return;
 root.querySelector('.discover-toolbar')?.remove();
 const header=el('header','native-discover-header');header.append(action('Back','arrow-left-0-2',()=>navigate('/home')),form);root.prepend(header);
 const submit=form.querySelector('button[type=submit]');if(submit)submit.classList.add('sr-only');
 const title=[...root.querySelectorAll('h3')].find(n=>n.textContent==='Voices to discover');if(title)title.prepend(memberIcon('rooms'));
 let timer;input?.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!root.hidden)form.requestSubmit();},300);});
}
function installComposerLayout(){
 const form=document.getElementById('sauti-composer'),field=document.getElementById('sauti-body');if(!form||!field)return;
 const content=field.parentElement;content.classList.add('native-composer-content');
 field.placeholder="What's happening?";
 const counter=document.getElementById('sauti-count');field.after(counter);
 const controls=el('div','native-composer-tools');
 const media=document.getElementById('sauti-media-add');if(media){media.replaceChildren(memberIcon('image'),el('span','','Image or Video'));controls.append(media);}
 const audio=document.getElementById('sauti-audio-add');if(audio){audio.replaceChildren(memberIcon('music-note-0-1'),el('span','','Audio'));controls.append(audio);}counter.after(controls);
 const collaborator=action('Invite Collaborator','user-add-0-1',()=>window.dispatchEvent(new Event('sautilink:invite-collaborator')));collaborator.id='composer-invite-collaborator';collaborator.append(el('span','','Invite Collaborator'));controls.after(collaborator);
 const policies=form.querySelector('.composer-settings');if(policies){policies.classList.add('native-composer-policies');collaborator.after(policies);policies.querySelectorAll('select').forEach(installComposerPolicyMenu);}
 const submit=document.getElementById('sauti-submit');if(submit){submit.className='native-publish';submit.replaceChildren(memberIcon('send'),el('span','','Publish'));form.append(submit);}
 for(const selector of ['.composer-author','#member-avatar','.composer-upload-zone','.composer-format-bar','.composer-format-preview','.composer-add-label','.composer-tool.active','.composer-tool.disabled-feature']){const node=form.querySelector(selector);if(node)node.hidden=true;}
 // Keep hidden controller hooks for draft/camera actions; no obsolete presentation is mounted.
 for(const id of ['sauti-camera-add','sauti-save-draft','sauti-drafts-toggle']){const n=document.getElementById(id);if(n)n.hidden=true;}
}
export function profileChromeState(rect,edge=0){return {visible:rect.top<edge,identity:rect.bottom<edge};}
function installProfileHeader(){
 const surface=document.getElementById('profile-surface'),cover=surface?.querySelector('.profile-banner');
 const more=document.getElementById('profile-more-menu');if(!cover||!more)return;
 const actions=el('div','profile-cover-actions');const back=action('Back','arrow-left-0-2',()=>history.length>1?history.back():document.querySelector('[data-member-view="stream"]')?.click());actions.append(back,more);cover.append(actions);
 replaceMemberIcon(document.getElementById('profile-more-button'),'more');
 const profile=()=>window.SautiLinkPostMedia?.profile?.()||{username:document.getElementById('profile-username')?.textContent?.replace(/^@/,'')};
 const url=()=>`https://sautilink.com/u/${encodeURIComponent(profile().username||'')}`;
 const share=document.getElementById('profile-share-button'),copy=document.getElementById('profile-copy-button'),about=document.getElementById('profile-about-button');
 for(const [button,icon]of [[share,'share'],[copy,'link-0-1'],[about,'information-circle']])if(button)button.prepend(memberIcon(icon));
 for(const button of [share,copy,about])if(button){const text=[...button.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('');for(const n of [...button.childNodes])if(n.nodeType===3)n.remove();button.append(el('span','',text));}
 const copied=button=>{const label=button.querySelector('span')||button;const previous=label.textContent;label.textContent='Link copied';setTimeout(()=>label.textContent=previous,1500);};
 if(share)share.onclick=async()=>{try{if(navigator.share)await navigator.share({url:url()});else{await navigator.clipboard.writeText(url());copied(share);}}catch{}};
 if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(url());copied(copy);}catch{}};
 if(about)about.onclick=()=>{
  const data=profile(),dialog=el('dialog','sauti-glass profile-about-dialog');dialog.setAttribute('aria-label','About this account');dialog.append(el('h2','','About this account'));
  const entries=[['Name',data.display_name],['Username',data.username?'@'+data.username:null],['Joined',data.created_at?new Intl.DateTimeFormat('en',{year:'numeric',month:'long'}).format(new Date(data.created_at)):null],['Verification',data.is_verified?'Verified':'Not verified'],['Discoverability',data.is_discoverable===false?'Private account':'Discoverable'],['Profile category',data.professional_category_slug?.replace(/[-_]/g,' ')]];
  for(const [label,value]of entries)if(value)dialog.append(el('p','',`${label}: ${value}`));
  const close=el('button','text-action','Close');close.type='button';close.onclick=()=>dialog.close();dialog.append(close);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
 };

 const sticky=el('div','profile-collapsed-header');sticky.inert=true;sticky.setAttribute('aria-hidden','true');sticky.append(back.cloneNode(true));sticky.firstChild.onclick=back.onclick;
 const text=el('div','profile-collapsed-copy'),title=el('strong',''),count=el('small','');text.append(title,count);const menu=action('More profile actions','more',()=>document.getElementById('profile-more-button')?.click());sticky.append(text,menu);surface.prepend(sticky);
 let frame=0;const update=()=>{frame=0;if(surface.hidden)return;const rect=cover.getBoundingClientRect(),edge=document.documentElement.classList.contains('member-desktop')?sticky.getBoundingClientRect().top:0,state=profileChromeState(rect,edge);sticky.classList.toggle('is-visible',state.visible);sticky.inert=!state.visible;sticky.setAttribute('aria-hidden',String(!state.visible));sticky.classList.toggle('show-identity',state.identity);title.textContent=document.getElementById('profile-display-name')?.textContent||'';count.textContent=surface.dataset.postCount?`${surface.dataset.postCount} posts`:'';const source=document.getElementById('profile-header-image')?.getAttribute('src');if(source)sticky.style.setProperty('--profile-cover',`url("${source.replace(/["\\\n\r]/g,'')}")`);};
 addEventListener('scroll',()=>{if(!frame)frame=requestAnimationFrame(update);},{passive:true});new MutationObserver(update).observe(surface,{attributes:true,attributeFilter:['hidden','data-post-count']});
}
function installGlassSurfaces(){
 document.querySelectorAll('dialog:not(.composer-dialog):not(.native-story-viewer):not(.native-new-message):not(.messages-appearance-dialog):not(.sautilink-mobile-install),.sauti-head-menu,.profile-more-popover').forEach(n=>n.classList.add('sauti-glass'));
 // A menu's surface is translucent; opening it must not blur the full page.
 const observer=new MutationObserver(changes=>{for(const change of changes)for(const n of change.addedNodes)if(n.nodeType===1){if(n.matches('dialog:not(.composer-dialog):not(.native-story-viewer):not(.native-new-message):not(.messages-appearance-dialog):not(.sautilink-mobile-install)'))n.classList.add('sauti-glass');n.querySelectorAll?.('dialog:not(.composer-dialog):not(.native-story-viewer):not(.native-new-message):not(.messages-appearance-dialog):not(.sautilink-mobile-install)').forEach(x=>x.classList.add('sauti-glass'));}});observer.observe(document.body,{childList:true,subtree:true});
}

function installOfflineNotice(){
 const notice=el('section','native-offline-notice');notice.setAttribute('role','status');
 const symbol=el('span','native-offline-symbol','📡');symbol.setAttribute('aria-hidden','true');
 const text=el('div','');text.append(el('strong',"",'You’re offline'),el('p','',"Check your connection. Your content will be here when you’re back online."));
 const dismiss=action('Dismiss connection notice','close',()=>notice.hidden=true);notice.append(symbol,text,dismiss);document.body.append(notice);
 const update=()=>{notice.hidden=navigator.onLine!==false;document.documentElement.classList.toggle('is-offline',!notice.hidden);};
 addEventListener('offline',update);addEventListener('online',update);update();
}
