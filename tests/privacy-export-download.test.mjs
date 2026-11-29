import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAccountControlRequest } from '../src/account-controls-api.js';
const owner='12345678-1234-4234-8234-123456789abc';
const other='22345678-1234-4234-8234-123456789abc';
const id='32345678-1234-4234-8234-123456789abc';
const lease='42345678-1234-4234-8234-123456789abc';
const bytes=new Uint8Array(22);
const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const request=()=>new Request('https://sautilink.com/api/account/export/download?request_id='+id,{headers:{Authorization:'Bearer test-token'}});
test('signed-out access is rejected',async()=>{
 const result=await handleAccountControlRequest(new Request('https://sautilink.com/api/account/export/download?request_id='+id),{});
 assert.equal(result.status,401);
});
test('private download: disabled, wrong owner, expired, success',async(t)=>{
 const saved=globalThis.fetch;
 try{
  for(const scenario of ['disabled','wrong-owner','expired','corrupt','cancelled-during-download','success']){
   await t.test(scenario,async()=>{
    let reads=0,rpcs=0;
    const key='exports/'+(scenario==='wrong-owner'?other:owner)+'/'+id+'/'+lease+'.zip';
    globalThis.fetch=async(url)=>{
     if(String(url).endsWith('/auth/v1/user'))return Response.json({id:owner});
     if(String(url).endsWith('/rpc/privacy_export_download')){rpcs++;return Response.json(scenario==='expired'||(scenario==='cancelled-during-download'&&rpcs===2)?null:{key,sha256:sha,bytes:22});}
     throw new Error('Unexpected endpoint');
    };
    const env={ACCOUNT_CONTROL_LIMITER:{limit:async()=>({success:true})},PRIVACY_DOWNLOAD_ENABLED:scenario==='disabled'?'false':'true',PRIVACY_EXPORTS:{get:async()=>{reads++;return {body:bytes,size:22,customMetadata:{sha256:sha},arrayBuffer:async()=>scenario==='corrupt'?new Uint8Array(22).fill(1).buffer:bytes.buffer};}}};
    const response=await handleAccountControlRequest(request(),env);
    assert.equal(response.status,['expired','cancelled-during-download'].includes(scenario)?404:scenario==='success'?200:503);
    if(scenario==='success'){assert.equal(reads,1);assert.equal(rpcs,2);assert.match(response.headers.get('Cache-Control'),/no-store/);assert.equal(response.headers.get('Content-Type'),'application/zip');}
    else if(['corrupt','cancelled-during-download'].includes(scenario)){assert.equal(reads,1);assert.equal(rpcs,scenario==='corrupt'?1:2);}
    else assert.equal(reads,0);
   });
  }
 }finally{globalThis.fetch=saved;}
});
