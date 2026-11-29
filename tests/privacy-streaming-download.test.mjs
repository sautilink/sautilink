import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openVerifiedStreamingArchive} from '../src/privacy-streaming-download.js';
const owner='12345678-1234-4234-8234-123456789abc',request='22345678-1234-4234-8234-123456789abc',lease='32345678-1234-4234-8234-123456789abc';
const sha=b=>createHash('sha256').update(b).digest('hex');
function fixture(){
 const key='exports/'+owner+'/'+request+'/'+lease+'.zip',indexKey=key+'.index.json';
 const first=new Uint8Array(8*1024*1024).fill(1),last=new Uint8Array(64).fill(2),bytes=Buffer.concat([first,last]),etag='fixture-etag';
 const parts=[{offset:0,bytes:first.length,sha256:sha(first)},{offset:first.length,bytes:last.length,sha256:sha(last)}];
 const index=new TextEncoder().encode(JSON.stringify({version:3,bytes:bytes.length,sha256:sha(bytes),etag,parts}));
 const artifact={format:3,key,indexKey,bytes:bytes.length,sha256:sha(bytes),etag,indexSha256:sha(index)};
 const object=(data)=>({body:true,size:data.length,etag,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)});
 const bucket={head:async()=>({size:bytes.length,etag}),get:async(k,opts)=>k===indexKey?object(index):k===key?object(bytes.subarray(opts.range.offset,opts.range.offset+opts.range.length)):null};
 return {artifact,bucket,bytes,index};
}
test('v3 reads exact owner-bound archive and reauthorizes every range',async()=>{
 const {artifact,bucket,bytes}=fixture();let checks=0;
 const stream=await openVerifiedStreamingArchive(bucket,owner,request,lease,artifact,async()=>{checks++;return true;});
 assert.deepEqual(Buffer.from(await new Response(stream).arrayBuffer()),bytes);assert.equal(checks,5);
});
test('v3 rejects cross-account access, corrupt index and revoked authorization',async()=>{
 const {artifact,bucket,index}=fixture();
 await assert.rejects(openVerifiedStreamingArchive(bucket,request,owner,lease,artifact,async()=>true),/EXPORT_ARTIFACT_INVALID/);
 let allowed=true;
 const stream=await openVerifiedStreamingArchive(bucket,owner,request,lease,artifact,async()=>allowed);
 const reader=stream.getReader();assert.equal((await reader.read()).value.length,8*1024*1024);allowed=false;
 await assert.rejects(reader.read(),/EXPORT_UNAVAILABLE/);
 index[0]^=1;await assert.rejects(openVerifiedStreamingArchive(bucket,owner,request,lease,artifact,async()=>true),/EXPORT_INDEX_INVALID/);
});
test('v3 never releases a corrupted range',async()=>{
 const {artifact,bucket,bytes}=fixture();bytes[0]^=1;
 const stream=await openVerifiedStreamingArchive(bucket,owner,request,lease,artifact,async()=>true);
 await assert.rejects(stream.getReader().read(),/EXPORT_ARTIFACT_INVALID/);
});
