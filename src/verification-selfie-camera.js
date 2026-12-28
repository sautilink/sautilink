import {memberIcon} from './member61-icons.js';
export function captureVerificationSelfie({owner,onReady}){
 const identity=owner(),dialog=document.createElement('dialog');dialog.className='sauti-glass verification-camera-dialog';
 const title=document.createElement('h2');title.textContent='Video selfie';const note=document.createElement('p');note.textContent='Keep your face inside the frame. Recording ends automatically after 5 seconds.';
 const frame=document.createElement('div');frame.className='verification-camera-frame';const video=document.createElement('video');video.muted=true;video.autoplay=true;video.playsInline=true;frame.append(video);
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 100 150');svg.setAttribute('preserveAspectRatio','none');svg.classList.add('selfie-progress');
 const defs=document.createElementNS(ns,'defs'),gradient=document.createElementNS(ns,'linearGradient');gradient.id='selfie-record-gradient';
 for(const [offset,color]of [['0%','#fd3b45'],['100%','#fe682c']]){const stop=document.createElementNS(ns,'stop');stop.setAttribute('offset',offset);stop.setAttribute('stop-color',color);gradient.append(stop);}defs.append(gradient);
 const border=document.createElementNS(ns,'rect');for(const [key,value]of Object.entries({x:'1',y:'1',width:'98',height:'148',rx:'9',fill:'none',stroke:'url(#selfie-record-gradient)','stroke-width':'2',pathLength:'1','stroke-dasharray':'1','stroke-dashoffset':'1'}))border.setAttribute(key,value);svg.append(defs,border);frame.append(svg);
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Use your front camera. Your recording stays private.';
 const actions=document.createElement('footer'),record=document.createElement('button'),upload=document.createElement('button'),cancel=document.createElement('button');
 for(const b of [record,upload,cancel])b.type='button';record.append(memberIcon('camera-0-1'),document.createTextNode('Record'));upload.textContent='Upload';upload.hidden=true;cancel.textContent='Cancel';actions.append(cancel,record,upload);
 dialog.append(title,note,frame,status,actions);document.body.append(dialog);dialog.showModal();
 let stream=null,recorder=null,blob=null,url=null,timer=null,animation=null,started=0,discard=false,closed=false,busy=false;
 const stopTracks=()=>{for(const track of stream?.getTracks()||[])track.stop();stream=null;};
 const stop=()=>{clearTimeout(timer);if(recorder&&recorder.state!=='inactive')recorder.stop();stopTracks();};
 function cleanup(){closed=true;discard=true;stop();animation?.cancel();if(url)URL.revokeObjectURL(url);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',pagehide);dialog.remove();}
 function hidden(){if(document.hidden&&recorder?.state==='recording'){discard=true;stop();status.textContent='Recording was interrupted. Please retry.';}}
 function pagehide(){dialog.close();}
 document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',pagehide,{once:true});dialog.addEventListener('close',cleanup,{once:true});cancel.onclick=()=>dialog.close();
 record.onclick=async()=>{
  if(busy)return;busy=true;discard=false;blob=null;upload.hidden=true;record.disabled=true;record.textContent='Starting camera…';
  try{
   if(owner()!==identity)throw Error('Your account changed. Close and try again.');
   const mime=['video/mp4;codecs=avc1.424028,mp4a.40.2','video/mp4'].find(type=>globalThis.MediaRecorder?.isTypeSupported(type));
   if(!mime)throw Error('This browser cannot record the required video format. Please use the SautiLink app or a current browser with MP4 camera recording.');
   stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:720},height:{ideal:1280},frameRate:{ideal:24,max:30}},audio:true});
   if(closed||owner()!==identity){stopTracks();return;}
   if(url){URL.revokeObjectURL(url);url=null;}video.removeAttribute('src');video.srcObject=stream;await video.play();
   const chunks=[];recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2000000,audioBitsPerSecond:64000});
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recorder.onerror=()=>{discard=true;stop();status.textContent='Recording was interrupted. Please retry.';};
   recorder.onstop=()=>{
    clearTimeout(timer);stopTracks();animation?.finish();record.disabled=false;record.textContent='Retry';busy=false;
    if(closed)return;if(discard||owner()!==identity||performance.now()-started>5000){status.textContent='Recording was interrupted. Please retry.';return;}
    blob=new Blob(chunks,{type:'video/mp4'});if(!blob.size||blob.size>25*1024*1024){blob=null;status.textContent='Please record your video selfie again.';return;}
    video.srcObject=null;url=URL.createObjectURL(blob);video.src=url;video.loop=true;void video.play().catch(()=>{});upload.hidden=false;status.textContent='Ready. Upload your video selfie or retry.';
   };
   started=performance.now();recorder.start(250);status.textContent='Recording…';record.textContent='Recording…';
   animation=border.animate([{strokeDashoffset:'1'},{strokeDashoffset:'0'}],{duration:4900,fill:'forwards',easing:'linear'});
   timer=setTimeout(stop,4900);
  }catch(error){stopTracks();busy=false;record.disabled=false;record.textContent='Retry';if(!closed)status.textContent=error.name==='NotAllowedError'?'Camera and microphone access are needed to record a video selfie.':error.message;}
 };
 upload.onclick=()=>{if(!blob||owner()!==identity)return;const result={blob,key:crypto.randomUUID(),uploadUrl:null};onReady(result);dialog.close();};
 return {close:()=>dialog.close()};
}
