import {memberIcon} from './member61-icons.js';

/** Account results were already matched by the server; existing chats still obey search and Unread. */
export function messageInboxRowHidden({query='',searchText='',unreadOnly=false,unread=false,accountResult=false}){
 if(unreadOnly&&!unread)return true;
 const text=String(query).trim().toLowerCase();
 return Boolean(text)&&!accountResult&&!String(searchText).toLowerCase().includes(text);
}

/** Native composer layout reuses the existing transport, attachment and recording controls. */
export function installNativeDmComposer(form){
 if(!form||form.dataset.nativeDmComposer)return;form.dataset.nativeDmComposer='true';
 const input=form.querySelector('#message-body'),send=form.querySelector('#message-send');if(!input||!send)return;
 function sync(){
  let row=form.querySelector('.message-media-controls');if(!row)return;row.classList.add('native-dm-row');
  let field=row.querySelector('.native-dm-field');if(!field){field=document.createElement('div');field.className='native-dm-field';row.append(field);}
  const editor=form.querySelector('.sl-sticker-draft-editor'),sticker=form.querySelector('.sl-sticker-open');
  if(input.parentElement!==field)field.prepend(input);
  if(editor&&editor.parentElement!==field)field.insertBefore(editor,input);
  if(sticker){if(sticker.dataset.nativeDmGlyph!=='sheet'){sticker.replaceChildren(memberIcon('sticker-sheet'));sticker.dataset.nativeDmGlyph='sheet';}if(sticker.parentElement!==field)field.append(sticker);}
  const attach=form.querySelector('#message-attachment-button'),voice=form.querySelector('#message-voice-button');
  if(attach&&!attach.dataset.nativeGlyph){attach.replaceChildren(memberIcon('add-0-1'));attach.dataset.nativeGlyph='true';}
  let camera=row.querySelector('.native-dm-camera');
  if(!camera){
   camera=document.createElement('button');camera.type='button';camera.className='native-dm-camera';camera.setAttribute('aria-label','Open chat camera');camera.append(memberIcon('camera-0-1'));
   const capture=document.createElement('input');capture.type='file';capture.accept='image/jpeg,image/png,image/webp';capture.setAttribute('capture','environment');capture.hidden=true;
   capture.onchange=()=>{const target=form.querySelector('#message-attachment-input');if(target&&capture.files?.length){target.files=capture.files;target.dispatchEvent(new Event('change',{bubbles:true}));}};
   camera.onclick=()=>capture.click();row.append(camera,capture);
  }
  if(voice&&voice.parentElement===row&&voice!==row.lastElementChild)row.append(voice);
  if(send.parentElement!==row)row.append(send);
  if(send.getAttribute('aria-busy')!=='true'&&(send.dataset.nativeGlyph!=='up'||!send.querySelector('svg'))){send.replaceChildren(memberIcon('send-up'));send.dataset.nativeGlyph='up';}
  const ready=Boolean(input.value.trim())||Boolean(form.querySelector('#message-attachment-preview:not([hidden])'))||send.getAttribute('aria-busy')==='true';
  if(send.hidden===ready)send.hidden=!ready;if(camera.hidden!==ready)camera.hidden=ready;if(voice&&voice.hidden!==ready)voice.hidden=ready;
  const blocked=attach?.disabled??true;if(camera.disabled!==blocked)camera.disabled=blocked;
 }
 let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;sync();});};
 new MutationObserver(schedule).observe(form,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled','aria-busy']});
 input.addEventListener('input',schedule);sync();
}

export function openNativeNewMessage({surface,sidebar,inbox,search,thread,filters}){
 if(surface.querySelector('.native-new-message[open]'))return;
 const dialog=document.createElement('dialog');dialog.className='native-new-message';dialog.setAttribute('aria-label','New message');
 const header=document.createElement('header'),back=document.createElement('button');back.type='button';back.setAttribute('aria-label','Back to chats');back.append(memberIcon('arrow-left-0-2'));
 const title=document.createElement('h2');title.textContent='New message';header.append(back,title);
 const input=search.querySelector('input'),prior=input.value,placeholder=input.placeholder;
 const inputLabel=input.getAttribute('aria-label'),searchLabel=search.getAttribute('aria-label');
 const priorFilter=filters?.querySelector('[aria-selected=true]');filters?.querySelector('button')?.click();
 const searchMarker=document.createComment('messages search return'),inboxMarker=document.createComment('messages list return');search.before(searchMarker);inbox.before(inboxMarker);
 dialog.append(header,search,inbox);surface.append(dialog);
 input.placeholder='Search member';input.setAttribute('aria-label','Search member');search.setAttribute('aria-label','Search member');input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
 const sync=()=>{dialog.dataset.hasQuery=String(Boolean(input.value.trim()));};input.addEventListener('input',sync);sync();
 back.onclick=()=>dialog.close();
 const observer=new MutationObserver(()=>{if(!thread.hidden)dialog.close();});observer.observe(thread,{attributes:true,attributeFilter:['hidden']});
 dialog.addEventListener('close',()=>{observer.disconnect();input.removeEventListener('input',sync);searchMarker.replaceWith(search);inboxMarker.replaceWith(inbox);input.placeholder=placeholder;if(inputLabel===null)input.removeAttribute('aria-label');else input.setAttribute('aria-label',inputLabel);if(searchLabel===null)search.removeAttribute('aria-label');else search.setAttribute('aria-label',searchLabel);input.value=prior;input.dispatchEvent(new Event('input',{bubbles:true}));priorFilter?.click();dialog.remove();},{once:true});
 dialog.show();back.focus();
}
