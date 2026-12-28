import {memberIcon} from './member61-icons.js';
export function setSoundControlIcon(control,muted,{needsPlay=false}={}){
 if(!control)return;const state=needsPlay?'play':muted?'muted':'audible';if(control.dataset.soundState===state)return;control.dataset.soundState=state;control.replaceChildren(memberIcon(needsPlay?'play':muted?'volume-off':'volume-high'));
 control.setAttribute('aria-label',needsPlay?'Play sound':muted?'Unmute':'Mute');control.setAttribute('aria-pressed',String(!muted));
}
/** Ten seconds of actual playback, retained across pauses and repeat playback. */
export function createSoundControlClock(control,{now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let elapsed=0,started=null,timer=null;
 const remaining=()=>Math.max(0,10000-elapsed-(started===null?0:now()-started));
 function pause(){if(started!==null){elapsed+=Math.max(0,now()-started);started=null;}if(timer!==null)clearTimer(timer);timer=null;}
 function start(){if(started!==null||remaining()<=0)return;started=now();timer=setTimer(()=>{pause();control.classList.add('sound-control-expired');control.setAttribute('aria-hidden','true');control.tabIndex=-1;},remaining());timer?.unref?.();}
 return {start,pause,remaining,destroy:pause};
}
export function mountVideoSoundControl(video,control){
 const clock=createSoundControlClock(control);video.addEventListener('playing',clock.start);for(const event of ['pause','waiting','ended','emptied'])video.addEventListener(event,clock.pause);
 if(!video.paused&&video.readyState>=2)clock.start();return clock;
}
