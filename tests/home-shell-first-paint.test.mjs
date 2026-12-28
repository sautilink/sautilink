import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Home chrome follows loader visibility without a persistent boot class', async () => {
  const html=await read('app/index.html'),css=await read('app/assets/member-ui.css');
  assert.match(html,/<body>/);assert.doesNotMatch(html,/app-booting/);
  assert.match(css,/body:not\(:has\(#member-view:not\(\[hidden\]\)\)\)/);
  assert.match(css,/\.mobile-nav/);
  assert.match(css,/\.mobile-header/);
});

test('first-paint mobile shell already matches the enhanced Home shell', async () => {
  const html=await read('app/index.html');
  assert.ok((await read('src/member61-shell.js')).includes("action('Menu','menu'"));
  assert.ok(html.includes('/app/assets/member-ui.css'));
  assert.ok(html.includes('data-mobile-shorts'));
  assert.doesNotMatch(html,/sauti-mobile-more-trigger|mobile-more-drawer-style/);
  const shell=await read('src/member61-shell.js');
  assert.match(shell,/replaceNavigationIcon/);
  assert.match(shell,/create-post|Create Post/);
  assert.match(shell,/Create Story/);
});
