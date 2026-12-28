import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import router from '../src/asset-router.js';
test('a Story permalink serves the authenticated app shell without exposing Story media in HTML',async()=>{
 const paths=[];const env={ASSETS:{fetch:async request=>{paths.push(new URL(request.url).pathname);return new Response('<html><body>App shell</body></html>',{headers:{'Content-Type':'text/html'}});}}};
 const response=await router.fetch(new Request('https://sautilink.com/stories/11111111-1111-4111-8111-111111111111'),env,{});
 assert.equal(response.status,200);assert.deepEqual(paths,['/app/']);assert.match(await response.text(),/App shell/);
});
test('Story routes include both public hostnames and leave the verification documentation routes with their existing owner',async()=>{
 const config=JSON.parse(await readFile(new URL('../wrangler.production.jsonc',import.meta.url),'utf8'));
 const routes=new Set(config.routes.map(row=>row.pattern));
 for(const host of ['sautilink.com','www.sautilink.com']){
  assert.ok(routes.has(host+'/stories/*'));assert.ok(routes.has(host+'/api/*'));
  assert.ok(!routes.has(host+'/verify'));assert.ok(!routes.has(host+'/verify/'));assert.ok(!routes.has(host+'/verify.html'));
 }
});
