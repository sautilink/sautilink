import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAnnouncementFeed,safeAnnouncementRoute,ANNOUNCEMENTS_PROTOCOL,announcementAutomaticallyVisible,applyAnnouncementDecision} from '../src/announcements-client.js';

test('a read ordinary notice stays available in inbox but cannot reopen banner or popup in a fresh session',()=>{
 const [row]=parseAnnouncementFeed({protocol:ANNOUNCEMENTS_PROTOCOL,items:[{id:'one',route:'/home',expires_in_ms:1200,mandatory:false,channels:{inbox:true,popup:true,banner:true},events:['read']}]},500);
 assert.equal(announcementAutomaticallyVisible(row),false);assert.equal(row.channels.inbox,true);
 assert.equal(announcementAutomaticallyVisible({...row,mandatory:true}),true);
 assert.equal(announcementAutomaticallyVisible({...row,mandatory:true,events:new Set(['acknowledged'])}),false);
 assert.equal(announcementAutomaticallyVisible({...row,events:new Set(['dismissed'])}),false);
});
test('announcement expiry uses the server TTL and monotonic client clock',()=>{
 const items=parseAnnouncementFeed({protocol:ANNOUNCEMENTS_PROTOCOL,items:[{id:'one',route:'/home',expires_in_ms:1200,events:['read'],body:'{{literal}}'}]},500);
 assert.equal(items[0].expires,1700);assert.equal(items[0].events.has('read'),true);assert.equal(items[0].body,'{{literal}}');
 assert.deepEqual(parseAnnouncementFeed({protocol:ANNOUNCEMENTS_PROTOCOL,items:[{id:'expired',route:'/home',expires_in_ms:0}]}),[]);
 assert.deepEqual(parseAnnouncementFeed({protocol:'future-unknown',items:[{}]}),[]);
});
test('member announcement routes cannot launch external sites or executable content',()=>{
 for(const route of ['https://example.com','//example.com','javascript:alert(1)','/home?next=evil','/home%0a','/u/../../evil','/home#fragment'])assert.equal(safeAnnouncementRoute(route),null);
 assert.equal(safeAnnouncementRoute('/u/sautilink'),'/u/sautilink');
});
test('policy decisions use explicit acceptance and cannot be dismissed by ordinary read receipts',()=>{
 const [row]=parseAnnouncementFeed({protocol:ANNOUNCEMENTS_PROTOCOL,items:[{id:'policy',route:'/notifications',expires_in_ms:1000,policy:{key:'privacy',version:'2'},mandatory:true,events:['read','acknowledged','dismissed'],actions:[{id:'accept',kind:'accept',label:'Accept'},{id:'decline',kind:'decline',label:'Decline'}]}]});
 assert.equal(announcementAutomaticallyVisible(row),true);
 assert.equal(announcementAutomaticallyVisible({...row,decision:'declined'}),true);
 assert.equal(announcementAutomaticallyVisible({...row,decision:'accepted'}),false);
 assert.deepEqual(parseAnnouncementFeed({protocol:ANNOUNCEMENTS_PROTOCOL,items:[{...row,actions:[],expires_in_ms:1000}]}),[]);
});
test('a refresh while a popup is open cannot leave an obsolete declined decision in the cached list',()=>{
 const popup={id:'policy',policy:{version:'1'},decision:'declined'};
 const refreshed=[{...popup},{id:'another-policy',decision:null}];
 applyAnnouncementDecision(refreshed,popup,'accepted');
 assert.equal(popup.decision,'accepted');assert.equal(refreshed[0].decision,'accepted');assert.equal(refreshed[1].decision,null);
 assert.equal(announcementAutomaticallyVisible(refreshed[0]),false);
});
