import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadFrame,downloadMotion,boundedExportBlob} from '../src/short-video-export.js';
test('video export preserves portrait, square and landscape ratios within the native 1920px boundary',()=>{
 assert.deepEqual(downloadFrame(1080,1920),{width:1080,height:1920});
 assert.deepEqual(downloadFrame(3840,2160),{width:1920,height:1080});
 assert.deepEqual(downloadFrame(1080,1080),{width:1080,height:1080});
 assert.throws(()=>downloadFrame(0,1080));
});
test('branding changes from top-left to bottom-right with a fade, preserving the native motion',()=>{
 assert.equal(downloadMotion(1,30).right,false);assert.equal(downloadMotion(9,30).right,true);
 assert.equal(downloadMotion(17,30).right,false);assert.equal(downloadMotion(0,30).alpha,0);
 assert.equal(downloadMotion(8,30).alpha,0);assert.ok(downloadMotion(1,30).alpha>.9);
 assert.equal(downloadMotion(2,4).right,true);
});
test('downloads reject denied, oversized, cancelled and empty sources before rendering',async()=>{
 const signal=new AbortController().signal;
 await assert.rejects(boundedExportBlob(new Response('denied',{status:403}),10,signal));
 await assert.rejects(boundedExportBlob(new Response('oversized'),2,signal),/larger video/);
 await assert.rejects(boundedExportBlob(new Response(''),10,signal),/empty/);
 const controller=new AbortController();controller.abort(Error('Account changed'));
 await assert.rejects(boundedExportBlob(new Response('test'),10,controller.signal),/Account changed/);
 assert.equal(await (await boundedExportBlob(new Response('test',{headers:{'Content-Type':'video/mp4'}}),10,signal)).text(),'test');
});
