const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Account-only in-memory pointer snapshots. Explicit refresh rotates the seed, pagination never does. */
export function createRankedFeed(client){
 let owner=null,generation=0;const snapshots=new Map();
 function account(id){if(id===owner)return;owner=id;generation++;snapshots.clear();}
 function reset(mode){snapshots.delete(mode);}
 async function page({ownerId,mode,offset=0,limit=21,signal}){
  account(ownerId);if(!ownerId)return {data:[],error:new Error('Sign in to read your feed.')};
  if(!['for_you','following','short_videos'].includes(mode))return {data:[],error:new Error('Unsupported feed.')};
  const version=generation;let snapshot=snapshots.get(mode);
  if(!snapshot){snapshot={seed:crypto.randomUUID(),promise:null};snapshots.set(mode,snapshot);
   snapshot.promise=Promise.resolve(client.rpc('social_home_feed_ranked_v3',{p_mode:mode,p_limit:1000,p_offset:0,p_seed:snapshot.seed})).then(result=>{
    if(result.error)throw result.error;const seen=new Set();const rows=(Array.isArray(result.data)?result.data:[]).filter(row=>uuid.test(row.post_id)&&!seen.has(row.post_id)&&seen.add(row.post_id));snapshot.rows=rows;return rows;
   }).catch(error=>{if(snapshots.get(mode)===snapshot)snapshots.delete(mode);throw error;});
  }
  try{const rows=await snapshot.promise;if(version!==generation||owner!==ownerId||signal?.aborted||snapshots.get(mode)!==snapshot)throw new DOMException('Feed request superseded','AbortError');return {data:rows.slice(offset,offset+limit),error:null};}
  catch(error){return {data:null,error};}
 }
 return {page,reset,account,order(mode,ownerId){return ownerId===owner?snapshots.get(mode)?.rows?.map(row=>row.post_id)||null:null;},clear(){owner=null;generation++;snapshots.clear();}};
}
/** Only genuinely new, caller-visible IDs create the notice. Polling never loads media or changes ranking. */
export function installNewPosts({client,owner,mode,loaded,hydrate,prepend,authorized,root}){
 let generation=0,baseline=null,baselineOwner=null,pending=[],busy=false;
 const notice=document.createElement('button');notice.type='button';notice.className='new-posts-notice';notice.hidden=true;notice.textContent='↑ New Posts';root.append(notice);
 async function poll(){const id=owner(),feed=mode();if(!id||!authorized()||document.hidden||!['for_you','following'].includes(feed))return;
  const key=`${id}:${feed}`;if(key!==baselineOwner){generation++;baselineOwner=key;baseline=null;pending=[];notice.hidden=true;}
  const version=generation;try{const result=await client.rpc('social_home_new_posts_v1',{p_mode:feed});if(result.error||version!==generation||owner()!==id||mode()!==feed)return;
   const rows=(Array.isArray(result.data)?result.data:[]).filter(row=>uuid.test(row.post_id||row.id));
   const ids=rows.map(row=>row.post_id||row.id);if(baseline===null){baseline=new Set([...ids,...loaded()]);return;}
   const existing=new Set(loaded());pending=rows.filter(row=>!baseline.has(row.post_id||row.id)&&!existing.has(row.post_id||row.id));notice.hidden=!pending.length;
  }catch{/* Keep the reader's existing feed and retry on the next interval. */}
 }
 notice.onclick=async()=>{if(busy||!pending.length)return;busy=true;notice.disabled=true;notice.textContent='Loading new posts…';const version=generation,id=owner(),feed=mode();const batch=pending.slice();
  try{const rows=await hydrate(batch.map(row=>({...row,post_id:row.post_id||row.id,event_type:'post',event_key:row.post_id||row.id,event_at:row.created_at||row.event_at})));if(version!==generation||owner()!==id||mode()!==feed)return;
   if(!rows.length)throw new Error('Those posts are no longer available.');await prepend(rows);for(const row of batch)baseline.add(row.post_id||row.id);pending=pending.filter(row=>!baseline.has(row.post_id||row.id));notice.hidden=!pending.length;window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }catch{notice.textContent='Could not load new posts. Tap to retry.';}finally{busy=false;notice.disabled=false;if(notice.textContent==='Loading new posts…')notice.textContent='↑ New Posts';}
 };
 addEventListener('sautilink:home-feed-ready',poll);
 const timer=setInterval(poll,45000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void poll();});addEventListener('online',poll);void poll();return {poll,reset(){generation++;baseline=null;pending=[];notice.hidden=true;},destroy(){clearInterval(timer);removeEventListener('sautilink:home-feed-ready',poll);notice.remove();}};
}
