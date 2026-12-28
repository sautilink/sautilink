const RPC='https://rggpyiterdbbugluejcs.supabase.co/rest/v1/rpc/';
const KEY='sb_publishable_omJ-5Mem-K4vgm6WLXRzJQ_jeGs65ca';
const valid=value=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value||''));
const canonical=value=>value&&typeof value==='object'
  ? Array.isArray(value)?value.map(canonical):Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const fail=(status,code,message)=>Response.json({ok:false,error:{code,message}}, {status,headers:{'Cache-Control':'no-store'}});
async function rpc(name,body,auth){
  const response=await fetch(RPC+name,{method:'POST',headers:{apikey:KEY,Authorization:auth,
    Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
  return {response,value:await response.json().catch(()=>null)};
}
const mediaPayload=media=>media.map(({id,alt_text})=>({id:String(id).toLowerCase(),alt_text:String(alt_text||'').trim()}));
export async function recoverOriginalMediaPost(session,args){
  const result=await rpc('original_media_post_status_v1',{p_request:args.requestId},session.auth);
  if(!result.response.ok)return {error:fail(503,'MEDIA_POST_STATUS_UNAVAILABLE','Publishing could not be checked. Retry this same draft shortly.')};
  if(result.value==null)return {post:null};
  const {post,media}=result.value;
  if(!valid(post?.id)||post.author_id!==session.user.id||post.body!==args.body||post.visibility!==args.visibility
    ||post.reply_access!==args.replyAccess||post.circle_id||post.quote_post_id||post.media_count!==args.media.length
    ||JSON.stringify(canonical(post.audio_selection??null))!==JSON.stringify(canonical(args.audio??null))
    ||JSON.stringify(media)!==JSON.stringify(mediaPayload(args.media))){
    return {error:fail(409,'MEDIA_POST_REQUEST_CHANGED','These uploads were already used with different post details. Review your published posts before trying again.')};
  }
  return {post};
}
export async function publishOriginalMediaPost(session,env,args){
  if(!env.SAUTI_STORIES_WORKER_KEY)return {error:fail(503,'MEDIA_POST_NOT_READY','Publishing is temporarily unavailable. Your draft is kept.')};
  const result=await rpc('publish_original_media_post_v1',{p_request:args.requestId,p_body:args.body,p_visibility:args.visibility,
    p_reply_access:args.replyAccess,p_media:mediaPayload(args.media),p_audio:args.audio??null,p_worker_key:env.SAUTI_STORIES_WORKER_KEY},session.auth);
  if(!result.response.ok){
    const code=String(result.value?.message||'');
    return {error:code==='MEDIA_POST_REQUEST_CHANGED'
      ? fail(409,code,'These uploads were already submitted with different post details.')
      : fail(result.response.status>=500?503:409,'MEDIA_POST_NOT_PUBLISHED','Your post could not be published. Keep this draft and try again.')};
  }
  if(!valid(result.value?.id)||result.value.author_id!==session.user.id)return {error:fail(503,'MEDIA_POST_CONFIRMATION_PENDING','Publishing could not be confirmed. Retry this same draft to check it.')};
  return {post:result.value};
}
