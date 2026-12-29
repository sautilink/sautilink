import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('WhatsApp-style Messages UI is isolated to the Messages surface', async () => {
  const source = await read('src/messages-whatsapp-ui.js');

  assert.match(source, /document\.getElementById\('messages-surface'\)/);
  assert.match(source, /attributeFilter: \['hidden'\]/);
  assert.match(source, /Prepare the inert shell while hidden/);
  assert.doesNotMatch(source, /visibilityObserver/);
  assert.doesNotMatch(source, /observe\(document\.body/);
  assert.doesNotMatch(source, /observe\(document\.documentElement/);
  assert.doesNotMatch(source, /supabase|service_role|sb_secret_|fetch\(/i);
  assert.doesNotMatch(source, /innerHTML\s*=/);
});

test('native thread has a bounded scroll region and contains long message content', async () => {
 const css=await read('app/assets/messages-whatsapp.css');
 assert.match(css,/#message-thread-feed[^}]*min-height:0[^}]*overflow-y:auto;overflow-x:hidden/);
 assert.match(css,/max-width:min\(79%,320px\)/);
 assert.match(css,/overflow-wrap:anywhere/);
 assert.match(css,/:has\(#message-thread:not\(\[hidden\]\)\) \.messages-wa-sidebar\{display:none/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
test('native header preserves the existing back action, unread counter and privacy disclosure', async () => {
 const source=await read('src/messages-whatsapp-ui.js'),html=await read('app/index.html');
 assert.match(source,/configureThreadBackButton\(document\.getElementById\('message-thread-back'\)\)/);
 assert.match(source,/Back to chats, \$\{count\} unread message/);
 assert.match(source,/Private messages are not end-to-end encrypted/);
 assert.match(source,/are rolling out soon/);
 assert.doesNotMatch(source,/getUserMedia|RTCPeerConnection/);
 assert.match(html,/Private messages are not end-to-end encrypted/);
});
test('new-message search reuses account search and chat settings preserve stored preferences', async () => {
 const source=await read('src/messages-whatsapp-ui.js'),presenter=await read('src/native-messages-presentation.js');
 assert.match(source,/openNativeNewMessage/);assert.match(source,/newForm\.hidden = true/);
 assert.match(presenter,/Search member/);assert.match(presenter,/searchMarker\.replaceWith\(search\)/);
 assert.match(source,/sautilink\.messages\.appearance\.v1\./);
 for(const label of ['Chat settings','Wallpaper','Chat bubble','Compact conversations','Privacy and safety'])assert.ok(source.includes(label));
 assert.match(source,/saved on this device/);
 assert.doesNotMatch(presenter,/fetch\(|supabase|\.submit\(/);
});

test('normal and production builds include the scoped Messages UI', async () => {
  const normalBuilder = await read('scripts/build-app.mjs');
  const productionBuilder = await read('scripts/build-production-release.mjs');

  assert.match(normalBuilder, /src\/messages-whatsapp-ui\.js/);
  assert.match(productionBuilder, /workerSource, 'messages-whatsapp-ui\.js'/);
});
