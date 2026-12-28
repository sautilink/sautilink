const HANDLE=/^[a-z0-9][a-z0-9._]{2,29}$/;
/** Private, account-scoped memory. Original image bytes and immutable version keys are retained. */
export function createProfileMediaCache({client,owner,fetcher=fetch,now=Date.now}){
 const entries=new Map(),pending=new Map(),jobs=new Set(),queue=[];let identity=null,generation=0,bytes=0,running=0;
 function clear(){generation++;for(const job of jobs)job.abort();jobs.clear();for(const entry of entries.values())if(entry.url)URL.revokeObjectURL(entry.url);entries.clear();pending.clear();for(const task of queue)task.reject(new DOMException('Account changed','AbortError'));queue.length=0;bytes=0;}
 function account(){const value=owner()||null;if(value!==identity){clear();identity=value;}return value;}
 const cacheKey=(username,slot,version)=>`${username}:${slot}:${version||'current'}`;
 function peek(username,slot,version){account();const entry=entries.get(cacheKey(username,slot,version));return entry?.expires>now()?entry.url:undefined;}
 function trim(){for(const [key,entry]of entries)if(entry.expires<=now()){entries.delete(key);bytes-=entry.bytes;if(entry.url)URL.revokeObjectURL(entry.url);}while(entries.size>128||bytes>32*1024*1024){const [key,entry]=entries.entries().next().value;entries.delete(key);bytes-=entry.bytes;if(entry.url)URL.revokeObjectURL(entry.url);}}
 function pump(){while(running<3&&queue.length){const task=queue.shift();running++;Promise.resolve().then(task.run).then(task.resolve,task.reject).finally(()=>{running--;pump();});}}
 async function read(username,slot,version){const expected=account(),epoch=generation,controller=new AbortController();jobs.add(controller);
  try{const {data,error}=await client.auth.getSession();if(error||generation!==epoch||owner()!==expected||((data.session?.user?.id||null)!==expected))throw new DOMException('Account changed','AbortError');
   const path=new URL(`/api/profile-media/${username}/${slot}`,globalThis.location?.origin||'https://sautilink.com');if(version)path.searchParams.set('v',version);
   const response=await fetcher(path.pathname+path.search,{headers:data.session?.access_token?{Authorization:`Bearer ${data.session.access_token}`}:{},cache:'no-store',credentials:'same-origin',redirect:'error',priority:'low',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
   if(generation!==epoch||owner()!==expected){await response.body?.cancel();throw new DOMException('Account changed','AbortError');}
   const key=cacheKey(username,slot,version);if(response.status===404){await response.body?.cancel();entries.set(key,{url:null,bytes:0,expires:now()+30000});return null;}if(!response.ok)throw Error('Profile image is unavailable.');
   const type=(response.headers.get('Content-Type')||'').split(';')[0];const limit=slot==='avatar'?5*1024*1024:10*1024*1024;if(!['image/jpeg','image/png','image/webp'].includes(type)||Number(response.headers.get('Content-Length'))>limit){await response.body?.cancel();throw Error('Profile image is unavailable.');}
   const reader=response.body.getReader(),parts=[];let size=0;while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit||generation!==epoch||owner()!==expected){await reader.cancel();throw Error('Profile image is unavailable.');}parts.push(value);}
   if(generation!==epoch||owner()!==expected)throw new DOMException('Account changed','AbortError');const url=URL.createObjectURL(new Blob(parts,{type}));entries.set(key,{url,bytes:size,expires:now()+(version?1800000:60000)});bytes+=size;trim();return url;
  }finally{jobs.delete(controller);}
 }
 function get(username,slot,version=''){if(!HANDLE.test(username)||!['avatar','header'].includes(slot))return Promise.reject(Error('Invalid profile image.'));account();trim();const key=cacheKey(username,slot,version),entry=entries.get(key);if(entry&&entry.expires>now()){entries.delete(key);entries.set(key,entry);return Promise.resolve(entry.url);}if(pending.has(key))return pending.get(key);
  const epoch=generation,job=new Promise((resolve,reject)=>{queue.push({resolve,reject,run:()=>{if(epoch!==generation)throw new DOMException('Account changed','AbortError');return read(username,slot,version);}});pump();}).finally(()=>{if(pending.get(key)===job)pending.delete(key);});pending.set(key,job);return job;
 }
 function invalidate(username){for(const [key,entry]of entries)if(key.startsWith(username+':')){entries.delete(key);bytes-=entry.bytes;if(entry.url)URL.revokeObjectURL(entry.url);}}
 return {get,peek,clear,invalidate,snapshot:()=>({entries:entries.size,bytes,pending:pending.size,running})};
}
