export const CONTENT_LIMITS=Object.freeze({name:30,username:20,bio:200,post:2000,comment:500,message:500,hashtags:5,mentions:10});
export const textLength=value=>Array.from(String(value||'')).length;
export function captionLimitError(value){
 const text=String(value||'');if(textLength(text)>CONTENT_LIMITS.post)return 'Posts can contain up to 2,000 characters.';
 const hashtags=[...text.matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu)];
 const mentions=[...text.matchAll(/(?:^|[^\p{L}\p{N}_])@([a-zA-Z0-9._]+)/gu)];
 if(hashtags.length>5)return 'Use up to 5 hashtags in a post.';
 if(mentions.length>10)return 'Use up to 10 mentions in a post.';return '';
}
export function changedFieldLimitError(value,initial,limit){return String(value)===String(initial)?'':textLength(value)>limit?`Use up to ${limit} characters.`:'';}
export function installContentLimits(){
 const limits={'profile-name-input':30,'profile-username-input':20,'profile-bio-input':200,
  'signup-name':30,'signup-username':20,'onboarding-name':30,'onboarding-username':20,'message-body':500,'circle-sauti-body':500,'message-thread-input':500,'room-message-input':500,'sauti-conversation-reply':500};
 const bound=new WeakMap();
 function bind(input,limit,{post=false}={}){
  if(bound.has(input))return;let initial=input.value;
  input.maxLength=Math.max(limit,String(initial).length);
  const hint=document.createElement('small');hint.className='content-limit-hint';hint.hidden=true;hint.setAttribute('aria-live','polite');input.after(hint);
  const update=()=>{const length=textLength(input.value),error=post?captionLimitError(input.value):changedFieldLimitError(input.value,initial,limit);
   input.setCustomValidity(error);hint.hidden=(length<Math.floor(limit*.9)||String(input.value)===String(initial)&&length>limit)&&!error;hint.textContent=error||`${length}/${limit}`;
   hint.classList.toggle('is-error',!!error);
  };
  input.addEventListener('input',update);input.addEventListener('change',update);
  const reset=()=>{initial=input.value;delete input.dataset.limitEdited;input.maxLength=Math.max(limit,String(initial).length);input.setCustomValidity('');hint.hidden=true;};bound.set(input,{reset});
  input.addEventListener('focus',()=>{if(!input.dataset.limitEdited)reset();});
  input.addEventListener('input',()=>input.dataset.limitEdited='true');
  input.form?.addEventListener('submit',event=>{update();if(!input.validity.valid){event.preventDefault();event.stopImmediatePropagation();input.reportValidity();}},true);
 }
 function scan(root=document){for(const [id,limit] of Object.entries(limits)){const input=document.getElementById(id);if(input)bind(input,limit);}
  const caption=document.getElementById('sauti-body');if(caption)bind(caption,2000,{post:true});
  root.querySelectorAll?.('[data-comment-input],.comment-composer textarea,.messages-composer textarea,.room-composer textarea,.sauti-comment-form textarea').forEach(input=>bind(input,500));
 }
 window.__sautilinkResetContentLimits=(root=document)=>{for(const input of root.querySelectorAll('input,textarea'))bound.get(input)?.reset();};
 window.addEventListener('sautilink:member-account',()=>window.__sautilinkResetContentLimits());
 scan();new MutationObserver(changes=>{for(const c of changes)for(const node of c.addedNodes)if(node.nodeType===1)scan(node);}).observe(document.body,{childList:true,subtree:true});
}
