const handle=value=>/^[a-z0-9][a-z0-9._]{2,29}$/.test(String(value||''));
export const COLLABORATION_POST_SELECT='has_collaboration,collaboration:social_post_collaborations!social_post_collaborations_post_id_fkey(id,status,collaborator_id,collaborator:social_profiles!social_post_collaborations_collaborator_id_fkey(id,username,display_name,is_verified,verification_badge_type,avatar_key))';
const masked=primary=>({masked:true,primary,display_name:'SautiLink member 2'});
const normalize=(p,primary)=>!p||p.masked||!handle(p.username)?masked(primary):{
  username:p.username,display_name:p.display_name||p.username,is_verified:p.is_verified===true,
  verification_badge_type:p.verification_badge_type||'standard',primary,masked:false,
};
export function collaborationCreators(post){
  if(Array.isArray(post?.creators)&&post.creators.length===2)
    return post.creators.map(c=>normalize(c,c?.primary===true)).sort((a,b)=>Number(a.masked)-Number(b.masked));
  const c=(Array.isArray(post?.collaboration)?post.collaboration:[]).find(c=>c.status==='accepted');
  if(!c)return [];
  const author=Array.isArray(post.author)?post.author[0]:post.author;
  const second=Array.isArray(c.collaborator)?c.collaborator[0]:c.collaborator;
  return [normalize(author,true),normalize(second,false)].sort((a,b)=>Number(a.masked)-Number(b.masked));
}
export function collaborationIdentityNode(post,{badge=()=>null}={}){
  const creators=collaborationCreators(post);if(creators.length!==2)return null;
  const node=document.createElement('div');node.className='sauti-collaboration-identity';
  node.dataset.collaborationPost=post.id||post.post_id||'';
  creators.forEach((creator,index)=>{
    const row=document.createElement('div');row.className='sauti-collaboration-row';
    if(index){const connector=document.createElement('span');connector.className='sauti-collaboration-connector';connector.textContent='and ';row.append(connector);}
    const name=document.createElement(creator.masked?'span':'a');name.className='sauti-collaboration-name';name.textContent=creator.display_name;
    if(!creator.masked){name.href=`/u/${encodeURIComponent(creator.username)}`;name.title=`@${creator.username}`;}
    row.append(name);if(!creator.masked&&creator.is_verified){const mark=badge(creator);if(mark)row.append(mark);}
    node.append(row);
  });return node;
}

/** Participant controls update identity metadata only; mounted media is untouched. */
export function collaborationControl(post,{client,viewer,onChanged=()=>{}}){
  const relation=Array.isArray(post?.collaboration)?post.collaboration:[];
  if(!viewer||!post?.has_collaboration||!(post.author_id===viewer||relation.some(c=>c.collaborator_id===viewer)))return null;
  const button=document.createElement('button');button.type='button';
  button.className='sauti-collaboration-control';button.textContent='Collaboration';
  button.addEventListener('click',async()=>{
    const dialog=document.createElement('dialog');dialog.className='sauti-collaboration-dialog';
    const title=document.createElement('h2');title.textContent='Collaboration';dialog.append(title);
    const text=document.createElement('p');text.textContent='Checking invitation…';dialog.append(text);
    const actions=document.createElement('div');dialog.append(actions);
    const close=document.createElement('button');close.type='button';close.textContent='Done';close.onclick=()=>dialog.close();dialog.append(close);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
    async function load(){
      const result=await client.rpc('collaboration_state_v1',{p_post:post.id});
      if(result.error)throw new Error('This invitation is unavailable. Close and try again.');
      const state=result.data,primary=state.primary_creator_id===viewer;actions.replaceChildren();
      text.textContent=state.status==='pending'?(primary?'Invitation pending. It expires after 7 days.':
        `You were invited to coauthor this post. Accepting adds it to your profile. Audience: ${state.visibility==='followers'?'followers of either creator':'public'}. The original creator controls edits and deletion.`):
        state.status==='accepted'?'Two creators share this post and its activity.':`Invitation status: ${state.status}.`;
      const options=state.status==='pending'?(primary?[['cancel','Cancel invitation']]:[['accept','Accept'],['decline','Decline']]):
        state.status==='accepted'?(primary?[['remove','Remove collaborator']]:[['leave','Leave collaboration']]):[];
      options.forEach(([action,label])=>{
        const b=document.createElement('button');b.type='button';b.textContent=label;
        b.onclick=async()=>{
          actions.querySelectorAll('button').forEach(x=>x.disabled=true);close.disabled=true;
          try{
            const reply=await client.rpc('collaboration_respond_v1',{p_invite:state.id,p_action:action});
            if(reply.error)throw new Error('Could not confirm the action. Close and review its current status.');
            await onChanged();await load();
          }catch(e){text.textContent=e.message;actions.replaceChildren();}
          finally{close.disabled=false;}
        };actions.append(b);
      });
    }
    try{await load();}catch(e){text.textContent=e.message;}
  });return button;
}
