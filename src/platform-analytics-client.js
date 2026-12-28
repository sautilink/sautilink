/** Five-minute foreground observations only; never gates auth, navigation, media or rendering. */
export function installPlatformAnalytics(supabase){
 let owner=null,lastSent=0,sending=false;const key='sauti-web-visit-v1';let guest=null;
 const optedOut=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1';
 async function ping(){
  if(document.hidden||sending||optedOut()||Date.now()-lastSent<300000)return;
  sending=true;lastSent=Date.now();
  try{
   if(owner){await supabase.rpc('platform_activity_ping_v1',{p_platform:'web'});}
   else{
    const now=Date.now();try{guest=JSON.parse(sessionStorage.getItem(key)||'null')||guest;}catch{/* Keep the in-memory session. */}
    if(!guest||typeof guest.id!=='string'||now-guest.last>1800000)guest={id:crypto.randomUUID(),last:now};
    guest.last=now;try{sessionStorage.setItem(key,JSON.stringify(guest));}catch{/* In-memory session only. */}
    await fetch('/api/platform-visit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visit_id:guest.id}),credentials:'omit',keepalive:true});
   }
  }catch{/* Analytics failure must never become a product error. */}finally{sending=false;}
 }
 supabase.auth.getSession().then(({data})=>{owner=data.session?.user?.id||null;void ping();}).catch(()=>{});
 supabase.auth.onAuthStateChange((_event,session)=>{const next=session?.user?.id||null;if(next!==owner){owner=next;lastSent=0;setTimeout(ping,0);}});
 setInterval(()=>void ping(),300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void ping();});
}
