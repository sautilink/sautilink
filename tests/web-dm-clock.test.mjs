import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
test('chat bubbles use a 24-hour clock, including midnight, under an English US locale',async()=>{
 const source=await readFile(new URL('../src/app.js',import.meta.url),'utf8'),start=source.indexOf('function renderDmTimeline('),end=source.indexOf('\n}',start);let options;
 const h={reconcileDmTimeline:(_feed,_messages,value)=>options=value,renderDirectMessage(){},dmCalendarKey(){},dmDayLabel(){},currentMemberId:'test',activeConversation:null,Date,Intl:{DateTimeFormat:class extends Intl.DateTimeFormat{constructor(_locale,config){super('en-US',{...config,timeZone:'UTC'});}}}};
 vm.runInNewContext(source.slice(start,end+2)+';renderDmTimeline({},[]);',h);
 assert.equal(options.formatTime('2026-12-28T18:05:00Z'),'18:05');assert.equal(options.formatTime('2026-12-28T00:05:00Z'),'00:05');assert.equal(options.formatTime('invalid'),null);
});
