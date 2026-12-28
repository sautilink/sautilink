import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Short Videos reuses the canonical Home feed and social actions', async () => {
  const source = await read('src/short-videos-feed.js');

  assert.match(source, /#member-view \.sauti-media-tile\[data-media-kind="video"\]\[data-open-media-id\]/);
  assert.match(source, /stream-more/);
  assert.match(source, /stream-load-more/);
  assert.match(source, /\[data-home-follow\]/);
  assert.match(source, /\[data-sauti-action=/);
  assert.doesNotMatch(source, /\[data-repost-toggle\]/);
  assert.match(source, /actionName === 'comments'/);
  assert.doesNotMatch(source, /createClient|supabase|fetch\(|XMLHttpRequest|WebSocket/i);
});

test('Short Videos exposes every video tile while loading protected media on demand', async () => {
  const [source, performanceTransform] = await Promise.all([
    read('src/short-videos-feed.js'),
    read('scripts/media-performance-source-transform.mjs'),
  ]);

  assert.doesNotMatch(
    source.split('\n')[1],
    /data-media-object-url/,
    'the source selector must not hide offscreen video tiles before their protected bytes load',
  );
  assert.match(source, /function requestMediaAround/);
  assert.match(source, /sautilink:request-media-load/);
  assert.match(source, /index \+ SHORT_VIDEO_PREFETCH_DISTANCE/);
  assert.match(source, /function shortVideoUrlForTile/);
  assert.match(source, /context: 'short'/);
  assert.match(source, /attributeFilter: \['data-active', 'data-pending', 'aria-busy', 'aria-label', 'disabled', 'data-following', 'data-media-object-url', 'data-media-poster-object-url'\]/);
  assert.match(source, /characterData: true/);
  assert.match(performanceTransform, /tile\.addEventListener\('sautilink:request-media-load', finish, \{ once: true \}\)/);
  assert.match(performanceTransform, /tile\.removeEventListener\('sautilink:request-media-load', finish\)/);
});

test('Short Videos attaches media only to the active slide and its next neighbor', async () => {
  const source = await read('src/short-videos-feed.js');
  const creation = source.slice(source.indexOf('function createShortVideoSlide'), source.indexOf('function syncSlideFromSource'));
  assert.doesNotMatch(creation, /video\.src\s*=/);
  assert.match(creation, /video\.preload = 'none'/);
  assert.match(source, /SHORT_VIDEO_PREFETCH_DISTANCE = 1/);
  assert.match(source, /slide\.classList\.contains\('active'\) \|\| slide\.classList\.contains\('prefetch'\)/);
  assert.match(source, /item\.classList\.toggle\('prefetch', position === index \+ 1\)/);
});

test('Short Videos carries profile identity and verification without inventing a second badge state', async () => {
  const source = await read('src/short-videos-feed.js');

  assert.match(source, /dataset\.authorUsername/);
  assert.match(source, /dataset\.authorName/);
  assert.match(source, /\.verification-badge/);
  assert.match(source, /cloneVerificationBadge/);
  assert.match(source, /\.sauti-card-avatar/);
  assert.match(source, /View @\$\{username\} profile/);
});

test('Short Videos renders a fresh eager avatar image with a visible fallback', async () => {
  const source = await read('src/short-videos-feed.js');

  assert.match(source, /sourceImage\?\.currentSrc \|\| sourceImage\?\.src/);
  assert.match(source, /image\.className = 'profile-avatar-photo'/);
  assert.match(source, /image\.loading = 'eager'/);
  assert.match(source, /fallback\.hidden = true/);
  assert.match(source, /fallback\.hidden = false/);
  assert.match(source, /image\.complete && image\.naturalWidth > 0/);
  assert.doesNotMatch(source, /source\.childNodes/);
});

test('Short Videos opens from the Home video tile without stealing player control clicks', async () => {
  const source = await read('src/short-videos-feed.js');

  assert.match(source, /event\.target\.closest\?\.\(HOME_VIDEO_TILE_SELECTOR\)/);
  assert.match(source, /event\.stopImmediatePropagation\(\)/);
  assert.match(source, /document\.addEventListener\('click',[\s\S]*true\)/);
  assert.doesNotMatch(source, /touchstart|touchmove|pointerdown|pointermove/i);
});

test('Short Videos is a vertical snap feed with a professional end state', async () => {
  const css = await read('app/assets/short-videos-feed.css');
  const source = await read('src/short-videos-feed.js');

  assert.match(css, /height:\s*100dvh/);
  assert.match(css, /scroll-snap-type:\s*y mandatory/);
  assert.match(css, /scroll-snap-align:\s*start/);
  assert.match(css, /touch-action:\s*pan-y/);
  assert.match(css, /\.sauti-short-actions/);
  assert.match(css, /\.sauti-short-profile/);
  assert.match(source, /streamMore && streamMore\.hidden/);
  assert.match(source, /You’re all caught up\./);
  assert.match(source, /You’ve seen the latest short videos for now\./);
  assert.doesNotMatch(css, /\.mobile-nav|\.mobile-header/);
});

test('Short Videos owns audible playback while open and leaves Home paused on close', async () => {
  const [source, app] = await Promise.all([
    read('src/short-videos-feed.js'),
    read('src/app.js'),
  ]);

  assert.match(source, /sautiShortVideosPaused/);
  assert.match(source, /sautiUserPaused/);
  assert.match(source, /pauseHomePlayback\(\)/);
  assert.match(source, /restoreHomePlayback\(\)/);
  assert.match(source, /pauseShortVideos\(\)/);
  assert.match(source, /pausePlaybackOutsideShortVideos/);
  assert.match(source, /document\.addEventListener\('play',[\s\S]*event\.target\.pause\(\)/);
  assert.doesNotMatch(source, /previous\?\.video\.play/);
  assert.match(app, /document\.documentElement\.classList\.contains\('sauti-short-videos-open'\)/);
});

test('Short Videos has canonical deep links without adding one history entry per swipe', async () => {
  const [source, app, router, worker, config, redirects] = await Promise.all([
    read('src/short-videos-feed.js'),
    read('src/app.js'),
    read('src/asset-router.js'),
    read('sw.js'),
    read('wrangler.production.jsonc'),
    read('_redirects'),
  ]);

  assert.match(source, /return postId \? `\/videos\/\$\{encodeURIComponent\(postId\)\}` : '\/videos'/);
  assert.match(source, /window\.history\.pushState\(state, '', nextPath\)/);
  assert.match(source, /window\.history\.replaceState\(state, '', nextPath\)/);
  assert.match(source, /pendingOpenRequest/);
  assert.match(source, /continuePendingOpen/);
  assert.match(source, /sautilink:share-short-video/);
  assert.match(app, /function readShortVideoRoute/);
  assert.match(app, /requestShortVideosFromTab\(shortVideoRoute\.postId/);
  assert.match(router, /CLEAN_VIDEO_ROUTE/);
  assert.match(worker, /\|videos/);
  assert.match(config, /sautilink\.com\/videos\*/);
  assert.match(config, /www\.sautilink\.com\/videos\*/);
  assert.match(redirects, /\/videos\/\* \/app\/ 200/);
});

test('Short Videos starts with audio on by default', async () => {
  const source = await read('src/short-videos-feed.js');

  assert.match(source, /video\.muted = false/);
  assert.match(source, /video\.defaultMuted = false/);
  assert.match(source, /video\.volume = sourceVideo\?\.volume > 0 \? sourceVideo\.volume : 1/);
  assert.doesNotMatch(source, /sourceVideo\?\.muted \?\? true/);
});

test('normal and production builds both inject Short Videos after existing media behavior', async () => {
  const normalBuild = await read('scripts/build-app.mjs');
  const productionBuild = await read('scripts/build-production-release.mjs');

  for (const source of [normalBuild, productionBuild]) {
    assert.match(source, /post-media-carousel\.js/);
    assert.match(source, /short-videos-feed\.js/);
    assert.match(source, /sautilink-video-player\.js/);
  }
});
