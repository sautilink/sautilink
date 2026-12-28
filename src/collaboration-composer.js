import {memberIcon} from './member61-icons.js';
export function createCollaborationComposer({client,owner,avatar,badge}){
 let selected=null,identity=null,dialog=null,epoch=0,searchTimer,enabled=null,requestId=null;
 const button=document.getElementById('composer-invite-collaborator');
 function account(){const id=owner();if(identity!==id){identity=id;selected=null;enabled=null;epoch++;requestId=null;dialog?.close();sync();}return id;}
 function sync(){if(!button)return;button.replaceChildren(memberIcon('user-add-0-1'),document.createTextNode(selected?`Collaborator: @${selected.username}`:'Invite Collaborator'));}
 async function capability(){const id=account();if(!id)return false;const result=await client.rpc('collaboration_capabilities_v1',{});if(id!==owner())return false;if(result.error)throw new Error('Could not check collaboration availability. Try again.');enabled=result.data?.enabled===true;return enabled;}
 async function open(){const id=account();if(!id)return;const version=++epoch;button.disabled=true;
  try{if(!await capability())throw new Error('Collaboration is not currently available for this account.');if(version!==epoch||owner()!==id)return;
   dialog?.remove();dialog=document.createElement('dialog');dialog.className='sauti-glass collaboration-search';dialog.setAttribute('aria-labelledby','collaboration-search-title');
   const title=document.createElement('h2');title.id='collaboration-search-title';title.textContent='Invite collaborator';const note=document.createElement('p');note.textContent='Add one creator. They appear on the post only after accepting.';
   const input=document.createElement('input');input.type='search';input.placeholder='Search profiles';input.setAttribute('aria-label','Search collaborator');input.maxLength=30;
   const list=document.createElement('div');list.className='collaboration-results';const status=document.createElement('p');status.setAttribute('role','status');
   const done=document.createElement('button');done.type='button';done.className='text-action';done.textContent='Done';done.onclick=()=>dialog.close();
   const clear=document.createElement('button');clear.type='button';clear.className='text-action';clear.textContent='Remove invitation';clear.hidden=!selected;clear.onclick=()=>{selected=null;sync();dialog.close();};
   dialog.append(title,note,input,list,status,clear,done);document.body.append(dialog);dialog.addEventListener('close',()=>{epoch++;clearTimeout(searchTimer);});dialog.showModal();
   let queryVersion=0;
   async function search(){const own=++queryVersion,expected=epoch;status.textContent='Searching…';const result=await client.rpc('collaboration_search_v1',{p_query:input.value.trim()});if(own!==queryVersion||expected!==epoch||id!==owner()||!dialog.open)return;
    list.replaceChildren();if(result.error){status.textContent='Could not search profiles. Try again.';return;}
    const rows=Array.isArray(result.data)?result.data:[];status.textContent=rows.length?'':'No eligible profiles found.';
    for(const profile of rows){const row=document.createElement('button');row.type='button';row.className='collaboration-result';const photo=document.createElement('span');photo.className='avatar';avatar(photo,profile);const copy=document.createElement('span'),name=document.createElement('strong');name.textContent=profile.display_name||profile.username;if(profile.is_verified){const mark=badge(profile);if(mark)name.append(mark);}const handle=document.createElement('small');handle.textContent=`@${profile.username}`;copy.append(name,handle);row.append(photo,copy);row.onclick=()=>{if(id!==owner())return;selected=profile;requestId=crypto.randomUUID();sync();dialog.close();};list.append(row);}
   }
   input.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>void search(),250);});void search();
  }catch(error){if(owner()===id){const status=document.getElementById('sauti-message');status.hidden=false;status.textContent=error.message;}}
  finally{button.disabled=false;}
 }
 addEventListener('sautilink:invite-collaborator',()=>void open());
 return {open,async check(){return capability();},get value(){account();return selected?.id||null;},get requestId(){account();return selected?(requestId||=crypto.randomUUID()):null;},clear(){selected=null;requestId=null;sync();},account};
}
