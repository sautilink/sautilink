import {parseStoryReply} from './stories-client.js';
import {memberIcon} from './member61-icons.js';
export function renderStoryReplyContent(row,body,text){
 const reply=parseStoryReply(text);if(!reply)return;body.textContent=reply.message;row.dataset.storyReplyId=reply.id;
 const tag=document.createElement('button');tag.type='button';tag.className='dm-story-reply-context';tag.append(memberIcon('image'),document.createTextNode(row.dataset.ownMessage==='true'?'You replied to their story':'Replied to your story'));
 tag.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();window.dispatchEvent(new CustomEvent('sautilink:open-story',{detail:{id:reply.id}}));});row.append(tag);
}
