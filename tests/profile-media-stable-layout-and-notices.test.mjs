import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('profile media reserves its frame before protected files arrive', async () => {
  const source=await read('src/profile-activity.js'),transform=await read('scripts/post-media-source-transform.mjs'),css=await read('app/assets/member-ui.css');
  assert.match(source,/const rows=\(Array\.isArray\(mediaRows\)\?mediaRows:\[\]\)\.slice\(0,10\)/);assert.match(source,/window\.SautiLinkPostMedia\?\.hydrate\(postId,gallery,metadata\)/);
  assert.match(transform,/mediaRows/);assert.match(transform,/--single-media-aspect-ratio/);
  assert.match(css,/aspect-ratio:var\(--single-media-aspect-ratio,2\/3\)/);
  assert.match(css,/\.sauti-media-tile>img,\.sauti-media-tile>video\{[^}]*width:100%;height:100%/);
});

test('success confirmations have no bottom toast while errors remain visible', async () => {
  const [html, css, source, room, invites, images, share, editor] = await Promise.all([
    read('app/index.html'),
    read('app/assets/app.css'),
    read('src/app.js'),
    read('src/rooms-platform.js'),
    read('src/rooms-invitations.js'),
    read('src/room-post-images.js'),
    read('src/rooms-facebook-ui.js'),
    read('src/post-edit.js'),
  ]);

  assert.doesNotMatch(html, /id="toast"/);
  assert.doesNotMatch(css, /\.toast\s*\{/);
  assert.match(html, /id="action-error"[^>]*role="alert"/);
  assert.match(source, /if \(type !== 'error' \|\| !actionError\) return/);
  assert.match(source, /window\.__sautilinkShowActionError/);
  for (const module of [room, invites, images, share, editor]) {
    assert.doesNotMatch(module, /(?:getElementById|roomPostNode|roomFbById|roomById)\(['"]toast['"]\)/);
  }
});
