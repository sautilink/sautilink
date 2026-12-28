import {memberIcon} from './member61-icons.js';
import {safeAnnouncementDestination,announcementSegments} from './announcement-interactions.js';
export const ANNOUNCEMENTS_PROTOCOL='sautilink-announcements-v1';
export function safeAnnouncementRoute(raw){
 if(typeof raw!=='string'||raw.length>180||/[\s%?#\\]/u.test(raw)||raw.includes('//'))return null;
 if(/^\/(home|notifications|settings|messages|rooms|profile|videos|stories)\/?$/.test(raw))return raw;
 if(/^\/u\/[a-z0-9][a-z0-9._]{2,29}$/.test(raw))return raw;
 if(/^\/(post|stories|messages)\/[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(raw))return raw;
 if(/^\/rooms\/[a-z0-9][a-z0-9-]{2,49}$/.test(raw))return raw;
 return null;
}
export function parseAnnouncementFeed(value,now=performance.now()){
 if(value?.protocol!==ANNOUNCEMENTS_PROTOCOL||!Array.isArray(value.items))return [];
 return value.items.slice(0,50).flatMap(row=>{
  const route=safeAnnouncementRoute(row?.route),ttl=Number(row?.expires_in_ms);
  if(!route||!Number.isFinite(ttl)||ttl<=0||typeof row.id!=='string')return [];
  const actions=(Array.isArray(row.actions)?row.actions:[]).slice(0,3).filter(a=>typeof a.id==='string'&&typeof a.label==='string'&&['open','read','accept','decline'].includes(a.kind)&&(a.kind!=='open'||safeAnnouncementDestination(a.destination)));
  const links=(Array.isArray(row.links)?row.links:[]).slice(0,8).filter(l=>typeof l.text==='string'&&safeAnnouncementDestination(l.destination));
  if(row.policy&&(!actions.some(a=>a.kind==='accept')||!actions.some(a=>a.kind==='decline')))return [];
  return [{...row,route,actions,links,title:String(row.title||'').slice(0,200),body:String(row.body||'').slice(0,4000),action_label:String(row.action_label||'').slice(0,80),events:new Set(Array.isArray(row.events)?row.events:[]),expires:now+Math.min(ttl,366*86400000)}];
 });
}
export function announcementAutomaticallyVisible(row){return row.policy?row.decision!=='accepted':!row.events.has('acknowledged')&&(row.mandatory||(!row.events.has('read')&&!row.events.has('dismissed')));}
export function applyAnnouncementDecision(items,row,decision){row.decision=decision;for(const current of items)if(current.id===row.id)current.decision=decision;}
async function pendingAnnouncementEvents(consume){
 try{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('sautilink-announcement-events',1);r.onupgradeneeded=()=>r.result.createObjectStore('events',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try{
  const rows=await new Promise((resolve,reject)=>{const r=db.transaction('events').objectStore('events').getAll(null,200);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  for(const row of rows){if(Date.parse(row.expires)<=Date.now()||await consume(row)){await new Promise((resolve,reject)=>{const t=db.transaction('events','readwrite');t.objectStore('events').delete(row.key);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}}
 }finally{db.close();}}catch{/* Receipt observations are best effort; they never reset the application. */}
}

/** The main application supplies its existing auth client and internal navigator. */
export function installAnnouncements(supabase,navigate){
 let owner=null,generation=0,items=[],timer,inFlight=false,overlay=null,banner=null,inbox=null,shown=new Set();
 const memberView=document.getElementById('member-view');
 const changed=()=>document.dispatchEvent(new Event('sautilink:announcements-updated'));
 function cachedPolicies(){try{const rows=JSON.parse(localStorage.getItem('sauti-policy-notices:'+owner)||'[]');return parseAnnouncementFeed({protocol:ANNOUNCEMENTS_PROTOCOL,items:Array.isArray(rows)?rows.map(r=>({...r,expires_in_ms:r.cached_expiry-Date.now()})):[]});}catch{return [];}}
 function cachePolicies(){if(!owner)return;try{const accepted=new Map(cachedPolicies().filter(r=>r.decision==='accepted').map(r=>[r.id,r]));for(const row of items)if(row.policy){if(row.decision!=='accepted'&&accepted.has(row.id))row.decision='accepted';accepted.set(row.id,row);}localStorage.setItem('sauti-policy-notices:'+owner,JSON.stringify([...accepted.values()].filter(alive).slice(0,50).map(r=>({...r,events:[...r.events],cached_expiry:Date.now()+r.expires-performance.now()}))));}catch{/* Browser storage may be unavailable; server decisions remain authoritative. */}}

 const node=(tag,text='',className='')=>{const n=document.createElement(tag);n.textContent=text;n.className=className;return n;};
 const button=(text,click)=>{const n=node('button',text);n.type='button';n.addEventListener('click',click);return n;};
 const alive=row=>row.expires>performance.now();
 async function rpc(name,args={}){const expected=owner,version=generation;const result=await supabase.rpc(name,args);if(result.error)throw Error('Announcements are temporarily unavailable. Please try again.');if(expected!==owner||version!==generation)throw Error('Account changed.');return result.data;}
 async function receipt(row,event){return rpc('announcement_receipt_v1',{p_recipient:row.id,p_event:event,p_platform:'web'});}
 const bestEffort=(row,event)=>{if(!row.events.has(event))receipt(row,event).then(ok=>{if(ok)row.events.add(event);}).catch(()=>{});};
 function close(){overlay?.close();overlay?.remove();overlay=null;changed();}
 function open(row){if(!alive(row))return;close();banner?.remove();banner=null;bestEffort(row,'displayed');bestEffort(row,'opened');
  const dialog=node('dialog','','sauti-announcement-dialog');overlay=dialog;const heading=node('h2',row.title);heading.id='sauti-announcement-title';dialog.setAttribute('aria-labelledby',heading.id);const copy=node('div','','sauti-announcement-copy'),status=node('p');status.setAttribute('role','status');dialog.append(heading,copy);
  for(const part of announcementSegments(row.body,row.links)){if(!part.destination)copy.append(document.createTextNode(part.text));else{const a=node('a',part.text);a.href=part.destination.startsWith('/')?new URL(part.destination,location.origin).href:part.destination;a.target='_blank';a.rel='noopener noreferrer';copy.append(a);}}
  const sw=row.language==='sw';let acknowledgement=null;
  if(row.policy){dialog.append(node('p',`${row.policy.key} · ${row.policy.version}`,'sauti-announcement-policy-version'));if(row.decision==='declined')status.textContent=sw?'Hujakubali sera hii. Soma sera au ukubali ili kuendelea.':'You declined this policy. Read it or accept to continue.';}
  
  if(row.mandatory&&!row.policy){const label=node('label','','sauti-announcement-ack');acknowledgement=node('input');acknowledgement.type='checkbox';label.append(acknowledgement,node('span',sw?'Nimesoma na nimeelewa taarifa hii.':'I have read and understood this notice.'));dialog.append(label);}
  const actions=node('div','','sauti-announcement-actions');const buttons=[];
  async function finish(go){if(!alive(row)){close();render();return;}buttons.forEach(n=>n.disabled=true);try{const event=row.mandatory?'acknowledged':'read';if(!await receipt(row,event)){close();await refresh();return;}row.events.add(event);shown.add(row.id);close();render();if(go)navigate(row.route);}catch(e){if(dialog.isConnected){status.textContent=e.message;buttons.forEach(n=>n.disabled=!!acknowledgement&&!acknowledgement.checked);}}}
  if(!row.actions.length&&!row.policy){if(row.action_label)buttons.push(button(row.action_label,()=>finish(true)));buttons.push(button(row.mandatory?(sw?'Thibitisha':'Acknowledge'):(sw?'Nimesoma':'Mark as read'),()=>finish(false)));actions.append(...buttons);}
  async function runAction(action){if(!alive(row)){close();await refresh();return;}if(action.kind==='open'){void rpc('announcement_action_v2',{p_recipient:row.id,p_action:action.id,p_platform:'web'}).catch(()=>{});if(row.policy)window.open(action.destination,'_blank','noopener,noreferrer');else{shown.add(row.id);close();render();if(action.destination.startsWith('/'))navigate(action.destination);else window.open(action.destination,'_blank','noopener,noreferrer');}return;}buttons.forEach(b=>b.disabled=true);try{
    const ok=await rpc('announcement_action_v2',{p_recipient:row.id,p_action:action.id,p_platform:'web'});
    if(!ok){status.textContent=sw?'Tangazo limebadilika au haliwezi kuthibitishwa. Jaribu tena.':'This notice changed or could not be confirmed. Please try again.';await refresh();return;}
    if(action.kind==='decline'){applyAnnouncementDecision(items,row,'declined');cachePolicies();status.textContent=sw?'Hujakubali sera hii. Soma sera au ukubali ili kuendelea.':'You declined this policy. Read it or accept to continue.';return;}
    if(action.kind==='accept'){applyAnnouncementDecision(items,row,'accepted');cachePolicies();shown.add(row.id);close();render();return;}
    if(action.kind==='read'){row.events.add(row.mandatory?'acknowledged':'read');shown.add(row.id);close();render();return;}
    if(action.kind==='open'){if(row.policy){window.open(action.destination,'_blank','noopener,noreferrer');}else{shown.add(row.id);close();render();if(action.destination.startsWith('/'))navigate(action.destination);else window.open(action.destination,'_blank','noopener,noreferrer');}}
   }catch(e){if(dialog.isConnected)status.textContent=e.message;}finally{buttons.forEach(b=>b.disabled=!!acknowledgement&&!acknowledgement.checked);}}
  if(row.decision==='accepted'&&row.policy)actions.append(button(sw?'Funga':'Close',()=>{close();render();}));
  else for(const action of row.actions){const b=button(action.label,()=>runAction(action));b.dataset.action=action.id;b.dataset.kind=action.kind;buttons.push(b);actions.append(b);}
  if(row.policy&&row.decision!=='accepted')actions.append(button(sw?'Toka':'Sign out',async()=>{try{await supabase.auth.signOut();}catch(e){status.textContent=sw?'Imeshindikana kutoka. Jaribu tena.':'Could not sign out. Please try again.';}}));
  if(acknowledgement){buttons.forEach(n=>n.disabled=true);acknowledgement.addEventListener('change',()=>buttons.forEach(n=>n.disabled=!acknowledgement.checked));}
  else if(!row.mandatory&&!row.policy)actions.append(button(sw?'Funga':'Close',()=>{shown.add(row.id);bestEffort(row,'dismissed');close();render();}));
  dialog.addEventListener('cancel',e=>{if(row.mandatory||(row.policy&&row.decision!=='accepted'))e.preventDefault();else{shown.add(row.id);bestEffort(row,'dismissed');}});dialog.addEventListener('close',()=>{dialog.remove();if(overlay===dialog)overlay=null;});dialog.append(status,actions);dialog.dataset.recipientId=row.id;dialog.dataset.expires=String(row.expires);document.body.append(dialog);dialog.showModal();
 }
 function render(){banner?.remove();banner=null;if(!owner||document.hidden||memberView?.hidden)return;
  if(overlay&&Number(overlay.dataset.expires)<=performance.now())close();if(overlay?.open)return;
  const active=items.filter(alive);const popup=active.find(row=>row.channels?.popup&&announcementAutomaticallyVisible(row)&&!shown.has(row.id));if(popup){open(popup);return;}
  const row=active.find(row=>row.channels?.banner&&announcementAutomaticallyVisible(row)&&!shown.has(row.id));if(!row)return;
  banner=node('aside','','sauti-announcement-banner');banner.setAttribute('aria-label','SautiLink announcement');banner.append(node('strong',row.title),button(row.language==='sw'?'Soma taarifa':'Read notice',()=>open(row)),button('×',()=>{shown.add(row.id);bestEffort(row,'dismissed');render();}));document.body.append(banner);bestEffort(row,'displayed');
 }
 async function refresh(){if(!owner||inFlight||document.hidden||memberView?.hidden)return;inFlight=true;const version=generation;try{const data=await rpc('announcement_feed_v2',{p_platform:'web'});if(version!==generation)return;items=parseAnnouncementFeed(data);cachePolicies();changed();if(overlay){const fresh=items.find(r=>r.id===overlay.dataset.recipientId);if(!fresh||(fresh.policy&&fresh.decision==='accepted'))close();}const received=items.filter(row=>!row.events.has('received')).map(row=>row.id);if(received.length)void rpc('announcement_receive_v1',{p_recipients:received,p_platform:'web'}).catch(()=>{});render();await pendingAnnouncementEvents(async event=>{const row=items.find(x=>x.id===event.id);if(!row||!['received','opened'].includes(event.event))return false;return receipt(row,event.event);});}catch{/* Offline announcements never reset media, auth or the home feed. */}finally{inFlight=false;if(version!==generation&&owner)setTimeout(refresh,0);}}
 function inboxItems(filter='system'){
  return items.filter(row=>row.channels?.inbox&&alive(row)&&['all','unread','system'].includes(filter)
   &&(filter!=='unread'||(!row.events.has('read')&&!row.events.has('acknowledged'))));
 }
 function renderInboxItem(row){
  const unread=!row.events.has('read')&&!row.events.has('acknowledged');
  const entry=button('',()=>open(row));entry.className='notification-item announcement-inbox-item'+(unread?' unread':'');entry.dataset.announcementId=row.id;
  const icon=node('span','','notification-avatar announcement-avatar');icon.append(memberIcon('notification'));
  const copy=node('span','','notification-copy'),title=node('strong',row.title),text=node('p',row.body),meta=node('span',row.language==='sw'?'Mfumo':'System','notification-meta');
  if(unread){const dot=node('i','','notification-unread-dot');dot.setAttribute('aria-hidden','true');meta.prepend(dot);}
  copy.append(title,text,meta);entry.append(icon,copy);return entry;
 }
 async function markInboxRead(){
  const version=generation;
  for(const row of inboxItems().filter(row=>!row.mandatory&&!row.policy&&!row.events.has('read'))){
   if(version!==generation)return;const ok=await receipt(row,'read');if(ok){row.events.add('read');shown.add(row.id);}
  }changed();
 }
 function account(session){const next=session?.user?.id||null;if(next===owner)return;owner=next;generation++;items=owner?cachedPolicies():[];changed();shown=new Set();close();inbox?.close();inbox?.remove();inbox=null;banner?.remove();banner=null;clearInterval(timer);if(owner){render();timer=setInterval(refresh,60000);void refresh();}}
 supabase.auth.onAuthStateChange((_event,session)=>setTimeout(()=>account(session),0));supabase.auth.getSession().then(({data})=>account(data.session));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();else{banner?.remove();banner=null;}});window.addEventListener('online',refresh);navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='sautilink:announcements-refresh')void refresh();});
 if(memberView)new MutationObserver(()=>{if(!memberView.hidden)void refresh();else{banner?.remove();banner=null;close();}}).observe(memberView,{attributes:true,attributeFilter:['hidden']});
 setInterval(()=>{if(overlay&&Number(overlay.dataset.expires)<=performance.now()){close();render();}if(banner&&items.every(row=>!alive(row)||!row.channels?.banner)){banner.remove();banner=null;}},1000);
 return {refresh,inboxItems,renderInboxItem,markInboxRead};
}
