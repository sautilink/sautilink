import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('visitor profile presentation collapses owner-only activity rows', async () => {
  const source=await read('src/profile-controls.js');
  for(const id of ['profile-edit-button','profile-owner-dashboard-actions','profile-activity-tools','profile-activity-privacy'])assert.ok(source.includes(id));
  assert.match(source,/!owner/);
  assert.match(source,/enforceProfilePresentation\(\)/);
});

test('mobile profile activity stays attached to the profile and does not float the tab bar', async () => {
  const css=await read('app/assets/member-ui.css');
  assert.match(css,/\.profile-activity-tabs\{/);
  assert.match(css,/#member-view \[hidden\]/);
  assert.doesNotMatch(css,/\.profile-activity-tabs\{[^}]*position:fixed/);
  assert.match(css,/#profile-surface\{margin:0;padding:0/);
});

test('profile post cards keep their identity row visible before the post body on mobile', async () => {
  const source=await read('src/profile-activity.js'),css=await read('app/assets/member-ui.css');
  assert.match(source,/main\.append\(head\)/);
  assert.match(source,/head\.append\(authorName, handle, dot, time\)/);
  assert.match(css,/\.profile-activity-card-head\{/);
  assert.match(css,/\.profile-activity-author-name/);
  assert.match(css,/\.profile-activity-handle/);
});
