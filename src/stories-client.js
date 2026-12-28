const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validStoryId(id){return UUID.test(String(id||''));}
export function storyReplyBody(id,message){if(!validStoryId(id)||!message.trim()||Array.from(message.trim()).length>500)throw Error('Use 1–500 characters for your reply.');return `Replied to your story\nhttps://sautilink.com/stories/${id}\n\n${message.trim()}`;}
export function parseStoryReply(body){const match=/^Replied to your story\nhttps:\/\/sautilink\.com\/stories\/([0-9a-f-]{36})\n\n([\s\S]+)$/i.exec(String(body||''));return match&&validStoryId(match[1])?{id:match[1],message:match[2]}:null;}
export function activeStory(story,now=Date.now()){return validStoryId(story?.id)&&validStoryId(story.owner_id)&&['image','video'].includes(story.media_kind)&&Number.isFinite(Date.parse(story.expires_at))&&Date.parse(story.expires_at)>now;}
export function safeStoryPlayback(value,id,origin,now=Date.now()){
 if(!validStoryId(id)||value?.type!=='hls')return null;
 try{const url=new URL(value.url,origin),expiry=Date.parse(value.expires_at);if(url.origin!==origin||url.protocol!=='https:'||url.username||url.password||url.hash||!new RegExp(`^/api/stories/${id}/hls/[A-Za-z0-9_-]{1,4096}$`,'i').test(url.pathname)||url.searchParams.getAll('c').length!==1||[...url.searchParams.keys()].some(k=>k!=='c')||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('c'))||!Number.isFinite(expiry)||expiry<=now||expiry>now+305000)return null;return {...value,url:url.href,expiry};}catch{return null;}
}
export function createStoriesClient({client,owner,fetcher=fetch,now=Date.now,origin=()=>location.origin}){
 let account=null,generation=0,feed=null,feedAt=0,pending=null;const assets=new Map(),descriptors=new Map(),pendingImages=new Map(),pendingPlayback=new Map();let bytes=0;
 function clear(){generation++;feed=null;feedAt=0;pending=null;for(const value of assets.values())URL.revokeObjectURL(value.url);assets.clear();descriptors.clear();pendingImages.clear();pendingPlayback.clear();bytes=0;}
 function identity(){const id=owner();if(id!==account){clear();account=id;}if(!id)throw Error('Sign in to use Stories.');return id;}
 async function authorization(expected=identity()){const {data,error}=await client.auth.getSession();if(error||data.session?.user?.id!==expected||owner()!==expected)throw Error('Your account changed. Please try again.');return `Bearer ${data.session.access_token}`;}
 async function response(path,options={}){
  if(!/^\/api\/stories(?:\/[a-zA-Z0-9_/?=&.-]*)?$/.test(path)||path.includes('..')||path.includes('//'))throw Error('This story address is invalid.');
  const id=identity(),version=generation,headers=await authorization(id),result=await fetcher(path,{...options,headers:{Authorization:headers,...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},cache:'no-store',credentials:'same-origin',redirect:'error',signal:options.signal||AbortSignal.timeout(20000)});
  if(owner()!==id||version!==generation){await result.body?.cancel();throw new DOMException('Account changed','AbortError');}return result;
 }
 async function request(path,options={}){const result=await response(path,{...options,body:options.body?JSON.stringify(options.body):undefined});let value;try{value=await result.json();}catch{throw Error('Stories could not be loaded. Please try again.');}if(!result.ok||!value.ok)throw Object.assign(Error(value.error?.message||'This story is unavailable.'),{status:result.status});return value.data;}
 async function loadFeed({refresh=false}={}){const id=identity();if(!refresh&&feed&&now()-feedAt<30000)return feed;if(pending)return pending;
  const version=generation;pending=request('/api/stories').then(data=>{if(version!==generation||owner()!==id)throw new DOMException('Account changed','AbortError');feed={...data,groups:(data.groups||[]).map(group=>({...group,stories:(group.stories||[]).filter(story=>activeStory(story,now())&&story.owner_id===group.author?.id)})).filter(group=>group.stories.length)};feedAt=now();return feed;}).finally(()=>{if(version===generation)pending=null;});return pending;
 }
 async function readImage(story){const id=identity();const cached=assets.get(story.id);if(cached&&cached.expiry>now()){assets.delete(story.id);assets.set(story.id,cached);return cached.url;}if(!activeStory(story,now())||story.media_kind!=='image')throw Error('This story is no longer available.');
  const version=generation,result=await response(`/api/stories/${story.id}/media`);if(!result.ok)throw Error('This photo could not be loaded. Please try again.');
  if(!/^image\/(jpeg|png|webp)/i.test(result.headers.get('content-type')||'')||Number(result.headers.get('content-length'))>8*1024*1024){await result.body?.cancel();throw Error('This photo is unavailable.');}
  const reader=result.body.getReader(),parts=[];let size=0;while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>8*1024*1024||version!==generation||owner()!==id){await reader.cancel();throw Error('This photo is unavailable.');}parts.push(value);}
  if(version!==generation||owner()!==id||!activeStory(story,now()))throw Error('This story is no longer available.');
  const blob=new Blob(parts,{type:result.headers.get('content-type')}),url=URL.createObjectURL(blob);const previous=assets.get(story.id);if(previous){bytes-=previous.bytes;URL.revokeObjectURL(previous.url);}assets.set(story.id,{url,bytes:size,expiry:Date.parse(story.expires_at)});bytes+=size;
  while(assets.size>16||bytes>48*1024*1024){const [key,item]=assets.entries().next().value;assets.delete(key);bytes-=item.bytes;URL.revokeObjectURL(item.url);}return url;
 }
 async function readPlayback(story){identity();if(!activeStory(story,now()))throw Error('This story is no longer available.');const cached=descriptors.get(story.id);if(cached?.expiry>now()+15000)return cached;
  const version=generation,value=safeStoryPlayback(await request(`/api/stories/${story.id}/playback`),story.id,origin(),now());if(!value||version!==generation)throw Error('This video could not be prepared. Please try again.');descriptors.set(story.id,value);while(descriptors.size>12)descriptors.delete(descriptors.keys().next().value);return value;
 }
 function image(story){const id=identity(),key=id+':'+story.id;if(pendingImages.has(key))return pendingImages.get(key);const job=readImage(story).finally(()=>{if(pendingImages.get(key)===job)pendingImages.delete(key);});pendingImages.set(key,job);return job;}
 function playback(story){const id=identity(),key=id+':'+story.id;if(pendingPlayback.has(key))return pendingPlayback.get(key);const job=readPlayback(story).finally(()=>{if(pendingPlayback.get(key)===job)pendingPlayback.delete(key);});pendingPlayback.set(key,job);return job;}
 return {request,response,authorization,feed:loadFeed,image,playback,clear,account:identity,forgetFeed(){feedAt=0;feed=null;},async one(id){if(!validStoryId(id))throw Error('This story address is invalid.');const data=await request(`/api/stories/${id}`);if(!activeStory(data.story,now())||data.story.owner_id!==data.author?.id)throw Error('This story is no longer available.');return data;}};
}
