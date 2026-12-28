const reply=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
export async function handlePlatformVisit(request,env){
 const url=new URL(request.url);
 if(request.method!=='POST')return reply(405);
 if(!['sautilink.com','www.sautilink.com'].includes(url.hostname)||request.headers.get('Origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))return reply(403);
 if(request.headers.get('DNT')==='1'||request.headers.get('Sec-GPC')==='1'||request.cf?.botManagement?.verifiedBot||/bot|crawler|spider/i.test(request.headers.get('user-agent')||''))return reply(204);
 if(!env.PLATFORM_ANALYTICS_LIMITER||!env.ANNOUNCEMENTS_ENGINE?.recordVisit)return reply(503);
 const ip=request.headers.get('CF-Connecting-IP');if(!ip)return reply(403);
 if(!(await env.PLATFORM_ANALYTICS_LIMITER.limit({key:'web-visit:'+ip})).success)return reply(429);
 const reader=request.body?.getReader();if(!reader)return reply(400);let size=0;const chunks=[];
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>256){await reader.cancel();return reply(413);}chunks.push(value);}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}const data=JSON.parse(new TextDecoder().decode(bytes));
  if(typeof data.visit_id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(data.visit_id)||Object.keys(data).length!==1)return reply(400);
  await env.ANNOUNCEMENTS_ENGINE.recordVisit(data.visit_id);return reply(204);
 }catch{return reply(503);}finally{reader.releaseLock();}
}
