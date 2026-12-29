import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {createStickerCatalog} from '../app/assets/sticker-catalog.js';
import {trustedStickerAsset} from '../app/assets/sticker-token-codec.js';
import {stageStickerAssets,STICKER_SOURCE_REVISION} from '../scripts/stage-sticker-assets.mjs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
const root=new URL('../app/assets/stickers/',import.meta.url),origin='https://sautilink.com';
test('sticker search and old chat tokens resolve without contacting the blocked external domain',async()=>{
 const calls=[];const api=createStickerCatalog({origin,fetcher:async(path,options)=>{calls.push(path);assert.equal(options.redirect,'error');return new Response(await readFile(new URL('catalog.json',root)));}});
 const [packs,hearts]=await Promise.all([api('/api/v1/packs'),api('/api/v1/stickers?ids=slv-heart')]);assert.ok(packs.data.length>0);assert.equal(hearts.data.length,1);
 const sticker=hearts.data[0];assert.equal(new URL(sticker.asset_url).origin,origin);assert.match(sticker.asset_url,/\/app\/assets\/stickers\/assets\/vector/);
 assert.equal(trustedStickerAsset(sticker,origin,'/app/assets/stickers'),sticker.asset_url);
 assert.equal(trustedStickerAsset({...sticker,asset_url:'https://attacker.example/assets/vector/slv-heart.json'},origin,'/app/assets/stickers'),null);
 assert.equal(trustedStickerAsset({...sticker,asset_url:origin+'/assets/vector/slv-heart.json'},origin,'/app/assets/stickers'),null);
 assert.ok((await api('/api/v1/stickers?q=heart&limit=3')).data.length<=3);assert.equal(calls.length,1);
 await assert.rejects(api('https://attacker.example/api/v1/stickers'),/Unknown/);
 await assert.rejects(api('/api/v1/stickers',AbortSignal.abort()),{name:'AbortError'});
});
test('a clean build restores only pinned, hash-verified WebP data and rejects substituted bytes',async()=>{
 const temporary=await mkdtemp(join(tmpdir(),'sauti-sticker-build-'));const folder=join(temporary,'app/assets/stickers');await mkdir(folder,{recursive:true});
 const bytes=Buffer.concat([Buffer.from('RIFF0000WEBP'),Buffer.from('audited-test-data')]),path='/assets/test.webp';
 await writeFile(join(folder,'integrity.json'),JSON.stringify({[path]:createHash('sha256').update(bytes).digest('hex')}));let calls=0;
 try{
  await stageStickerAssets(temporary,{fetcher:async(url,options)=>{calls++;assert.equal(url,`https://raw.githubusercontent.com/sautilink/stickers/${STICKER_SOURCE_REVISION}/public${path}`);assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');return new Response(bytes);}});
  assert.deepEqual(await readFile(join(folder,'.'+path)),bytes);assert.equal(calls,1);
  await writeFile(join(folder,'.'+path),Buffer.from('substituted'));
  await assert.rejects(stageStickerAssets(temporary,{fetcher:async()=>{throw Error('must not silently replace modified local artwork');}}),/integrity mismatch/);
 }finally{await rm(temporary,{recursive:true,force:true});}
});
test('every bundled sticker matches the audited release manifest and cannot execute remote content',async()=>{
 const hashes=JSON.parse(await readFile(new URL('integrity.json',root),'utf8'));assert.ok(Object.keys(hashes).length>500);
 for(const [path,hash]of Object.entries(hashes)){
  const bytes=await readFile(new URL('.'+path,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,path);
  if(path.endsWith('.svg'))assert.doesNotMatch(bytes.toString(),/<script|foreignObject|\bon\w+\s*=|(?:href|src)\s*=|@import/i);
  if(path.endsWith('.webp')){assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');}
  if(path.endsWith('.json')){const data=JSON.parse(bytes);assert.equal(data.assets.length,0);assert.ok(data.layers.every(l=>l.ty===4));}
 }
 const engine=await readFile(new URL('../app/assets/sticker-engine.js',import.meta.url),'utf8');assert.doesNotMatch(engine,/https:\/\/stickers\.sautilink\.com|fetch\(API\+path/);
});

test('transient source outage uses only an identical audited production mirror; substituted mirrors fail closed',async()=>{
 const temporary=await mkdtemp(join(tmpdir(),'sauti-sticker-mirror-'));const folder=join(temporary,'app/assets/stickers');await mkdir(folder,{recursive:true});
 const bytes=Buffer.from('RIFF0000WEBPaudited-mirror'),path='/assets/test.webp';
 await writeFile(join(folder,'integrity.json'),JSON.stringify({[path]:createHash('sha256').update(bytes).digest('hex')}));
 try{
  const calls=[];
  await stageStickerAssets(temporary,{fetcher:async(url,options)=>{calls.push(url);assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');return new Response(calls.length===1?'Temporary outage':bytes,{status:calls.length===1?503:200});}});
  assert.equal(calls.length,2);assert.equal(calls[1],'https://sautilink.com/app/assets/stickers'+path);
  assert.deepEqual(await readFile(join(folder,'.'+path)),bytes);
  await rm(join(folder,'.'+path));let failures=0;
  await assert.rejects(stageStickerAssets(temporary,{fetcher:async()=>{failures++;return failures===1?new Response('Unavailable',{status:503}):new Response('substituted mirror');}}),/integrity mismatch/);
  assert.equal(failures,2);
  let requests=0;
  await assert.rejects(stageStickerAssets(temporary,{fetcher:async()=>{requests++;return new Response('substituted primary');}}),/integrity mismatch/);
  assert.equal(requests,1);
 }finally{await rm(temporary,{recursive:true,force:true});}
});
