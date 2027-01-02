import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Rooms is the canonical user-facing community brand', async () => {
  const [html, source, rooms, router, packageJson, production, serviceWorker] = await Promise.all([
    read('app/index.html'),
    read('src/app.js'),
    read('src/rooms-platform.js'),
    read('src/asset-router.js'),
    read('package.json'),
    read('wrangler.production.jsonc'),
    read('sw.js'),
  ]);

  const userFacingShell = html.replace('settings-notify-sautify', 'settings-notify-community');
  assert.match(html, /data-member-view="circles"[\s\S]*?<span>Rooms<\/span>/);
  assert.match(html, /data-member-view="circles" aria-label="Rooms"/);
  assert.match(html, /data-room-icon="true"/);
  assert.match(html, /<section class="circles-surface"[^>]+aria-label="Rooms"/);
  assert.match(html, /<h3>Room posts<\/h3>/);
  assert.doesNotMatch(userFacingShell, /\bSautify\b|\/sautify\//);

  assert.match(source, /return slug \? `\/rooms\/\$\{encodeURIComponent\(slug\)\}` : '\/rooms'/);
  assert.match(source, /rooms\|sautify/);
  assert.match(rooms, /textContent = 'Rooms'/);
  assert.match(rooms, /textContent = 'Create Room'/);
  assert.match(rooms, /Room username/);
  assert.match(rooms, /\/rooms\//);
  assert.match(rooms, /roomIconMarkup/);
  assert.match(rooms, /Sautify\\b\/g, 'Room'/);
  assert.doesNotMatch(rooms, /roomInitialCanonicalPath|roomLegacyPath/);
  assert.match(serviceWorker, /sautilink-shell-v97/);

  assert.match(router, /rooms\|sautify\|circles/);
  assert.match(router, /CLEAN_ROOM_ROUTE/);
  assert.match(production, /sautilink\.com\/rooms\*/);
  assert.match(production, /www\.sautilink\.com\/rooms\*/);
  assert.match(packageJson, /--inject:\.\/src\/rooms-platform\.js/);
  assert.match(packageJson, /--inject:\.\/src\/rooms-invitations\.js/);

  // Internal persistence names intentionally remain stable to avoid a destructive data migration.
  assert.match(rooms, /social_circles/);
  assert.match(rooms, /social_circle_members/);
});

test('Rooms runtime modules are wired into both app and isolated production bundles', async () => {
  const [builder, productionBuilder, bundle] = await Promise.all([
    read('scripts/build-app.mjs'),
    read('scripts/build-production-release.mjs'),
    read('app/assets/app.js'),
  ]);

  for (const modulePath of [
    'rooms-platform.js',
    'rooms-invitations-style.js',
    'rooms-invitations.js',
  ]) {
    const pattern = new RegExp(modulePath.replaceAll('.', '\\.'));
    assert.match(builder, pattern);
    assert.match(productionBuilder, pattern);
  }

  // npm run check builds the app before tests, so these assertions prove the
  // Rooms runtime made it into the checked-in/staging app artifact too.
  assert.match(bundle, /Technology & AI/);
  assert.match(bundle, /rooms-chat\.css/);
  assert.doesNotMatch(bundle, /rooms-invitations\.css|\/assets\/rooms\.css/);
  assert.match(bundle, /The Room invitation could not be updated/);
});

test('Room creation exposes discovery, privacy and permission choices', async () => {
  const rooms = await read('src/rooms-platform.js');

  for (const category of ['technology', 'learning', 'marketplace', 'creators', 'fashion', 'friends-community']) {
    assert.match(rooms, new RegExp(`'${category}'`));
  }
  assert.match(rooms, /Public — anyone can discover/);
  assert.match(rooms, /Private — discoverable, but posts are members only/);
  assert.match(rooms, /Admins & moderators only/);
  assert.match(rooms, /Cover photo/);
  assert.match(rooms, /Room usernames use 3–50 lowercase letters/);
});

test('Composer keeps native Create Post and Publish language', async () => {
  const html = await read('app/index.html');
  const source = await read('src/app.js');
  const preview = await read('preview-src/app-shell/App.jsx');

  assert.match(html, /<span>Create Post<\/span>/);
  assert.match(html, /id="sauti-submit"[^>]*>Post<\/button>/);
  assert.doesNotMatch(html, /Share a Sauti/);
  assert.doesNotMatch(source, /Share a Sauti/);
  assert.doesNotMatch(preview, /Share a Sauti/);
  assert.match(source, /navigator\.onLine \? 'Publish' : 'Save draft'/);
  assert.match(source, /submit\.replaceChildren\(memberIcon\('send'\)/);
});
