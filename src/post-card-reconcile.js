export function postCardContentKey(item){
 const {like_count,dislike_count,comment_count,repost_count,...post}=item.post||{};
 return JSON.stringify({post,media:item.mediaRows,quote:item.quotedPost,actor:item.actor,following:item.following,authorFollowsViewer:item.authorFollowsViewer});
}
/** Navigation refreshes keep unchanged media elements and their buffered playback. */
export function reconcilePostCards(root,items,{create,update=()=>{}}){
 const old=new Map([...root.children].filter(card=>card.dataset?.postId).map(card=>[card.dataset.postId,card]));
 let cursor=root.firstElementChild;
 for(const item of items){
  const id=String(item.post?.id||'');if(!id)continue;
  const signature=postCardContentKey(item);let card=old.get(id);
  if(!card||card.dataset.contentSignature!==signature){
   const next=create(item);if(!next)continue;next.dataset.contentSignature=signature;
   if(card){if(cursor===card)cursor=next;card.replaceWith(next);}card=next;
  }
  if(card!==cursor){if(card.parentNode===root&&typeof root.moveBefore==='function')root.moveBefore(card,cursor);else root.insertBefore(card,cursor);}
  update(card,item);cursor=card.nextElementSibling;old.delete(id);
 }
 for(const card of old.values())card.remove();
}
