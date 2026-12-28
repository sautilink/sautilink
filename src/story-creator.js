import {validStoryId} from './stories-client.js';
import {memberIcon} from './member61-icons.js';
export function storyUploadDestination(value,id,kind,origin){
 if(!validStoryId(id))return null;try{const u=new URL(value,origin);if(u.protocol!=='https:'||u.username||u.password||u.hash||u.search)return null;
  if(kind==='image')return u.origin===origin&&u.pathname===`/api/stories/uploads/${id}`?u.href:null;
  return ['upload.cloudflarestream.com','upload.videodelivery.net'].includes(u.hostname)&&/^\/[a-zA-Z0-9_-]{32}$/.test(u.pathname)&&u.port===''?u.href:null;
 }catch{return null;}
}
const el=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
/** A transfer receipt is retained for Retry; a timeout never creates another story. */
export function openStoryCreator({api,owner,onPublished}){
 const identity=owner(),dialog=el('dialog','sauti-glass story-creator');dialog.setAttribute('aria-labelledby','create-story-title');const title=el('h2','','Create Story');title.id='create-story-title';
 const picker=el('input','');picker.type='file';picker.accept='image/jpeg,image/png,image/webp,video/mp4';picker.hidden=true;const choose=el('button','secondary-action','Choose image or video');choose.type='button';choose.prepend(memberIcon('image'));choose.onclick=()=>picker.click();
 const preview=el('div','story-creator-preview'),caption=el('textarea','');caption.placeholder='Add a caption…';caption.setAttribute('aria-label','Story caption');caption.maxLength=500;caption.rows=3;
 const status=el('p','story-creator-status');status.setAttribute('role','status');const publish=el('button','primary-action','Share story');publish.type='button';publish.disabled=true;const cancel=el('button','text-action','Cancel');cancel.type='button';cancel.onclick=()=>dialog.close();const actions=el('footer','');actions.append(cancel,publish);dialog.append(title,choose,picker,preview,caption,status,el('small','verification-field-note','Stories last 24 hours. Share up to 4 photos and 2 videos in 24 hours. Videos can be up to 30 seconds.'),actions);document.body.append(dialog);dialog.showModal();
 let file=null,kind=null,url=null,receipt=null,beginKey=null,busy=false,closed=false,selected=0,controller=new AbortController();
 const check=()=>{if(closed||owner()!==identity)throw new DOMException('Story creation cancelled','AbortError');};
 function cleanup(){closed=true;selected++;controller.abort();if(url)URL.revokeObjectURL(url);preview.querySelector('video')?.pause();dialog.remove();}
 dialog.addEventListener('close',cleanup,{once:true});
 picker.onchange=async()=>{const candidate=picker.files?.[0];if(!candidate)return;const version=++selected;status.textContent='';publish.disabled=true;
  try{const mediaKind=candidate.type.startsWith('image/')?'image':candidate.type==='video/mp4'?'video':null;if(!mediaKind||candidate.size<1||candidate.size>(mediaKind==='image'?8*1024*1024:100000000))throw Error('Choose a JPEG, PNG or WebP photo up to 8 MiB, or an MP4 video up to 100 MB.');
   if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(candidate);const media=el(mediaKind==='video'?'video':'img','');if(mediaKind==='video'){media.preload='metadata';media.controls=true;media.playsInline=true;media.muted=true;}else media.alt='Story preview';media.src=url;
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Could not read this file. Please choose it again.')),10000);media.addEventListener(mediaKind==='video'?'loadedmetadata':'load',()=>{clearTimeout(timer);resolve();},{once:true});media.addEventListener('error',()=>{clearTimeout(timer);reject(Error('This file cannot be previewed. Please choose another.'));},{once:true});});check();if(version!==selected)return;
   if(mediaKind==='video'&&(!Number.isFinite(media.duration)||media.duration<=0||media.duration>30.05))throw Error('Choose a video that is 30 seconds or less.');
   file=candidate;kind=mediaKind;receipt=null;beginKey=crypto.randomUUID();preview.replaceChildren(media);publish.disabled=false;
  }catch(error){if(!closed&&version===selected){file=null;receipt=null;status.textContent=error.message;}}
 };
 function wait(ms){return new Promise((resolve,reject)=>{const done=()=>{controller.signal.removeEventListener('abort',abort);resolve();},timer=setTimeout(done,ms),abort=()=>{clearTimeout(timer);reject(controller.signal.reason);};controller.signal.addEventListener('abort',abort,{once:true});});}
 async function recoverUpload(){const started=performance.now();for(let n=0;n<60;n++){check();const state=await api.request(`/api/stories/uploads/${receipt.id}`);if(state.failed)throw Error('This upload could not be processed. Please choose the video again.');if(state.ready||state.uploaded){receipt.transferred=true;return;}
   if(state.awaiting_upload&&state.retry_upload&&performance.now()-started>=15000){receipt.uncertain=false;throw Error('The connection was interrupted. Tap Retry to continue with this video.');}status.textContent='Preparing your video…';await wait(3000);
  }throw Error('Your video is still being prepared. Tap Retry in a moment.');}
 publish.onclick=async()=>{
  if(!file||busy||owner()!==identity)return;busy=true;publish.disabled=true;choose.disabled=true;caption.disabled=true;preview.querySelector('video')?.pause();status.textContent='Preparing upload…';
  try{check();
   if(!receipt){const key=beginKey||=crypto.randomUUID(),data=await api.request('/api/stories/uploads',{method:'POST',body:{media_kind:kind,content_type:file.type,size_bytes:file.size,idempotency_key:key}});check();const target=storyUploadDestination(data.upload_url,data.upload_id,kind,location.origin);if(!target||data.upload_method!==(kind==='image'?'PUT':'POST'))throw Error('Could not start a secure story upload.');receipt={id:data.upload_id,url:target,transferred:false,uncertain:false};}
   if(receipt.uncertain)await recoverUpload();
   if(!receipt.transferred){status.textContent='Uploading your story…';
    try{let result;if(kind==='image')result=await api.response(`/api/stories/uploads/${receipt.id}`,{method:'PUT',headers:{'Content-Type':file.type},body:file,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])});else{const data=new FormData();data.append('file',file);result=await fetch(receipt.url,{method:'POST',body:data,redirect:'error',credentials:'omit',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(180000)])});}check();if(!result.ok){await result.body?.cancel();throw Error('Upload progress needs confirmation.');}receipt.transferred=true;await result.body?.cancel();}
    catch(error){check();receipt.uncertain=true;if(kind==='video')await recoverUpload();else{const state=await api.request(`/api/stories/uploads/${receipt.id}`);if(state.ready||state.uploaded){receipt.transferred=true;receipt.uncertain=false;}else{receipt.uncertain=false;throw error;}}}
   }
   for(let attempt=0;attempt<80;attempt++){check();status.textContent=kind==='video'?'Preparing your video…':'Sharing your story…';const data=await api.request('/api/stories',{method:'POST',body:{upload_id:receipt.id,caption:caption.value.trim()}});check();if(!data.processing){if(!validStoryId(data.story?.id))throw Error('Could not confirm your story. Tap Retry.');dialog.close();onPublished?.(data.story);return;}await wait(Math.min(10,Math.max(2,Number(data.retry_after)||3))*1000);}
   throw Error('Your story is still processing. Tap Retry in a moment.');
  }catch(error){if(!closed){status.textContent=error.name==='AbortError'?'The connection was interrupted. Tap Retry to continue.':error.message;publish.textContent='Retry';}}
  finally{busy=false;if(!closed){publish.disabled=!file;choose.disabled=false;caption.disabled=false;}}
 };
 return {close:()=>dialog.close()};
}
