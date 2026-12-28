import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('All post action icons use the same 24px scale', async () => {
  const css=await read('app/assets/member-ui.css');
  assert.match(css,/\.sauti-action svg\{width:26px;height:26px/);
  assert.match(css,/\.profile-activity-action svg\{width:26px;height:26px/);
  assert.match(css,/\.sauti-action\{[^}]*min-height:32px/);
});

test('Production loads the updated post-action stylesheet with a fresh cache key', async () => {
  const build = await read('scripts/build-production-release.mjs');

  assert.match(build, /POST_ACTION_ICON_CSS_RELEASE = '20260914-instagram2'/);
  assert.match(build, /post-media-carousel\.css\?v=\$\{POST_ACTION_ICON_CSS_RELEASE\}/);
});
