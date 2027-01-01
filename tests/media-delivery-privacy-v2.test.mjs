import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSautiMediaRequest} from '../src/sauti-media-api.js';
import {handlePublicIndexingRequest} from '../src/public-indexing-api.js';
const A='10000000-0000-4000-8000-000000000501',B='10000000-0000-4000-8000-000000000502',ID='10000000-0000-4000-8000-000000000503',OTHER='10000000-0000-4000-8000-000000000504';
test('actual media route rechecks RLS on each range/HEAD request, ignores old access cache and overrides unsafe R2 HTTP metadata',async()=>{
 const beforeFetch=globalThis.fetch,beforeCaches=globalThis.caches;
 let permitted=true,reads=0,provider=0,cacheReads=0;
 const key='sauti/'+A+'/'+ID+'.mp4';
 const row={id:ID,owner_id:A,post_id:OTHER,object_key:key,media_kind:'video',content_type:'video/mp4',size_bytes:4,upload_status:'attached',width:16,height:16};
 globalThis.fetch=async(url,opts)=>{assert.ok(String(url).includes('/rest/v1/social_post_media?'));assert.equal(opts.cache,'no-store');reads++;return Response.json(permitted?[row]:[])};
 globalThis.caches={default:{match:async()=>{cacheReads++;return Response.json(row)},put:async()=>{throw Error('OLD_ACCESS_CACHE_MUST_NOT_BE_WRITTEN')}}};
 const object={size:4,body:new Uint8Array([1,2,3,4]),writeHttpMetadata(headers){headers.set('Cache-Control','public, max-age=31536000');headers.set('Content-Type','video/mp4')}};
 const env={SAUTI_MEDIA:{head:async k=>{if(k!==key)return null;provider++;return object},get:async k=>{if(k!==key)return null;provider++;return object}}};
 const request=(method,headers={})=>new Request('https://preview.example.invalid/api/sauti-media/'+ID,{method,headers:{Authorization:'Bearer synthetic-token',...headers}});
 try{
  const first=await handleSautiMediaRequest(request('GET',{Range:'bytes=0-3'}),env);assert.equal(first.status,200);assert.match(first.headers.get('Cache-Control'),/no-store/);
  const head=await handleSautiMediaRequest(request('HEAD'),env);assert.equal(head.status,200);assert.match(head.headers.get('Cache-Control'),/no-store/);
  const previous=provider;permitted=false;
  const denied=await handleSautiMediaRequest(request('GET',{Range:'bytes=0-3'}),env);assert.equal(denied.status,404);
  const deniedHead=await handleSautiMediaRequest(request('HEAD',{'If-None-Match':first.headers.get('ETag')}),env);assert.equal(deniedHead.status,404);
  assert.equal(reads,4);assert.equal(cacheReads,0);assert.equal(provider,previous);
  permitted=true;assert.equal((await handleSautiMediaRequest(request('GET'),env)).status,200);
 }finally{globalThis.fetch=beforeFetch;if(beforeCaches===undefined)delete globalThis.caches;else globalThis.caches=beforeCaches;}
});

test('public post and text-card paths do not reuse stale identity, regenerate from fresh public share RPC and deny after visibility changes',async()=>{
 const beforeFetch=globalThis.fetch,beforeCaches=globalThis.caches;
 let visible=true,body='Initial public text',lookups=0,cacheReads=0,drawn=[];
 const post=()=>({post_id:ID,body,author_username:'synthetic',author_display_name:'Synthetic User',search_indexable:true,media:[],created_at:'2026-12-01T00:00:00Z'});
 globalThis.fetch=async(url,opts)=>{
  assert.ok(String(url).endsWith('/public_share_post_v2'));assert.equal(opts.cache,'no-store');lookups++;
  return Response.json(visible?[post()]:[]);
 };
 globalThis.caches={default:{match:async()=>{cacheReads++;return new Response('OLD IDENTITY')},put:async()=>{throw Error('PRIVATE_CARD_CACHE')}}};
 const canvas={draw(text){drawn.push(text);return canvas},output:async()=>({response:init=>new Response('synthetic card',init)})};
 const env={PUBLIC_INDEX_SUPABASE_URL:'https://example.invalid',PUBLIC_INDEX_SUPABASE_KEY:'synthetic',ASSETS:{fetch:async()=>new Response('png',{headers:{'Content-Type':'image/png'}})},IMAGES:{input:()=>canvas,text:t=>t}};
 const jsonUrl='https://sautilink.com/api/public-post/'+ID,cardUrl='https://sautilink.com/api/public-post-card/'+ID+'.png';
 try{
  const p=await handlePublicIndexingRequest(new Request(jsonUrl),env);assert.equal(p.status,200);assert.match(p.headers.get('Cache-Control'),/no-store/);
  const card=await handlePublicIndexingRequest(new Request(cardUrl),env);assert.equal(card.status,200);assert.match(card.headers.get('Cache-Control'),/no-store/);assert.ok(drawn.includes('Initial public text'));
  body='Current public text';drawn=[];
  const card2=await handlePublicIndexingRequest(new Request(cardUrl),env);assert.equal(card2.status,200);assert.ok(drawn.includes('Current public text'));assert.equal(cacheReads,0);
  visible=false;
  for(const url of [jsonUrl,cardUrl]){
   const r=await handlePublicIndexingRequest(new Request(url),env);assert.equal(r.status,404);assert.match(r.headers.get('Cache-Control'),/no-store/);
  }
  assert.equal(lookups,5);
 }finally{globalThis.fetch=beforeFetch;if(beforeCaches===undefined)delete globalThis.caches;else globalThis.caches=beforeCaches;}
});
