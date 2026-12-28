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
export function installHomeChrome({win=window,doc=document}={}){
 const tabs=doc.getElementById('home-feed-tabs'),feed=doc.getElementById('stream-feed');
 const surface=doc.getElementById('stream-surface'),member=doc.getElementById('member-view');
 if(!tabs||!feed||!surface||!member)return null;
 const policy=createHomeChromePolicy();let positions=[],cards=[],frame=0,measureFrame=0,previous=win.scrollY,intentUntil=0,idle=0;
 const arrow=doc.createElement('button');arrow.type='button';arrow.className='home-return-top';arrow.setAttribute('aria-label','Back to top');arrow.hidden=true;
 arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';doc.body.append(arrow);
 const active=()=>!member.hidden&&!surface.hidden&&/^\/(?:home|app)\/?$/.test(win.location.pathname)&&!doc.documentElement.classList.contains('sauti-short-videos-open');
 function measure(){measureFrame=0;cards=[...feed.querySelectorAll(':scope>.sauti-card')];positions=cards.map(card=>card.getBoundingClientRect().top+win.scrollY);}
 function scheduleMeasure(){if(!measureFrame)measureFrame=win.requestAnimationFrame(measure);}
 function indexAt(y){let lo=0,hi=positions.length;while(lo<hi){const mid=(lo+hi)>>1;if(positions[mid]<=y+2)lo=mid+1;else hi=mid;}return Math.max(0,lo-1);}
 function apply(hidden){doc.documentElement.classList.toggle('home-chrome-hidden',hidden);tabs.inert=hidden;const header=doc.querySelector('.mobile-header');if(header)header.inert=hidden;}
 function show(){policy.show();apply(false);}
 function sync(){frame=0;const y=win.scrollY,delta=y-previous;previous=y;
  if(!active()){show();arrow.hidden=true;return;}
  const index=indexAt(y);
  if(y<=8)show();else if(Date.now()<=intentUntil&&!doc.querySelector('dialog[open]'))apply(policy.move(delta,index));
  arrow.hidden=index<10;win.clearTimeout(idle);idle=win.setTimeout(()=>arrow.hidden=true,1000);
 }
 const scroll=()=>{if(!frame)frame=win.requestAnimationFrame(sync);};
 const intent=e=>{if(e.type==='keydown'&&(!['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(e.key)||e.target.closest?.('input,textarea,select,[contenteditable="true"]')))return;intentUntil=Date.now()+1800;};
 const route=()=>{previous=win.scrollY;intentUntil=0;show();scheduleMeasure();arrow.hidden=true;};
 arrow.onclick=()=>{show();win.scrollTo({top:0,behavior:win.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});};
 const observer=new MutationObserver(scheduleMeasure);observer.observe(feed,{childList:true});
 const resize=new ResizeObserver(scheduleMeasure);resize.observe(feed);
 const visibility=new MutationObserver(route);for(const el of [member,surface])visibility.observe(el,{attributes:true,attributeFilter:['hidden']});
 for(const type of ['wheel','touchstart','touchmove','keydown'])win.addEventListener(type,intent,{passive:true});
 for(const type of ['popstate','sautilink:routechange'])win.addEventListener(type,route);
 win.addEventListener('scroll',scroll,{passive:true});win.addEventListener('resize',scheduleMeasure);tabs.addEventListener('click',show);measure();
 return {show,destroy(){observer.disconnect();resize.disconnect();visibility.disconnect();arrow.remove();win.clearTimeout(idle);if(frame)win.cancelAnimationFrame(frame);if(measureFrame)win.cancelAnimationFrame(measureFrame);win.removeEventListener('scroll',scroll);win.removeEventListener('resize',scheduleMeasure);tabs.removeEventListener('click',show);for(const type of ['wheel','touchstart','touchmove','keydown'])win.removeEventListener(type,intent);for(const type of ['popstate','sautilink:routechange'])win.removeEventListener(type,route);show();}};
}
