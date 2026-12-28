import {createCollapsibleText} from './collapsible-text.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function confirmedCommentEdit(value,id,body){const row=Array.isArray(value)?value[0]:null;return row?.id===id&&row.body===body&&Number(row.edit_count)===1?row:null;}
export function createCommentEditor({client,owner}){
 return function open(comment){
  const identity=owner();if(!identity||identity!==comment.author_id||!uuid.test(comment.id)||Number(comment.edit_count)>0)return;
  const dialog=document.createElement('dialog');dialog.className='sauti-glass comment-edit-dialog';dialog.setAttribute('aria-label','Edit comment');
  const title=document.createElement('h2');title.textContent='Edit comment';const hint=document.createElement('p');hint.textContent='You can edit your comment once.';
  const form=document.createElement('form'),input=document.createElement('textarea');input.value=comment.body||'';input.maxLength=Math.max(500,input.value.length);input.setAttribute('aria-label','Your comment');
  const status=document.createElement('p');status.setAttribute('role','status');status.hidden=true;
  const save=document.createElement('button');save.type='submit';save.textContent='Save changes';const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();
  const update=()=>{const body=input.value.trim();save.disabled=!body||Array.from(body).length>500||body===(comment.body||'').trim();};input.oninput=update;update();form.append(input,status,cancel,save);dialog.append(title,hint,form);
  const account=()=>{if(owner()!==identity)dialog.close();};window.addEventListener('sautilink:member-account',account);dialog.addEventListener('close',()=>{window.removeEventListener('sautilink:member-account',account);dialog.remove();},{once:true});
  form.onsubmit=async event=>{event.preventDefault();const body=input.value.trim();if(save.disabled||owner()!==identity)return;save.disabled=true;cancel.disabled=true;input.disabled=true;status.hidden=true;
   try{
    const result=await client.rpc('edit_social_comment_once',{p_comment_id:comment.id,p_body:body});if(owner()!==identity||!dialog.open)return;
    if(result.error)throw result.error;
    const row=confirmedCommentEdit(result.data,comment.id,body);if(!row)throw Error('UNCONFIRMED');
    comment.body=row.body;comment.edit_count=1;
    for(const card of document.querySelectorAll('[data-post-id]'))if(card.dataset.postId===comment.id){
      const text=card.querySelector('.comment-body,.profile-activity-body');if(text)text.replaceWith(createCollapsibleText(body,{className:text.className}));
      for(const action of card.querySelectorAll('[data-edit-comment]'))action.remove();
      if(!card.querySelector('.comment-edited')){const edited=document.createElement('small');edited.className='comment-edited';edited.textContent='Edited';card.querySelector('.comment-head,.profile-activity-card-head')?.append(edited);}
    }
    dialog.close();
   }catch(error){if(owner()!==identity||!dialog.open)return;status.hidden=false;status.textContent=String(error.message).includes('COMMENT_ALREADY_EDITED')?'You can edit a comment only once. Refresh comments to see the latest version.':'Your edit could not be confirmed. Refresh comments before trying again.';}
   finally{input.disabled=false;cancel.disabled=false;update();}
  };
  document.body.append(dialog);dialog.showModal();input.focus();
 };
}
