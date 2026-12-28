const ORIGIN='https://rggpyiterdbbugluejcs.supabase.co/rest/v1/rpc/';
const PUBLIC_KEY='sb_publishable_omJ-5Mem-K4vgm6WLXRzJQ_jeGs65ca';
const uuid=value=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value||''));
const canonical=value=>value&&typeof value==='object'
  ? Array.isArray(value)?value.map(canonical):Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]))
  : value;
function reply(status,code,message){return Response.json({ok:false,error:{code,message}},{status,headers:{'Cache-Control':'no-store'}});}
async function rpc(name,body,auth){
  const response=await fetch(ORIGIN+name,{method:'POST',headers:{apikey:PUBLIC_KEY,Authorization:auth,
    Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
  const value=await response.json().catch(()=>null);
  return {response,value};
}
function failure(result){
  const code=String(result.value?.message||'');
  if(code==='COLLABORATION_PREVIEW_ONLY')return reply(403,code,'Collaboration is being tested with selected accounts.');
  if(code==='COLLABORATOR_MUST_FOLLOW_PRIVATE_CREATOR')return reply(403,code,'This collaborator needs to follow you before you can invite them.');
  if(code==='COLLABORATOR_UNAVAILABLE')return reply(403,code,'This account cannot be invited right now.');
  if(code==='COLLABORATION_REQUEST_CHANGED')return reply(409,code,'This post was already submitted with different details. Review your published posts before trying again.');
  if(result.response.status===401)return reply(401,'AUTH_REQUIRED','Sign in again before publishing.');
  return reply(result.response.status>=500?503:409,'COLLABORATION_PUBLISH_FAILED','Your collaboration could not be published. Try again.');
}

/** Recover only the caller's exact, previously committed request. No second post or invitation. */
export async function recoverCollaborativePost(session,{requestId,collaboratorId,body,visibility,replyAccess,media,audio}){
  const result=await rpc('collaboration_publish_status_v1',{p_request:requestId},session.auth);
  if(!result.response.ok)return {error:failure(result)};
  if(result.value==null)return {post:null};
  const {post,collaborator_id,media:attached}=result.value;
  const expected=media.map(m=>({id:String(m.id).toLowerCase(),alt_text:String(m.alt_text||'').trim()}));
  const actual=Array.isArray(attached)?attached.map(m=>({id:m.id,alt_text:m.alt_text||''})):[];
  if(!uuid(post?.id)||post.author_id!==session.user.id||collaborator_id!==collaboratorId
    ||post.body!==body||post.visibility!==visibility||post.reply_access!==replyAccess
    ||JSON.stringify(canonical(post.audio_selection??null))!==JSON.stringify(canonical(audio??null))
    ||JSON.stringify(actual)!==JSON.stringify(expected)){
    return {error:reply(409,'COLLABORATION_REQUEST_CHANGED','This post was already submitted with different details. Review your published posts before trying again.')};
  }
  return {post};
}

/** R2/audio were verified by the established publishing path; the DB commits all ownership/attachments atomically. */
export async function publishCollaborativePost(session,env,{requestId,collaboratorId,body,visibility,replyAccess,media,audio}){
  if(!env.SAUTI_STORIES_WORKER_KEY)return {error:reply(503,'COLLABORATION_NOT_READY','Collaboration is not ready yet. Try again shortly.')};
  const result=await rpc('collaboration_publish_v1',{
    p_request:requestId,p_invitee:collaboratorId,p_body:body,p_visibility:visibility,p_reply_access:replyAccess,
    p_media:media.map(({id,alt_text})=>({id,alt_text})),p_audio:audio??null,
    p_worker_key:env.SAUTI_STORIES_WORKER_KEY,
  },session.auth);
  if(!result.response.ok)return {error:failure(result)};
  if(!uuid(result.value?.id)||result.value.author_id!==session.user.id)return {error:reply(503,'COLLABORATION_CONFIRMATION_FAILED','Publishing could not be confirmed. Retry this same draft to check its status.')};
  return {post:result.value};
}
