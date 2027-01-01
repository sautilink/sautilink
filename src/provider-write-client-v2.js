// Server-to-server service-binding transport, no secret or HTTP endpoint.
// Coverage must remain false until every actual writer uses this protocol.
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const kinds=new Set(['profile','post_upload','post_derivative','stream_job','story','dm_attachment','export','room_media']);
export class ProviderWriteUnavailable extends Error{
 constructor(code){super(code);this.code=code;}
}
const fail=code=>{throw new ProviderWriteUnavailable(code)};
export async function runProviderMutation(env,owner,kind,perform,{conversationId=null}={}){
 if(!UUID.test(owner||'')||!kinds.has(kind)||typeof perform!=='function')fail('WRITE_SCOPE_INVALID');
 // Existing deployment and Preview remain unchanged until the binding is
 // installed. An absent service after explicit enable fails closed.
 if(env?.LIFECYCLE_PROVIDER_WRITES_ENABLED!=='true')return (await perform({tracked:false})).response;
 const binding=env.LIFECYCLE_PROVIDER_WRITES;
 if(!binding?.begin||!binding?.settle)fail('WRITE_GATE_UNAVAILABLE');
 if(kind==='dm_attachment'&&(!UUID.test(conversationId||'')||typeof binding.beginDm!=='function'))fail('DM_WRITE_SCOPE_INVALID');
 if(kind!=='dm_attachment'&&conversationId!==null)fail('WRITE_SCOPE_INVALID');
 const operationId=crypto.randomUUID();
 let permit;try{permit=kind==='dm_attachment'?await binding.beginDm(owner,conversationId,operationId):await binding.begin(owner,kind,operationId)}catch{fail('WRITE_GATE_UNAVAILABLE')}
 if(permit?.mode==='blocked')fail('ACCOUNT_WRITE_UNAVAILABLE');
 if(permit?.mode==='outside_canary')return (await perform({tracked:false})).response;
 if(permit?.mode!=='tracked'||permit.ownerId!==owner||permit.operationId!==operationId)fail('WRITE_PERMIT_INVALID');
 if(kind==='dm_attachment'&&permit.conversationId!==conversationId)fail('DM_WRITE_PERMIT_INVALID');
 let result;
 try{result=await perform({tracked:true,operationId,binding});}
 catch(e){try{await binding.settle(owner,operationId,'uncertain')}catch{/* active record remains */}throw e;}
 const outcome=result?.outcome;
 if(outcome==='external'){
  // The service atomically records the exact issued direct capability and
  // leaves its operation uncertain until a frozen-lease reconciler proves
  // the capability terminal. No ordinary settle can mark it completed.
  try{if(!binding.finishDirectUpload||await binding.finishDirectUpload(owner,operationId,result.receipt)!==true)fail('WRITE_SETTLEMENT_UNAVAILABLE');}
  catch{fail('WRITE_SETTLEMENT_UNAVAILABLE');}
  return result.response;
 }
 if(!['completed','uncertain'].includes(outcome)){
  try{await binding.settle(owner,operationId,'uncertain')}catch{/* active record remains */}
  fail('WRITE_OUTCOME_UNVERIFIED');
 }
 try{if(await binding.settle(owner,operationId,outcome)!==true)fail('WRITE_SETTLEMENT_UNAVAILABLE');}catch{fail('WRITE_SETTLEMENT_UNAVAILABLE')}
 return result.response;
}
