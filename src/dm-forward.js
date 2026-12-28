import {parseStoryReply} from './stories-client.js';
export function createDmForwarder({client,owner,conversation,avatar,onSent}){
 return async function forward(id){
  const identity=owner(),origin=conversation();if(!identity||!origin||!/^\d{1,20}$/.test(String(id)))return;
  const dialog=document.createElement('dialog');dialog.className='sauti-glass dm-forward-dialog';const title=document.createElement('h2');title.textContent='Forward message';const status=document.createElement('p');status.textContent='Loading conversations…';status.setAttribute('role','status');const list=document.createElement('div');list.className='dm-forward-list';const close=document.createElement('button');close.type='button';close.textContent='Cancel';close.onclick=()=>dialog.close();dialog.append(title,status,list,close);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  try{
   const [message,inbox]=await Promise.all([client.from('dm_messages').select('id,body,message_kind,deleted_at').eq('id',String(id)).eq('conversation_id',origin).maybeSingle(),client.rpc('dm_inbox_phase23')]);
   if(!dialog.open||owner()!==identity)return;if(message.error||inbox.error||!message.data||message.data.deleted_at||(message.data.message_kind||'text')!=='text')throw Error('This message is unavailable for forwarding.');
   const source=message.data.body||'',reply=parseStoryReply(source),body=reply?`Shared a story reply\nhttps://sautilink.com/stories/${reply.id}\n\n${reply.message}`:source;
   if(Array.from(reply?.message||source).length>500)throw Error('This older message is too long to forward. New messages can contain up to 500 characters.');
   const rows=(Array.isArray(inbox.data)?inbox.data:[]).filter(row=>row.conversation_id!==origin),ids=[...new Set(rows.map(row=>row.peer_id))];
   const profiles=ids.length?await client.from('social_profiles').select('id,username,display_name,avatar_key,updated_at').in('id',ids):{data:[]};if(profiles.error)throw profiles.error;if(!dialog.open||owner()!==identity)return;
   const people=new Map(profiles.data.map(profile=>[profile.id,profile]));status.textContent=rows.length?'Choose a conversation.':'No other conversations yet.';
   for(const row of rows){const profile=people.get(row.peer_id);if(!profile)continue;const button=document.createElement('button');button.type='button';const photo=document.createElement('span');photo.className='avatar';avatar(photo,profile);const label=document.createElement('span');label.textContent=profile.display_name||profile.username;button.append(photo,label);
    button.onclick=async()=>{if(owner()!==identity)return;for(const n of list.children)n.disabled=true;try{const result=await client.from('dm_messages').insert({conversation_id:row.conversation_id,sender_id:identity,body});if(result.error)throw result.error;if(owner()===identity){dialog.close();onSent?.();}}catch{status.textContent='Could not forward this message. Check that messaging is allowed and try again.';for(const n of list.children)n.disabled=false;}};list.append(button);
   }
  }catch(error){if(dialog.open)status.textContent=error.message||'Conversations could not be loaded. Please try again.';}
 };
}
