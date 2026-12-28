const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function verificationTusLocation(raw,endpoint){
 try{const root=new URL(endpoint),url=new URL(raw,root);return url.protocol==='https:'&&url.origin===root.origin&&!url.username&&!url.password&&!url.hash&&url.pathname.startsWith('/storage/v1/upload/resumable/')?url.href:null;}catch{return null;}
}
/** A retry retains the exact private object and asks TUS for its confirmed offset. */
export async function uploadVerificationSelfie({client,owner,record,signal,progress=()=>{},fetcher=fetch}){
 if(!UUID.test(owner)||!UUID.test(record.key)||record.blob.type.split(';')[0]!=='video/mp4'||record.blob.size<1||record.blob.size>25*1024*1024)throw Error('Please record your video selfie again.');
 const root=new URL(client.supabaseUrl);if(root.protocol!=='https:')throw Error('A secure connection is required.');
 if(root.hostname.endsWith('.supabase.co')&&!root.hostname.endsWith('.storage.supabase.co'))root.hostname=root.hostname.replace(/\.supabase\.co$/,'.storage.supabase.co');
 const endpoint=new URL('/storage/v1/upload/resumable',root).href,path=`${owner}/${record.key}.mp4`;
 const overall=AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(180000)]);
 async function headers(){const {data,error}=await client.auth.getSession();if(error||data.session?.user?.id!==owner)throw Error('Your session changed. Sign in again before uploading.');return {Authorization:`Bearer ${data.session.access_token}`,apikey:client.supabaseKey,'Tus-Resumable':'1.0.0'};}
 async function request(url,init={}){if(overall.aborted)throw overall.reason;return fetcher(url,{...init,headers:{...await headers(),...init.headers},signal:AbortSignal.any([overall,AbortSignal.timeout(90000)]),cache:'no-store',credentials:'omit',redirect:'error'});}
 async function exists(){const response=await request(new URL('/storage/v1/object/authenticated/verification-selfies/'+path,root).href);if(!response.ok){await response.body?.cancel();return false;}
  const declared=Number(response.headers.get('content-length'));if(declared>25*1024*1024){await response.body?.cancel();return false;}
  let size=0;const chunks=[],reader=response.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>record.blob.size){await reader.cancel();return false;}chunks.push(value);}
  if(size!==record.blob.size)return false;const bytes=new Uint8Array(size);let at=0;for(const part of chunks){bytes.set(part,at);at+=part.length;}
  const [remote,local]=await Promise.all([crypto.subtle.digest('SHA-256',bytes),crypto.subtle.digest('SHA-256',await record.blob.arrayBuffer())]);
  return new Uint8Array(remote).every((v,i)=>v===new Uint8Array(local)[i]);
 }
 function check(response,accepted){if(accepted.includes(response.status))return;if([401,403].includes(response.status))throw Object.assign(Error('Your session could not upload this selfie. Sign in and retry.'),{terminal:true});if(response.status===413)throw Object.assign(Error('Please record your video selfie again.'),{terminal:true});throw Error('The connection was interrupted. Tap Upload to continue with this video.');}
 for(let attempt=0;attempt<3;attempt++)try{
  if(!record.uploadUrl){
   const metadata=Object.entries({bucketName:'verification-selfies',objectName:path,contentType:'video/mp4',cacheControl:'0'}).map(([k,v])=>`${k} ${btoa(v)}`).join(',');
   const response=await request(endpoint,{method:'POST',headers:{'Upload-Length':String(record.blob.size),'Upload-Metadata':metadata},body:new Uint8Array()});
   if([400,409].includes(response.status)&&await exists()){progress(1);return path;}check(response,[201]);
   record.uploadUrl=verificationTusLocation(response.headers.get('Location'),endpoint);if(!record.uploadUrl)throw Object.assign(Error('Could not start a secure selfie upload. Please retry.'),{terminal:true});
  }
  if(!verificationTusLocation(record.uploadUrl,endpoint))throw Object.assign(Error('Please record your video selfie again.'),{terminal:true});
  const head=await request(record.uploadUrl,{method:'HEAD'});
  if([404,410].includes(head.status)){if(await exists()){progress(1);return path;}record.uploadUrl=null;throw Error('The upload session expired. Please retry.');}check(head,[200,204]);
  let offset=Number(head.headers.get('Upload-Offset'));if(!Number.isSafeInteger(offset)||offset<0||offset>record.blob.size)throw Error('Could not confirm upload progress. Please retry.');
  while(offset<record.blob.size){
   const end=Math.min(offset+6*1024*1024,record.blob.size),response=await request(record.uploadUrl,{method:'PATCH',headers:{'Upload-Offset':String(offset),'Content-Type':'application/offset+octet-stream'},body:record.blob.slice(offset,end)});
   if(response.status===409&&await exists()){progress(1);return path;}check(response,[204]);
   if(Number(response.headers.get('Upload-Offset'))!==end)throw Error('Upload progress needs confirmation. Please retry.');offset=end;progress(Math.min(.99,offset/record.blob.size));
  }
  await headers();progress(1);return path;
 }catch(error){if(overall.aborted||error.terminal||attempt===2)throw error;await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,1000*(attempt+1));overall.addEventListener('abort',()=>{clearTimeout(timer);reject(overall.reason);},{once:true});});}
}
