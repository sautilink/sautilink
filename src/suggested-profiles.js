export const DISCOVERY_PRIORITY=['support','creators','sautilink','drcharlestz'];
export function prioritizeProfiles(rows){const priority=new Map(DISCOVERY_PRIORITY.map((name,index)=>[name,index]));return rows.map((row,index)=>({row,index})).sort((a,b)=>(priority.get(a.row.username)??99)-(priority.get(b.row.username)??99)||a.index-b.index).map(({row})=>row);}
export async function suggestedProfiles(client,owner){
 const select='id,username,display_name,bio,followers_count,is_verified,verification_badge_type,avatar_key,updated_at';
 const results=await Promise.all([client.from('social_profiles').select(select).eq('is_discoverable',true).neq('id',owner).in('username',DISCOVERY_PRIORITY),client.from('social_profiles').select(select).eq('is_discoverable',true).neq('id',owner).order('followers_count',{ascending:false}).limit(16),client.from('social_blocks').select('blocked_id').eq('blocker_id',owner),client.from('social_mutes').select('muted_id').eq('muter_id',owner)]);
 if(results.some(r=>r.error))throw results.find(r=>r.error).error;const blocked=new Set([...results[2].data.map(r=>r.blocked_id),...results[3].data.map(r=>r.muted_id)]);const unique=new Map();for(const row of [...results[0].data,...results[1].data])if(!blocked.has(row.id)&&!unique.has(row.id))unique.set(row.id,row);return prioritizeProfiles([...unique.values()]).slice(0,16);
}
export async function showSuggestedProfiles({client,owner,renderProfile}){
 const id=owner();if(!id)return;
 const dialog=document.createElement('dialog');dialog.className='sauti-glass suggested-profiles-dialog';dialog.setAttribute('aria-labelledby','suggested-profiles-title');
 const title=document.createElement('h2');title.id='suggested-profiles-title';title.textContent='Suggested Profiles to follow';const list=document.createElement('div');list.className='suggested-profile-list';const status=document.createElement('p');status.textContent='Finding profiles for you…';status.setAttribute('role','status');
 const actions=document.createElement('footer');for(const label of ['Skip','Next']){const b=document.createElement('button');b.type='button';b.textContent=label;b.className=label==='Next'?'primary-action':'text-action';b.onclick=()=>dialog.close();actions.append(b);}
 dialog.append(title,list,status,actions);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 try{const rows=await suggestedProfiles(client,id);if(owner()!==id){dialog.close();return;}if(!dialog.isConnected)return;status.hidden=true;list.append(...rows.map(renderProfile));}catch{if(dialog.isConnected)status.textContent='Profiles are unavailable right now. You can discover people later.';}
}
