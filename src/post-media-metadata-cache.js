const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Short-lived metadata only. Private bytes/capabilities keep their independent authorization. */
export function createPostMediaMetadataCache({owner,read,now=Date.now,ttl=60000,maxPosts=120}){
 let identity=null,generation=0,running=0;const records=new Map(),pending=new Map(),jobs=new Map(),queue=[];
 function pump(){while(running<2&&queue.length){const job=queue.shift();running++;Promise.resolve().then(job.run).then(job.resolve,job.reject).finally(()=>{running--;pump();});}}
 function schedule(run,background,ids){const job={run,background,ids};const promise=new Promise((resolve,reject)=>Object.assign(job,{resolve,reject}));for(const id of ids)jobs.set(id,job);if(background)queue.push(job);else queue.unshift(job);while(queue.filter(item=>item.background).length>4){const index=queue.findIndex(item=>item.background),old=queue.splice(index,1)[0];old.reject(Error('PREFETCH_SUPERSEDED'));}pump();return promise.finally(()=>{for(const id of ids)if(jobs.get(id)===job)jobs.delete(id);});}
 function account(){const id=owner();if(identity!==id){identity=id;generation++;records.clear();pending.clear();jobs.clear();for(const job of queue.splice(0))job.reject(Error('AUTH_CHANGED'));}return id;}
 async function get(postIds,{background=false}={}){
  const id=account(),epoch=generation,ids=[...new Set(postIds)].filter(value=>uuid.test(value)).slice(0,60);
  if(!id)return new Map();
  if(!background){for(const id of ids){const job=jobs.get(id),index=queue.indexOf(job);if(index>=0){job.background=false;queue.splice(index,1);queue.unshift(job);}}}
  const missing=ids.filter(key=>!pending.has(key)&&(!records.has(key)||now()-records.get(key).at>=ttl));
  if(missing.length){
   const request=schedule(()=>{if(account()!==id||generation!==epoch)throw Error('AUTH_CHANGED');return read(missing);},background,missing).then(rows=>{
    if(account()!==id||generation!==epoch)throw Error('AUTH_CHANGED');
    const map=new Map(missing.map(key=>[key,[]]));
    for(const row of rows||[]){const list=map.get(row.post_id);if(list&&list.length<10&&uuid.test(row.id))list.push(row);}
    for(const [key,rows] of map){records.delete(key);records.set(key,{at:now(),rows});}
    while(records.size>maxPosts)records.delete(records.keys().next().value);
   });
   for(const key of missing){const result=request.finally(()=>{if(pending.get(key)===result)pending.delete(key);});pending.set(key,result);result.catch(()=>{});}
  }
  await Promise.all(ids.map(key=>pending.get(key)));
  if(account()!==id||generation!==epoch)throw Error('AUTH_CHANGED');
  return new Map(ids.map(key=>[key,records.get(key)?.rows||[]]));
 }
 return {get,account,clear(){identity=null;generation++;records.clear();pending.clear();jobs.clear();for(const job of queue.splice(0))job.reject(Error('AUTH_CHANGED'));}};
}
