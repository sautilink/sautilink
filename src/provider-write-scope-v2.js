// A trusted Worker-only logical operation. Keep the permit across DB writes,
// multipart assembly, provider calls and cleanup, including caught rejections.
import {runProviderMutation,ProviderWriteUnavailable} from './provider-write-client-v2.js';
const scopeKey=Symbol('provider-write-scope');
const R2_READ=new Set(['get','head','list']);
const STREAM_READ=new Set(['list']);
const VIDEO_READ=new Set(['details']);
const fail=code=>{throw new ProviderWriteUnavailable(code)};
const isUncertainResult=value=>value===false||(value instanceof Response&&value.status>=500);
export const rootProviderEnv=env=>env?.[scopeKey]?.root||env;
export const isProviderWriteUnavailable=error=>error instanceof ProviderWriteUnavailable;
export function markProviderWriteUncertain(env){const state=env?.[scopeKey];if(state)state.uncertain=true;}
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const UID=/^[a-f0-9]{32}$/;
const directReceipt=(job)=>({storyId:job.id,generation:job.generation,
 expiresAt:new Date(job.upload_expires_at*1000).toISOString()});
export async function registerDirectStreamUpload(env,job){
 const state=env?.[scopeKey];
 if(!state?.externalEnabled)return false;
 if(!state.active||state.kind!=='story'||state.direct||job.owner_id!==state.owner||job.kind!=='story'||
    !UUID.test(job.id)||!UUID.test(job.generation)||!Number.isSafeInteger(job.upload_expires_at)||
    !state.binding?.registerDirectUpload)fail('STREAM_RECEIPT_INTENT_INVALID');
 const receipt=directReceipt(job);
 if(await state.binding.registerDirectUpload(state.owner,state.operationId,receipt)!==true)fail('STREAM_RECEIPT_UNAVAILABLE');
 state.direct={receipt,called:false,uid:null,saved:false};return true;
}
export function recordDirectStreamUpload(env,job){
 const state=env?.[scopeKey];
 if(!state?.externalEnabled)return;
 const d=state.direct,receipt=directReceipt(job);
 if(!state.active||!d?.called||d.saved||job.owner_id!==state.owner||job.kind!=='story'||job.state!=='processing'||
    d.uid!==job.stream_uid||!UID.test(d.uid||'')||
    receipt.storyId!==d.receipt.storyId||receipt.generation!==d.receipt.generation||receipt.expiresAt!==d.receipt.expiresAt)
  fail('STREAM_RECEIPT_ISSUE_INVALID');
 d.saved=true;
}
export async function verifyDirectStreamUploadReplay(env,job){
 const state=env?.[scopeKey];
 if(!state?.externalEnabled)return true;
 if(!state.active||job.owner_id!==state.owner||job.kind!=='story'||!UID.test(job.stream_uid||'')||
    !state.binding?.verifyDirectUploadReplay)return false;
 return await state.binding.verifyDirectUploadReplay(state.owner,{...directReceipt(job),uid:job.stream_uid})===true;
}

function observer(state){
 const check=()=>{if(!state.active){state.uncertain=true;fail('WRITE_SCOPE_CLOSED')}};
 const track=(invoke,onResult)=>{
  check();
  const token={};state.pending.add(token);
  return Promise.resolve().then(()=>{check();return invoke()})
   .then(value=>{if(onResult)onResult(value);return value;})
   .catch(error=>{state.uncertain=true;throw error;})
   .finally(()=>state.pending.delete(token));
 };
 // Plain facades avoid illegal invocation on native RPC/R2 binding objects.
 const facade=(target,reads,writes,special={})=>new Proxy(Object.create(null),{
  get(_target,prop){
   if(typeof prop!=='string')return undefined;
   if(prop==='then')return undefined;
   const method=target[prop];
   if(prop==='videos'&&method&&typeof method==='object'&&Object.hasOwn(special,'videos'))return special.videos(method);
   if(typeof method!=='function')return undefined;
   if(Object.hasOwn(special,prop))return (...args)=>{check();return special[prop](method.bind(target),args)};
   if(reads.has(prop))return (...args)=>track(()=>method.apply(target,args));
   if(writes.has(prop))return (...args)=>track(()=>method.apply(target,args));
   return ()=>{state.uncertain=true;fail('WRITE_METHOD_NOT_COVERED')};
  }
 });
 const dmKey=key=>{
  if(state.kind!=='dm_attachment')return;
  const prefix=`dm/${state.conversationId}/${state.owner}/`;
  if(typeof key!=='string'||!key.startsWith(prefix)||!UUID.test(key.slice(prefix.length).split('.')[0]||'')||!/^[-a-f0-9]{36}\.[a-z0-9]{1,8}$/.test(key.slice(prefix.length))){state.uncertain=true;fail('DM_PROVIDER_KEY_OUTSIDE_SCOPE');}
 };
 const r2=target=>facade(target,R2_READ,new Set(['put','delete']),{
  put(method,args){dmKey(args[0]);return track(()=>method(...args));},
  delete(method,args){dmKey(args[0]);return track(()=>method(...args));},
  createMultipartUpload(method,args){
   if(state.kind==='dm_attachment'){state.uncertain=true;fail('DM_MULTIPART_UNAVAILABLE');}
   // Multipart is unresolved until complete or abort is acknowledged.
   return track(()=>method(...args)).then(upload=>{
    const token={};state.multipart.add(token);
    if(!upload){state.uncertain=true;fail('WRITE_MULTIPART_INVALID')}
    return facade(upload,new Set(),new Set(['uploadPart']),{
     complete(fn,argv){return track(()=>fn(...argv),()=>state.multipart.delete(token))},
     abort(fn,argv){return track(()=>fn(...argv),()=>state.multipart.delete(token))}
    });
   });
  }
 });
 const stream=target=>facade(target,STREAM_READ,new Set(['upload']),{
  videos(target){return facade(target,new Set(['list']),new Set());},
  video(method,args){return facade(method(...args),VIDEO_READ,new Set(['delete']));},
  createDirectUpload(method,args){
   // A direct external upload capability can outlive this Worker. Keep an
   // unresolved receipt until an independent reconciler proves it terminal.
   if(!state.externalEnabled){state.uncertain=true;return track(()=>method(...args));}
   const d=state.direct,opts=args[0];
   if(!d||d.called||opts?.creator!==state.owner||opts?.requireSignedURLs!==true||
      opts?.expiry!==d.receipt.expiresAt||opts?.meta?.sauti_kind!=='story'||
      opts?.meta?.sauti_id!==d.receipt.storyId||opts?.meta?.sauti_generation!==d.receipt.generation)
    {state.uncertain=true;fail('STREAM_RECEIPT_INTENT_INVALID');}
   d.called=true;
   return track(()=>method(...args),video=>{const uid=video?.id||video?.uid;if(!UID.test(uid||'')){state.uncertain=true;return;}d.uid=uid;});
  }
 });
 return {r2,stream};
}

export async function runScopedProviderWrite(env,owner,kind,perform,{conversationId=null}={}){
 const parent=env?.[scopeKey];
 if(parent?.active&&parent.owner===owner&&(kind!=='dm_attachment'&&parent.kind!=='dm_attachment'||kind==='dm_attachment'&&parent.kind==='dm_attachment'&&parent.conversationId===conversationId)){
  const token={};parent.pending.add(token);
  try{const value=await perform(env);if(isUncertainResult(value))parent.uncertain=true;return value;}
  catch(error){parent.uncertain=true;throw error;}finally{parent.pending.delete(token);}
 }
 const root=rootProviderEnv(env);
 if(root?.LIFECYCLE_PROVIDER_WRITES_ENABLED!=='true')return perform(root);
 return runProviderMutation(root,owner,kind,async({tracked,operationId,binding})=>{
  if(!tracked)return {response:await perform(parent?.active?env:root),outcome:'completed'};
  const state={root,owner,kind,operationId,binding,conversationId,externalEnabled:root.LIFECYCLE_STREAM_UPLOAD_RECEIPTS_ENABLED==='true',
   active:true,uncertain:false,pending:new Set(),multipart:new Set(),direct:null};
  const monitor=observer(state);
  const scoped=new Proxy(root,{
   get(target,prop){
    if(prop===scopeKey)return state;
    if(prop==='SAUTI_MEDIA'||prop==='PROFILE_MEDIA'||prop==='PRIVACY_EXPORTS'){const binding=target[prop];return binding?monitor.r2(binding):binding;}
    if(prop==='STREAM'){const binding=target[prop];return binding?monitor.stream(binding):binding;}
    return Reflect.get(target,prop,target);
   }
  });
  try{
   const response=await perform(scoped);
   // If nested tasks were not awaited or a multipart was abandoned, do not
   // infer completion. Exceptions caught by existing callers remain uncertain.
   const uncertain=state.uncertain||state.pending.size||state.multipart.size||isUncertainResult(response)||
     (state.direct&&!state.direct.saved);
   const outcome=uncertain?'uncertain':state.direct?'external':'completed';
   if(outcome==='uncertain'&&parent?.active)parent.uncertain=true;
   return {response,outcome,...(outcome==='external'?{receipt:{...state.direct.receipt,uid:state.direct.uid}}:{})};
  }catch(error){if(parent?.active)parent.uncertain=true;throw error;}
  finally{state.active=false;}
 },{conversationId});
}
