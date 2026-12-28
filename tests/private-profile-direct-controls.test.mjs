import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handleTrustSafetyRequest } from '../src/trust-safety-api.js';

test('safety controls resolve a known non-discoverable participant with the viewer session',async(t)=>{
  const actor='11111111-1111-4111-8111-000000000001';
  const peer='11111111-1111-4111-8111-000000000002';
  let resolved=false;
  const calls=[];
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input);calls.push(url.pathname);
    assert.equal(init.headers.Authorization,'Bearer fixture-session');
    if(url.pathname==='/auth/v1/user')return Response.json({id:actor});
    if(url.pathname==='/rest/v1/social_profiles'){
      assert.equal(url.searchParams.get('username'),'eq.private_actor');
      assert.equal(url.searchParams.has('is_discoverable'),false);
      resolved=true;return Response.json([{id:peer,username:'private_actor',display_name:'Private Actor'}]);
    }
    if(url.pathname==='/rest/v1/social_blocks')return Response.json([]);
    assert.fail(`Unexpected request ${url.pathname}`);
  });
  const response=await handleTrustSafetyRequest(new Request('https://sautilink.com/api/safety/block/private_actor',{
    headers:{Authorization:'Bearer fixture-session'},
  }),{SAFETY_BLOCK_LIMITER:{limit:async()=>({success:true})}});
  assert.equal(response.status,200);assert.equal(resolved,true);
  assert.equal((await response.json()).data.display_name,'Private Actor');
  assert.deepEqual(calls,['/auth/v1/user','/rest/v1/social_profiles','/rest/v1/social_blocks']);
});

test('known-handle DM access uses RLS while account search keeps discovery filtering',async()=>{
  const source=await readFile(new URL('../src/app.js',import.meta.url),'utf8');
  const direct=source.slice(source.indexOf('async function startDirectMessageByUsername('),source.indexOf('async function sendDirectMessage('));
  assert.match(direct,/\.eq\('username', username\)/);
  assert.doesNotMatch(direct,/\.eq\('is_discoverable'/);
  assert.match(direct,/await openDirectConversation\(peer.id, peer.username\)/);
  const guest=await readFile(new URL('../src/guest-entry-gate.js',import.meta.url),'utf8');
  assert.match(guest,/is_discoverable: 'eq.true'/);
});
