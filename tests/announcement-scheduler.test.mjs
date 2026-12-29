import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {announcementSegments} from '../src/announcement-interactions.js';

async function schedulerFixture(){
 const source=await readFile(new URL('../src/worker-entry.js',import.meta.url),'utf8');
 const calls=[], errors=[], pending=[];
 const context={
  runStoriesAndStreamMaintenance:async()=>{calls.push('maintenance');},
  console:{error:(message)=>errors.push(message)}
 };
 runInNewContext(source.replace(/^import .*;\r?\n/gm,'').replace(/^export \{.*\} from .*;\r?\n/gm,'').replace('export default','this.worker ='),context);
 return {worker:context.worker,calls,errors,pending,ctx:{waitUntil:p=>pending.push(p)}};
}

test('existing platform cron ticks announcement engine independently of privacy rollout flag',async()=>{
 const {worker,calls,errors,pending,ctx}=await schedulerFixture();
 await worker.scheduled({scheduledTime:900000},{PRIVACY_SHARED_SCHEDULER_ENABLED:'false',
  ANNOUNCEMENTS_ENGINE:{tick:async()=>{calls.push('announcements');}},
  PRIVACY_SCHEDULER:{tick:async()=>{calls.push('privacy');}}
 },ctx);
 await Promise.all(pending);
 assert.deepEqual(calls,['maintenance','announcements']);
 assert.deepEqual(errors,[]);
});

test('announcement failure is isolated from media maintenance and privacy cron',async()=>{
 const {worker,calls,errors,pending,ctx}=await schedulerFixture();
 await worker.scheduled({scheduledTime:900000},{PRIVACY_SHARED_SCHEDULER_ENABLED:'true',
  ANNOUNCEMENTS_ENGINE:{tick:()=>{throw new Error('fixture failure');}},
  PRIVACY_SCHEDULER:{tick:async()=>{calls.push('privacy');}}
 },ctx);
 await Promise.all(pending);
 assert.deepEqual(calls,['maintenance','privacy']);
 assert.deepEqual(errors,['announcements_scheduler_tick_failed']);
});

test('staging without an announcement binding still runs maintenance',async()=>{
 const {worker,calls,errors,pending,ctx}=await schedulerFixture();
 await worker.scheduled({scheduledTime:900000},{},ctx);
 await Promise.all(pending);
 assert.deepEqual(calls,['maintenance']);
 assert.deepEqual(errors,[]);
});

test('localized linked words remain separate from plain personalized message text',()=>{
 const text='Hello Amina! Read our Privacy Policy and Terms of Service.';
 const parts=announcementSegments(text,[{text:'Privacy Policy',destination:'https://www.sautilink.com/privacy'},{text:'Terms of Service',destination:'https://www.sautilink.com/terms'}]);
 assert.equal(parts.map(p=>p.text).join(''),text);
 assert.deepEqual(parts.filter(p=>p.destination),[{text:'Privacy Policy',destination:'https://www.sautilink.com/privacy'},{text:'Terms of Service',destination:'https://www.sautilink.com/terms'}]);
 const sw='Soma Sera ya Faragha.';
 assert.deepEqual(announcementSegments(sw,[{text:'Sera ya Faragha',destination:'https://www.sautilink.com/privacy'}]).filter(p=>p.destination),[{text:'Sera ya Faragha',destination:'https://www.sautilink.com/privacy'}]);
 assert.deepEqual(announcementSegments(text,[{text:'Privacy Policy',destination:'javascript:alert(1)'}]),[{text}]);
});
