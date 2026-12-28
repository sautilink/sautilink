import {audioClipUrl} from './social-presentation.js';
import {memberIcon} from './member61-icons.js';
const MB=1024*1024,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function downloadFrame(width,height){
 if(!(width>0&&height>0))throw Error('This video has no readable dimensions.');
 const scale=Math.min(1,1920/Math.max(width,height));
 return {width:Math.max(2,Math.floor(width*scale/2)*2),height:Math.max(2,Math.floor(height*scale/2)*2)};
}
export function downloadMotion(seconds,duration){
 const hold=Math.min(8,Math.max(.001,duration/2)),phase=Math.max(0,seconds)%hold,fade=Math.min(.22,hold/5);
 const edge=Math.max(0,Math.min(1,phase/fade,(hold-phase)/fade)),eased=edge*edge*(3-2*edge);
 return {right:Math.floor(Math.max(0,seconds)/hold)%2===1,alpha:.92*eased,scale:.96+.04*eased+.008*Math.sin(seconds/.9),drift:.003*Math.sin(seconds/.7)};
}
export async function boundedExportBlob(response,maxBytes,signal){
 if(!response.ok||Number(response.headers.get('content-length'))>maxBytes)throw Error('This video is unavailable for download.');
 const reader=response.body.getReader(),parts=[];let size=0;
 try{while(true){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('Use the SautiLink app to save this larger video.');}parts.push(value);}}
 finally{reader.releaseLock();}
 if(!size)throw Error('This video is empty.');return new Blob(parts,{type:response.headers.get('content-type')||'application/octet-stream'});
}
const node=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
const loadImage=async path=>{const image=new Image();image.src=path;await image.decode();return image;};
function readyMedia(media,signal){
 return new Promise((resolve,reject)=>{
  const finish=error=>{clearTimeout(timer);media.removeEventListener('loadeddata',ready);media.removeEventListener('error',fail);signal.removeEventListener('abort',abort);error?reject(error):resolve(media);};
  const ready=()=>finish(),fail=()=>finish(Error('This video could not be prepared.')),abort=()=>finish(signal.reason||Error('Download cancelled.'));
  const timer=setTimeout(()=>finish(Error('This video took too long to prepare. Try again.')),30000);
  media.addEventListener('loadeddata',ready,{once:true});media.addEventListener('error',fail,{once:true});signal.addEventListener('abort',abort,{once:true});
  if(signal.aborted)abort();else if(media.readyState>=2)ready();else media.load();
 });
}
function paintFitted(context,video,width,height,fill=false){
 const scale=(fill?Math.max:Math.min)(width/video.videoWidth,height/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale;
 context.fillStyle='#000';context.fillRect(0,0,width,height);context.drawImage(video,(width-w)/2,(height-h)/2,w,h);
}
function watermark(context,frame,logo,wordmark,username){
 const base=Math.max(12,Math.min(frame.width*.20,frame.height*.30)),pad=Math.max(2,base*.025),mark=document.createElement('canvas');
 let font=base*.125;context.font=`${font}px Inter,sans-serif`;
 const width=Math.max(2,Math.round(Math.min(frame.width*.32,Math.max(base,context.measureText('@'+username).width+pad*4))));
 while(context.measureText('@'+username).width>width-pad*4&&font>4){font-=.5;context.font=`${font}px Inter,sans-serif`;}
 const lw=base*.49,lh=lw*315/656,ww=base*.88,wh=ww*89/437;
 mark.width=width;mark.height=Math.max(2,Math.round(pad*5+lh+wh+font*1.2));
 const ctx=mark.getContext('2d');ctx.drawImage(logo,(width-lw)/2,pad,lw,lh);ctx.drawImage(wordmark,(width-ww)/2,pad*2+lh,ww,wh);
 ctx.fillStyle='#fff';ctx.font=`${font}px Inter,sans-serif`;ctx.textAlign='center';ctx.textBaseline='top';ctx.fillText('@'+username,width/2,pad*3+lh+wh);return mark;
}
/** Local export of the authorized source; never substitutes an unprocessed file on failure. */
export function createShortVideoDownloader({client,owner}){
 let busy=false;
 return async function download({mediaId,postId,username,audioSelection}){
  if(busy)return;const identity=owner();if(!identity||!UUID.test(mediaId)||!UUID.test(postId)||!/^[a-z0-9][a-z0-9._]{2,29}$/i.test(username))return;
  const dialog=node('dialog');dialog.className='sauti-glass short-download-dialog';dialog.setAttribute('aria-label','Download video');
  const title=node('h2','Download video'),message=node('p','Preparing video…'),progress=node('progress'),cancel=node('button','Cancel');progress.max=100;progress.value=0;cancel.type='button';dialog.append(title,message,progress,cancel);document.body.append(dialog);dialog.showModal();
  const controller=new AbortController(),signal=controller.signal,urls=[],media=[],tracks=[],sources=[];let audioContext=null,recorder=null,output=null,wake=null;
  const stop=()=>{if(recorder?.state&&recorder.state!=='inactive')try{recorder.stop();}catch{}for(const item of media)item.pause();for(const track of tracks)track.stop();};
  signal.addEventListener('abort',stop,{once:true});
  const abort=()=>controller.abort(Error('Download cancelled.'));
  cancel.onclick=()=>{abort();dialog.close();};dialog.addEventListener('cancel',abort);dialog.addEventListener('close',abort);
  const account=()=>{if(owner()!==identity)abort();},visibility=()=>{if(document.hidden){controller.abort(Error('Keep this page open while preparing the video.'));}};
  window.addEventListener('sautilink:member-account',account);document.addEventListener('visibilitychange',visibility);
  busy=true;
  try{
   const mime=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4'].find(type=>globalThis.MediaRecorder?.isTypeSupported(type));
   if(!mime||!HTMLCanvasElement.prototype.captureStream)throw Error('Use the SautiLink Android app to save this video. This browser cannot prepare an MP4 download.');
   const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)throw Error('Use the SautiLink app to save this video.');
   audioContext=new AudioContext();await audioContext.resume();
   const {data,error}=await client.auth.getSession();if(error||data.session?.user?.id!==identity||owner()!==identity)throw Error('Your session changed. Please try again.');
   const sourceResponse=await fetch(`/api/sauti-media/${mediaId}/download`,{headers:{Authorization:`Bearer ${data.session.access_token}`},credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(120000)])});
   const source=await boundedExportBlob(sourceResponse,128*MB,signal);if(!/^video\/mp4(?:;|$)/i.test(source.type))throw Error('This video is unavailable for download.');
   const primary=document.createElement('video'),outro=document.createElement('video');media.push(primary,outro);
   for(const item of media){item.preload='auto';item.playsInline=true;item.volume=1;}
   primary.src=URL.createObjectURL(source);urls.push(primary.src);outro.src='/app/assets/sautilink-download-outro.mp4';
   const [,,,logo,wordmark]=await Promise.all([readyMedia(primary,signal),readyMedia(outro,signal),document.fonts?.ready,loadImage('/app/assets/download-logo.png'),loadImage('/app/assets/download-wordmark.png')]);
   signal.throwIfAborted();if(!Number.isFinite(primary.duration)||primary.duration<=0||primary.duration>3600||!Number.isFinite(outro.duration)||outro.duration<=0)throw Error('This video could not be prepared.');
   const frame=downloadFrame(primary.videoWidth,primary.videoHeight),canvas=document.createElement('canvas');canvas.width=frame.width;canvas.height=frame.height;
   const context=canvas.getContext('2d',{alpha:false}),mark=watermark(context,frame,logo,wordmark,username),stream=canvas.captureStream(30),destination=audioContext.createMediaStreamDestination();
   stream.addTrack(destination.stream.getAudioTracks()[0]);tracks.push(...stream.getTracks());
   function connect(element,gain=1){const source=audioContext.createMediaElementSource(element),level=audioContext.createGain();level.gain.value=Number.isFinite(gain)?Math.max(0,Math.min(1,gain)):1;source.connect(level).connect(destination);sources.push(source,level);}
   connect(primary,audioSelection?.originalVolume??1);connect(outro);
   let music=null;const clip=audioClipUrl(audioSelection);
   if(clip&&(audioSelection.musicVolume??1)>0){
    const response=await fetch(clip,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])});
    const blob=await boundedExportBlob(response,16*MB,signal);if(!/^audio\//.test(blob.type))throw Error('The soundtrack could not be prepared. Try again.');
    music=document.createElement('audio');music.src=URL.createObjectURL(blob);urls.push(music.src);music.loop=true;media.push(music);await readyMedia(music,signal);connect(music,audioSelection.musicVolume??1);
   }
   signal.throwIfAborted();if(owner()!==identity)throw Error('Your session changed.');
   wake=await navigator.wakeLock?.request('screen').catch(()=>null);
   message.textContent='Preparing video. Keep this page open.';progress.value=5;
   recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Math.min(8000000,Math.max(2000000,frame.width*frame.height*4)),audioBitsPerSecond:128000});
   if(!/^video\/mp4/.test(recorder.mimeType))throw Error('This browser cannot prepare an MP4 download.');
   const chunks=[];let bytes=0,recordingError=null;
   const stopped=new Promise((resolve,reject)=>{recorder.ondataavailable=event=>{if(event.data.size){bytes+=event.data.size;if(bytes>256*MB){recordingError=Error('Use the SautiLink app to save this larger video.');abort();return;}chunks.push(event.data);}};recorder.onstop=()=>recordingError?reject(recordingError):resolve();recorder.onerror=event=>{recordingError=event.error||Error('The video could not be prepared.');abort();};});stopped.catch(()=>{});
   const playPart=async(video,branded)=>{
    signal.throwIfAborted();let animation,timeout,lastProgress=performance.now(),lastTime=-1;
    const part=new Promise((resolve,reject)=>{
     function finish(error){cancelAnimationFrame(animation);clearInterval(timeout);video.removeEventListener('ended',ended);video.removeEventListener('error',failed);signal.removeEventListener('abort',cancelled);error?reject(error):resolve();}
     const ended=()=>finish(),failed=()=>finish(Error('The video could not be prepared.')),cancelled=()=>finish(signal.reason);
     const draw=()=>{try{signal.throwIfAborted();paintFitted(context,video,frame.width,frame.height,!branded&&frame.width/frame.height>=.4&&frame.width/frame.height<=2.4);
       if(branded){const motion=downloadMotion(video.currentTime,video.duration),w=mark.width*motion.scale,h=mark.height*motion.scale;context.globalAlpha=motion.alpha;context.drawImage(mark,motion.right?frame.width*.965-w:frame.width*.035,(motion.right?frame.height*.94-h:frame.height*.06)+motion.drift*frame.height,w,h);context.globalAlpha=1;}
       if(video.currentTime!==lastTime){lastTime=video.currentTime;lastProgress=performance.now();}progress.value=5+90*((branded?video.currentTime:primary.duration+video.currentTime)/(primary.duration+outro.duration));animation=requestAnimationFrame(draw);
      }catch(error){finish(error);}};
     video.addEventListener('ended',ended,{once:true});video.addEventListener('error',failed,{once:true});signal.addEventListener('abort',cancelled,{once:true});
     timeout=setInterval(()=>{if(performance.now()-lastProgress>30000)finish(Error('Video preparation stopped. Try again.'));},1000);draw();
     void video.play().catch(error=>finish(error));
    });await part;
   };
   paintFitted(context,primary,frame.width,frame.height);recorder.start(1000);if(music)await music.play();await playPart(primary,true);music?.pause();await playPart(outro,false);recorder.stop();await stopped;signal.throwIfAborted();
   output=new Blob(chunks,{type:recorder.mimeType});if(!output.size)throw Error('The video could not be prepared.');
   const outputUrl=URL.createObjectURL(output);urls.push(outputUrl);const check=document.createElement('video');check.preload='auto';check.src=outputUrl;media.push(check);await readyMedia(check,signal);
   if(check.videoWidth!==frame.width||check.videoHeight!==frame.height||Math.abs(check.duration-primary.duration-outro.duration)>1.5)throw Error('Video preparation could not be verified. Please try again.');
   stop();await audioContext.close();audioContext=null;await wake?.release();wake=null;document.removeEventListener('visibilitychange',visibility);
   progress.value=100;message.textContent='Your video is ready.';cancel.textContent='Close';
   const save=node('button','Save video');save.type='button';save.prepend(memberIcon('download'));save.onclick=()=>{if(owner()!==identity)return;const link=node('a');link.href=outputUrl;link.download=`SautiLink-${postId}.mp4`;link.click();};dialog.insertBefore(save,cancel);
   await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
  }catch(error){if(dialog.open){message.textContent=error.message||'Could not prepare this video. Please try again.';progress.hidden=true;cancel.textContent='Close';await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));}}
  finally{busy=false;controller.abort();if(recorder?.state!=='inactive')try{recorder?.stop();}catch{}for(const item of media){item.pause();item.removeAttribute('src');item.load();}for(const source of sources)source.disconnect();for(const track of tracks)track.stop();await audioContext?.close().catch(()=>{});await wake?.release().catch(()=>{});for(const url of urls)URL.revokeObjectURL(url);window.removeEventListener('sautilink:member-account',account);document.removeEventListener('visibilitychange',visibility);dialog.remove();}
 };
}
