export function homeVideoAspect(width,height){
 const ratio=Number(width)/Number(height);return Number.isFinite(ratio)&&ratio>0?Math.max(2/3,ratio):2/3;
}
export async function trendingFeedEvents(client,limit,offset){
 const {data,error}=await client.rpc('social_trending_chart_v2',{p_limit:limit,p_offset:offset});
 return {error,data:Array.isArray(data)?data.map(row=>({...row,post_id:row.id,actor_id:row.author_id,event_type:'post',event_at:row.created_at,event_key:`trending:${row.id}`})):[]};
}
/** Matches the native two-post upward threshold. Pointer-only state, independent of media. */
export function createHomeChromePolicy(){
 let hidden=false,distance=0,upwardStart=null;
 return {get hidden(){return hidden;},show(){hidden=false;distance=0;upwardStart=null;return false;},
  move(delta,index){if(!Number.isFinite(delta)||!delta)return hidden;
   if(delta>0)upwardStart=null;else if(hidden&&upwardStart===null)upwardStart=index;
   if(Math.sign(delta)!==Math.sign(distance))distance=0;
   distance=Math.max(-12,Math.min(12,distance+delta));
   if(distance>=12)hidden=true;
   else if(distance<=-12&&(index<=1||(upwardStart!==null&&upwardStart-index>=2))){hidden=false;upwardStart=null;}
   return hidden;}
 };
}
/** Home is the mounted surface, including when a dialog owns the URL. */
export function homeSurfaceVisible(member,surface){return Boolean(member&&!member.hidden&&surface&&!surface.hidden);}
/** Never expose the first post's ordinary top padding while it is still on screen. */
export function homeChromeOffset(progress,height,scrollY){
 const size=Math.max(0,Number(height)||0),room=Math.max(0,Number(scrollY)||0);
 return -Math.min(size*Math.max(0,Math.min(1,Number(progress)||0)),room);
}
function chromeEase(value){
 if(value<=0)return 0;if(value>=1)return 1;
 let low=0,high=1,t=value;
 for(let i=0;i<12;i++){t=(low+high)/2;const x=3*(1-t)*(1-t)*t*.4+3*(1-t)*t*t*.2+t*t*t;if(x<value)low=t;else high=t;}
 return 3*(1-t)*t*t+t*t*t;
}
export function installHomeChrome({win=window,doc=document}={}){
 const tabs=doc.getElementById('home-feed-tabs'),feed=doc.getElementById('stream-feed');
 const surface=doc.getElementById('stream-surface'),member=doc.getElementById('member-view'),header=doc.querySelector('.mobile-header');
 if(!tabs||!feed||!surface||!member||!header)return null;
 const chrome=doc.createElement('div');chrome.className='home-feed-chrome';chrome.hidden=true;
 const tabHome=tabs.parentNode,tabNext=tabs.nextSibling;header.before(chrome);chrome.append(header,tabs);
 const policy=createHomeChromePolicy();let positions=[],frame=0,measureFrame=0,previous=win.scrollY,intentUntil=0,idle=0;
 let height=124,progress=0,target=0,animation=0,wasActive=false,lastOffset=null;
 const arrow=doc.createElement('button');arrow.type='button';arrow.className='home-return-top';arrow.setAttribute('aria-label','Back to top');arrow.hidden=true;
 arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';doc.body.append(arrow);
 const active=()=>homeSurfaceVisible(member,surface)&&!doc.documentElement.classList.contains('sauti-short-videos-open');
 function paint(){
  const offset=doc.documentElement.classList.contains('member-desktop')?0:homeChromeOffset(progress,height,win.scrollY);
  if(offset!==lastOffset){chrome.style.transform=`translate3d(0,${offset}px,0)`;lastOffset=offset;}
  const hidden=offset<=-height+.5;chrome.inert=hidden;chrome.setAttribute('aria-hidden',String(hidden));
 }
 function animate(hidden,{immediate=false}={}){
  const next=hidden?1:0;
  if(next===target&&!immediate){paint();return;}
  target=next;if(animation)win.cancelAnimationFrame(animation);animation=0;
  if(immediate||win.matchMedia?.('(prefers-reduced-motion: reduce)').matches){progress=target;paint();return;}
  const from=progress,start=win.performance.now(),duration=hidden?260:340;
  const step=now=>{const elapsed=Math.min(1,Math.max(0,(now-start)/duration));progress=from+(target-from)*chromeEase(elapsed);paint();animation=elapsed<1?win.requestAnimationFrame(step):0;};
  animation=win.requestAnimationFrame(step);
 }
 function measure(){measureFrame=0;
  const size=chrome.getBoundingClientRect().height;
  if(size>0&&Math.abs(size-height)>.5){height=size;doc.documentElement.style.setProperty('--home-chrome-height',`${height}px`);}
  positions=[...feed.querySelectorAll(':scope>.sauti-card')].map(card=>card.getBoundingClientRect().top+win.scrollY);paint();
 }
 function scheduleMeasure(){if(!measureFrame)measureFrame=win.requestAnimationFrame(measure);}
 function indexAt(y){let lo=0,hi=positions.length;while(lo<hi){const mid=(lo+hi)>>1;if(positions[mid]<=y+2)lo=mid+1;else hi=mid;}return Math.max(0,lo-1);}
 function apply(hidden,options){doc.documentElement.classList.toggle('home-chrome-hidden',hidden);animate(hidden,options);}
 function show(options){policy.show();apply(false,options);}
 function sync(){frame=0;const y=win.scrollY,delta=y-previous;previous=y;
  if(!active()){route();return;}
  if(doc.documentElement.classList.contains('member-desktop')){show({immediate:true});return;}
  const index=indexAt(y);
  if(y<=8)show();else if(Date.now()<=intentUntil&&!doc.documentElement.classList.contains('sauti-overlay-scroll-locked')&&!doc.querySelector('dialog[open]'))apply(policy.move(delta,index));
  paint();arrow.hidden=index<10;win.clearTimeout(idle);idle=win.setTimeout(()=>arrow.hidden=true,1000);
 }
 const scroll=()=>{if(!frame)frame=win.requestAnimationFrame(sync);};
 const intent=e=>{if(e.type==='keydown'&&(!['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(e.key)||e.target.closest?.('input,textarea,select,[contenteditable="true"]')))return;intentUntil=Date.now()+1800;};
 function route(){const visible=active();previous=win.scrollY;intentUntil=0;chrome.hidden=!visible;
  if(visible!==wasActive)show({immediate:true});
  wasActive=visible;paint();scheduleMeasure();arrow.hidden=true;
 }
 arrow.onclick=()=>{show();win.scrollTo({top:0,behavior:win.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});};
 const observer=new MutationObserver(scheduleMeasure);observer.observe(feed,{childList:true});
 const resize=new ResizeObserver(scheduleMeasure);resize.observe(feed);resize.observe(chrome);
 const visibility=new MutationObserver(route);for(const el of [member,surface])visibility.observe(el,{attributes:true,attributeFilter:['hidden']});
 let shorts=doc.documentElement.classList.contains('sauti-short-videos-open');
 const shortVisibility=new MutationObserver(()=>{const next=doc.documentElement.classList.contains('sauti-short-videos-open');if(next!==shorts){shorts=next;route();}});shortVisibility.observe(doc.documentElement,{attributes:true,attributeFilter:['class']});
 for(const type of ['wheel','touchstart','touchmove','keydown'])win.addEventListener(type,intent,{passive:true});
 for(const type of ['popstate','sautilink:routechange'])win.addEventListener(type,route);
 win.addEventListener('scroll',scroll,{passive:true});win.addEventListener('resize',scheduleMeasure);tabs.addEventListener('click',show);route();measure();
 return {show,destroy(){observer.disconnect();resize.disconnect();visibility.disconnect();shortVisibility.disconnect();arrow.remove();win.clearTimeout(idle);if(frame)win.cancelAnimationFrame(frame);if(measureFrame)win.cancelAnimationFrame(measureFrame);if(animation)win.cancelAnimationFrame(animation);win.removeEventListener('scroll',scroll);win.removeEventListener('resize',scheduleMeasure);tabs.removeEventListener('click',show);for(const type of ['wheel','touchstart','touchmove','keydown'])win.removeEventListener(type,intent);for(const type of ['popstate','sautilink:routechange'])win.removeEventListener(type,route);chrome.before(header);tabHome.insertBefore(tabs,tabNext?.parentNode===tabHome?tabNext:null);chrome.remove();doc.documentElement.style.removeProperty('--home-chrome-height');doc.documentElement.classList.remove('home-chrome-hidden');}};
}
