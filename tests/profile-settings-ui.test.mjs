import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('profile editor and settings refresh is presentation-only and preserves controls', async () => {
  const shell=await read('app/index.html'),source=await read('src/app.js'),css=await read('app/assets/member-ui.css');
  assert.match(shell,/id="profile-editor" role="dialog" aria-modal="true"/);
  assert.match(css,/\.settings-profile-card/);assert.match(css,/\.native-menu-row/);
  assert.match(source,/document\.body\.classList\.add\('profile-editor-open'\)/);
  assert.match(source,/document\.body\.classList\.remove\('profile-editor-open'\)/);
  for(const id of ['profile-name-form','profile-username-form','profile-form','settings-discoverable','settings-external-indexing','settings-read-receipts','settings-activity-status','settings-dm-access'])assert.ok(shell.includes(`id="${id}"`));
  assert.doesNotMatch(css,/supabase|fetch\(|service_role/i);
});

test('profile activity presents comments terminology to members', async () => {
  const source = await read('src/profile-activity.js');
  assert.match(source, /replies: 'Comments'/);
  assert.doesNotMatch(source, /replies: 'Replies'/);
});
