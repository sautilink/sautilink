import test from 'node:test';
import assert from 'node:assert/strict';
import { publicCacheKind, withPublicEdgeCache } from '../src/public-edge-cache.js';

const host = 'https://sautilink.com';
const asset = host + '/app/assets/app.js?v=abcdef123456';
const version1 = { PUBLIC_CACHE_VERSION: { id: '11111111-1111-1111-1111-111111111111' } };
const version2 = { PUBLIC_CACHE_VERSION: { id: '22222222-2222-2222-2222-222222222222' } };

test('only exact versioned static code and well-known association documents are eligible', () => {
  assert.equal(publicCacheKind(new Request(asset)), 'js');
  assert.equal(publicCacheKind(new Request(host + '/app/assets/app.css?v=abcdef123456')), 'css');
  assert.equal(publicCacheKind(new Request(host + '/.well-known/assetlinks.json')), 'json');
  for (const path of ['/api/me', '/api/social/feed', '/api/dm-media/abc', '/api/sauti-media/abc', '/messages', '/login', '/settings', '/app/', '/u/private', '/post/123', '/assets/brand/logo.png', '/app/assets/app.js', '/app/assets/app.js?v=abcdef123456&token=x', '/app/assets/app.js?v=abc']) {
    assert.equal(publicCacheKind(new Request(host + path)), null, path);
  }
  assert.equal(publicCacheKind(new Request('https://other.example/app/assets/app.js?v=abcdef123456')), null);
  for (const header of ['Authorization', 'Cookie', 'Range', 'If-None-Match', 'Origin', 'Cache-Control', 'Upgrade']) {
    assert.equal(publicCacheKind(new Request(asset, { headers: { [header]: 'example' } })), null, header);
  }
  assert.equal(publicCacheKind(new Request(asset, { method: 'POST' })), null);
  assert.equal(publicCacheKind(new Request(asset, { method: 'HEAD' })), null);
});

test('public cache hits preserve browser policy, refresh request ID and use deployment-specific keys', async () => {
  const entries = new Map();
  const prior = globalThis.caches;
  Object.defineProperty(globalThis, 'caches', { configurable:true,writable:true,value:{default:{
    async match(key) { return entries.get(key.url)?.clone(); },
    async put(key, response) { entries.set(key.url, response); },
  }}});
  try {
    const pending = [];
    const ctx = { waitUntil(promise) { pending.push(promise); } };
    let loaded = 0;
    const load = () => { loaded++; return new Response('public js', { headers: {
      'Content-Type':'text/javascript','Cache-Control':'public, max-age=31536000, immutable','X-Request-ID':'original-request',
    }}); };
    const request = new Request(asset);
    const first = await withPublicEdgeCache(request, version1, ctx, load);
    assert.equal(await first.text(), 'public js');
    await Promise.all(pending);
    const stored = [...entries.values()][0];
    assert.equal(stored.headers.get('Cache-Control'), 'public, max-age=120');
    assert.equal(stored.headers.get('X-Request-ID'), null);
    const second = await withPublicEdgeCache(new Request(asset,{headers:{'X-Request-ID':'second-request'}}), version1, ctx, load);
    assert.equal(await second.text(), 'public js');
    assert.equal(second.headers.get('X-SautiLink-Public-Cache'), 'HIT');
    assert.equal(second.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    assert.equal(second.headers.get('X-Request-ID'), 'second-request');
    assert.equal(second.headers.get('X-SautiLink-Edge-Original-Cache-Control'), null);
    assert.equal(loaded,1);
    await withPublicEdgeCache(request, version2, ctx, load);
    assert.equal(loaded,2);
    await withPublicEdgeCache(new Request(asset,{headers:{Cookie:'session=value'}}),version1,ctx,load);
    assert.equal(loaded,3);
    await withPublicEdgeCache(request,{},ctx,load);
    assert.equal(loaded,4);
    await Promise.all(pending);
  } finally {
    if (prior === undefined) delete globalThis.caches;
    else Object.defineProperty(globalThis, 'caches', { configurable:true,writable:true,value:prior });
  }
});

test('never store errors, private or conditional variants; cache failures fall back', async () => {
  const prior = globalThis.caches;
  let put = 0;
  Object.defineProperty(globalThis,'caches',{configurable:true,writable:true,value:{default:{
    async match(){ throw Error('unavailable'); },
    async put(){ put++; throw Error('unavailable'); },
  }}});
  try {
    const pending = [], ctx = {waitUntil(p){pending.push(p);}};
    for (const [status, control, extra] of [
      [404,'public, max-age=60',{}],
      [200,'private, max-age=60',{}],
      [200,'public, no-store, max-age=60',{}],
      [200,'public, no-cache, max-age=60',{}],
      [200,'public, max-age=0',{}],
      [200,'public, max-age=60',{'Set-Cookie':'a=b'}],
      [200,'public, max-age=60',{Vary:'Cookie'}],
      [200,'public, max-age=60',{'Content-Type':'text/html'}],
    ]) {
      const response=await withPublicEdgeCache(new Request(asset),version1,ctx,()=>new Response('body',{status,headers:{'Content-Type':'text/javascript','Cache-Control':control,...extra}}));
      assert.equal(await response.text(),'body');
      assert.equal(put,0);
    }
    const ok = await withPublicEdgeCache(new Request(asset),version1,ctx,()=>new Response('ok',{headers:{'Content-Type':'text/javascript','Cache-Control':'public, max-age=60'}}));
    assert.equal(await ok.text(),'ok');
    await Promise.all(pending);
    assert.equal(put,1);
  } finally {
    if(prior===undefined) delete globalThis.caches;
    else Object.defineProperty(globalThis,'caches',{configurable:true,writable:true,value:prior});
  }
});

import { readFile } from 'node:fs/promises';
test('production observability is sampled and redacts query strings', async () => {
  const config=JSON.parse(await readFile(new URL('../wrangler.production.jsonc',import.meta.url),'utf8'));
  assert.equal(config.observability.redact_query_string,true);
  assert.equal(config.observability.logs.enabled,true);
  assert.equal(config.observability.logs.head_sampling_rate,0.2);
  assert.equal(config.observability.traces.enabled,true);
  assert.equal(config.observability.traces.head_sampling_rate,0.05);
  assert.equal(config.version_metadata.binding,'PUBLIC_CACHE_VERSION');
  assert.notEqual(config.cache?.enabled,true);
});
