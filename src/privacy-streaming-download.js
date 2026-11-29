// Member-side verifier, synchronized with Staff Console streaming archive format v3.
// No write or cleanup access is invoked from this module.
const PART_BYTES=8*1024*1024;
const MAX_INDEX_BYTES=32*1024;
const STREAM_ZIP_MAX_BYTES=512*1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const hash=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes));
const isHash=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function artifactKey(owner,request,lease){
 if(![owner,request,lease].every(value=>UUID.test(value)))throw Error('EXPORT_SCOPE_INVALID');
 return 'exports/'+owner+'/'+request+'/'+lease+'.zip';
}
export async function openVerifiedStreamingArchive(bucket,owner,request,lease,artifact,authorize){
 const key=artifactKey(owner,request,lease),indexKey=key+'.index.json';
 if(typeof authorize!=='function'||!await authorize())throw Error('EXPORT_UNAVAILABLE');
 if(artifact?.format!==3||artifact.key!==key||artifact.indexKey!==indexKey||!isHash(artifact.indexSha256)||!isHash(artifact.sha256)||!Number.isSafeInteger(artifact.bytes)||artifact.bytes<22||artifact.bytes>STREAM_ZIP_MAX_BYTES||!artifact.etag)throw Error('EXPORT_ARTIFACT_INVALID');
 const idx=await bucket.get(indexKey);
 if(!idx?.body||!Number.isSafeInteger(idx.size)||idx.size<1||idx.size>MAX_INDEX_BYTES)throw Error('EXPORT_INDEX_INVALID');
 const indexData=await idx.arrayBuffer();
 if(indexData.byteLength!==idx.size||await hash(indexData)!==artifact.indexSha256)throw Error('EXPORT_INDEX_INVALID');
 const index=JSON.parse(decoder.decode(indexData));
 if(index.version!==3||index.bytes!==artifact.bytes||index.sha256!==artifact.sha256||index.etag!==artifact.etag||!Array.isArray(index.parts)||!index.parts.length||index.parts.length>Math.ceil(STREAM_ZIP_MAX_BYTES/PART_BYTES))throw Error('EXPORT_INDEX_INVALID');
 let total=0;
 for(let i=0;i<index.parts.length;i++){
  const part=index.parts[i];
  if(part.offset!==total||!Number.isSafeInteger(part.bytes)||part.bytes<1||part.bytes>PART_BYTES||(i<index.parts.length-1&&part.bytes!==PART_BYTES)||!isHash(part.sha256))throw Error('EXPORT_INDEX_INVALID');
  total+=part.bytes;
 }
 if(total!==artifact.bytes)throw Error('EXPORT_INDEX_INVALID');
 const head=await bucket.head(key);
 if(!head||head.size!==artifact.bytes||head.etag!==artifact.etag)throw Error('EXPORT_ARTIFACT_INVALID');
 let current=0;
 return new ReadableStream({
  async pull(controller){
   try{
    if(current===index.parts.length){controller.close();return;}
    if(!await authorize())throw Error('EXPORT_UNAVAILABLE');
    const part=index.parts[current];
    const object=await bucket.get(key,{range:{offset:part.offset,length:part.bytes},onlyIf:{etagMatches:artifact.etag}});
    if(!object?.body||object.etag!==artifact.etag)throw Error('EXPORT_ARTIFACT_INVALID');
    const bytes=await object.arrayBuffer();
    if(bytes.byteLength!==part.bytes||await hash(bytes)!==part.sha256)throw Error('EXPORT_ARTIFACT_INVALID');
    if(!await authorize())throw Error('EXPORT_UNAVAILABLE');
    current++;controller.enqueue(new Uint8Array(bytes));
   }catch(error){controller.error(error);}
  }
 },{highWaterMark:0});
}
