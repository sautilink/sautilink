import {memberIcon} from './member61-icons.js';
const filters=[['all','All'],['unread','Unread'],['system','System'],['comments','Comments']];
const extra=[['likes','Likes'],['follows','Follows'],['saves','Saves'],['shares','Shares'],['reposts','Reposts']];
export function notificationEmptyVisible({busy,failed,count}){return !busy&&!failed&&count===0;}
export function groupedActorLabel(row,actors){
 const ids=Array.isArray(row.actor_ids)?row.actor_ids:[row.actor_id];const names=ids.map(id=>actors.get(id)?.username).filter(Boolean);
 const count=Math.max(Number(row.actor_count)||1,names.length);
 if(count===2&&names.length>1)return `@${names[0]} and @${names[1]}`;
 if(count>1&&names[0])return `@${names[0]} and ${count-1} ${count===2?'other':'others'}`;
 return names[0]?`@${names[0]}`:'';
}
export function installNotificationInbox({client,owner,renderItem,badges,completed,announcements}){
 const root=document.getElementById('notifications-surface'),list=document.getElementById('notifications-list');
 let filter='all',cursor=null,hasMore=false,busy=false,epoch=0,identity=null,initialized=null;
 const bar=document.createElement('div');bar.className='native-filter-bar';bar.setAttribute('role','tablist');bar.setAttribute('aria-label','Notification category');root.prepend(bar);
 const more=document.createElement('button');more.type='button';more.className='notification-load-more';more.textContent='Load earlier notifications';more.hidden=true;root.append(more);
 const dropdown=document.createElement('dialog');dropdown.className='sauti-glass sauti-dropdown';dropdown.setAttribute('aria-label','More notification categories');document.body.append(dropdown);
 function syncEmpty(){const empty=document.getElementById('notifications-empty'),error=document.getElementById('notifications-error');if(empty)empty.hidden=!notificationEmptyVisible({busy,failed:error?.hidden===false,count:list.childElementCount});}
 function syncAnnouncements(){
  for(const item of list.querySelectorAll('[data-announcement-id]'))item.remove();
  const fragment=document.createDocumentFragment();for(const row of announcements?.inboxItems(filter)||[])fragment.append(announcements.renderInboxItem(row));list.prepend(fragment);
  syncEmpty();
  const markAll=document.getElementById('notifications-mark-all');if(markAll&&announcements?.inboxItems('unread').length)markAll.disabled=false;
 }
 document.addEventListener('sautilink:announcements-updated',syncAnnouncements);
 const choose=next=>{if(filter===next)return;filter=next;cursor=null;epoch++;sync();void load();};
 const button=(key,label)=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.dataset.notificationFilter=key;b.textContent=label;b.onclick=()=>choose(key);return b;};
 for(const [key,label]of filters)bar.append(button(key,label));
 const trigger=document.createElement('button');trigger.type='button';trigger.setAttribute('aria-label','More notification categories');trigger.setAttribute('aria-haspopup','dialog');trigger.append(memberIcon('chevron-down'));bar.append(trigger);
 for(const [key,label]of extra){const b=button(key,label);b.onclick=()=>{dropdown.close();choose(key);};dropdown.append(b);}
 trigger.onclick=()=>{const rect=trigger.getBoundingClientRect();dropdown.style.margin='0';dropdown.style.position='fixed';dropdown.style.top=Math.min(rect.bottom+5,innerHeight-240)+'px';dropdown.style.left=Math.max(12,Math.min(rect.right-180,innerWidth-192))+'px';dropdown.showModal();};
 dropdown.addEventListener('click',e=>{if(e.target===dropdown){const r=dropdown.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dropdown.close();}});
 function sync(){for(const b of [...bar.querySelectorAll('[role=tab]'),...dropdown.querySelectorAll('[role=tab]')])b.setAttribute('aria-selected',String(b.dataset.notificationFilter===filter));trigger.classList.toggle('active',extra.some(([key])=>key===filter));document.dispatchEvent(new CustomEvent('sautilink:notification-filter',{detail:{filter}}));}
 async function load(append=false){
  const account=owner();if(!account)return;
  if(identity!==account){identity=account;epoch++;cursor=null;initialized=null;list.replaceChildren();}
  const version=++epoch,selected=filter,previousCursor=cursor;busy=true;more.disabled=true;
  const loading=document.getElementById('notifications-loading'),error=document.getElementById('notifications-error'),empty=document.getElementById('notifications-empty');
  loading.hidden=list.childElementCount>0;error.hidden=true;empty.hidden=true;syncAnnouncements();
  try{
   if(initialized!==account){const result=await client.rpc('social_initialize_notification_groups_v2',{});if(result.error)throw result.error;if(owner()!==account||version!==epoch)return;initialized=account;}
   const result=await client.rpc('social_notification_inbox_v2',{p_filter:selected,p_limit:40,p_before_time:append?cursor?.created_at||null:null,p_before_id:append?cursor?.id||null:null});if(result.error)throw result.error;
   const page=result.data;if(!page||!Array.isArray(page.items))throw new Error('Invalid notifications response');
   const rows=page.items;const ids=[...new Set(rows.flatMap(row=>row.actor_ids||[row.actor_id]).filter(Boolean))];const circles=[...new Set(rows.map(row=>row.circle_id).filter(Boolean))];
   const [profiles,groups]=await Promise.all([ids.length?client.from('social_profiles').select('id,username,display_name,avatar_key,updated_at,is_verified,verification_badge_type').in('id',ids):{data:[]},circles.length?client.from('social_circles').select('id,slug,name').in('id',circles):{data:[]}]);
   if(profiles.error||groups.error)throw profiles.error||groups.error;
   if(version!==epoch||account!==owner()||selected!==filter)return;
   const actors=new Map(profiles.data.map(p=>[p.id,p])),rooms=new Map(groups.data.map(p=>[p.id,p]));
   if(!append)list.replaceChildren();const existing=new Set([...list.children].map(n=>n.dataset.notificationId));
   for(const row of rows){if(existing.has(String(row.id)))continue;
    const actor=actors.get(row.actor_ids?.[0]||row.actor_id);const notification={...row,read_at:Number(row.unread_count)===0?(row.read_at||row.created_at):null,grouped_actor_label:groupedActorLabel(row,actors)};
    const post=row.post_id?{id:row.post_id,parent_post_id:row.parent_post_id,root_post_id:row.root_post_id,thread_depth:row.thread_depth,circle_id:row.circle_id}:null;
    const item=renderItem(notification,actor,rooms.get(row.circle_id),post);item.dataset.unreadCount=String(Math.max(0,Number(row.unread_count)||0));
    if(row.notification_type==='follow'&&actor?.username)item.dataset.notificationRoute=`/u/${encodeURIComponent(actor.username)}`;
    list.append(item);
   }
   const last=rows.at(-1);cursor=last?{created_at:last.created_at,id:last.id}:previousCursor;hasMore=page.has_more===true;more.hidden=!hasMore;
   badges(Math.max(0,Number(page.unread_count)||0));document.getElementById('notifications-mark-all').disabled=Number(page.unread_count)<1&&!announcements?.inboxItems('unread').length;
   empty.hidden=list.childElementCount>0;syncAnnouncements();completed();sync();
  }catch(failure){if(version===epoch&&account===owner()){if(['42501','PGRST301'].includes(failure?.code)||[401,403].includes(failure?.status)){list.replaceChildren();cursor=null;hasMore=false;}error.hidden=false;if(!list.childElementCount)more.hidden=true;}}
  finally{if(version===epoch){busy=false;more.disabled=false;loading.hidden=true;syncEmpty();}}
 }
 more.onclick=()=>{if(!busy&&hasMore)void load(true);};sync();
 return {load,filter:()=>filter};
}
