import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Home offers a persistent dark and light theme without a startup flash', async () => {
  const [html, source, themeInit, css] = await Promise.all([
    read('app/index.html'),
    read('src/app.js'),
    read('app/assets/theme-init.js'),
    Promise.all([read('app/assets/app.css'),read('app/assets/member-ui.css')]).then(parts=>parts.join('\n')),
  ]);

  assert.match(html, /theme-init\.js\?v=20260904-account2/);
  assert.ok((html.match(/data-theme-toggle/g) || []).length >= 2);
  assert.match(themeInit, /sautilink\.theme/);
  assert.match(themeInit, /let theme = 'light'/);
  assert.doesNotMatch(themeInit, /prefers-color-scheme/);
  assert.match(source, /const THEME_STORAGE_KEY = 'sautilink\.theme'/);
  assert.match(source, /localStorage\.setItem\(THEME_STORAGE_KEY, theme\)/);
  assert.match(source, /function toggleTheme\(\)/);
  assert.match(css, /:root\[data-theme="light"\]/);
  assert.match(css, /--native-bg:#111214/);
  assert.match(css, /--native-bg:#fff/);
  assert.match(css, /\.theme-toggle-moon/);
});

test('Home Sauti cards place plain captions above media with compact expansion', async () => {
  const source=await read('src/app.js'),css=await Promise.all([read('app/assets/app.css'),read('app/assets/member-ui.css')]).then(parts=>parts.join('\n'));
  assert.match(source,/const CAPTION_PREVIEW_LIMIT = 180/);assert.match(source,/function createSautiCaption\(value\)/);assert.match(source,/caption\.append\(text\)/);
  assert.match(source,/toggle\.dataset\.captionToggle = ''/);assert.match(source,/button\.textContent = expanded \? '...see more' : 'see less'/);
  const start=source.indexOf('function createSautiCard');assert.ok(source.indexOf('if (caption) main.append(caption);',start)<source.indexOf('main.append(mediaGallery);',start));
  assert.match(css,/\.sauti-caption-toggle,[^{}]*\{[^}]*color:var\(--native-muted\)/);
  assert.match(css,/\.sauti-card-footer\{[^}]*border:0;margin:0/);assert.match(css,/\.sauti-action\[data-sauti-action=save\]\{margin-left:auto/);
});

test('Home redesign preserves the approved verification badge contract and offline shell', async () => {
  const css=await Promise.all([read('app/assets/app.css'),read('app/assets/member-ui.css')]).then(parts=>parts.join('\n')),sw=await read('sw.js');
  assert.match(css,/\.verification-badge,[^{}]+\{[^}]*width:14px;height:14px/);
  assert.match(css,/\.profile-verified-badge\{width:22px;height:22px/);
  assert.match(sw,/sautilink-shell-v96/);assert.match(sw,/"\/app\/assets\/theme-init\.js"/);
});

test('Home videos start muted and pause when the viewer or page is hidden', async () => {
  const source = await read('src/app.js');

  assert.match(source, /const HOME_VIDEO_VISIBILITY_THRESHOLD = 0\.58/);
  assert.match(source, /new IntersectionObserver\([\s\S]*HOME_VIDEO_VISIBILITY_THRESHOLD/);
  assert.match(source, /if \(!gallery\.closest\('#member-view'\)\) return/);
  assert.match(source, /video\.dataset\.homeAutoplayVideo = '';\s*applyHomeVideoAudio\(video\)/);
  assert.match(source, /async function playHomeFeedVideo\(video\)/);
  assert.match(source, /video\.dataset\.autoplayMutedFallback = 'true'/);
  assert.doesNotMatch(source, /restoreHomeFeedAudioAfterInteraction/);
  assert.doesNotMatch(source, /video\.autoplay = true/, 'Home playback must be controlled by the foreground surface');
  assert.match(source, /if \(!canPlayHomeFeedVideos\(video\)\) video\.pause\(\)/);
  assert.match(source, /video\.loop = true/);
  assert.match(source, /document\.visibilityState !== 'hidden'/);
  assert.match(source, /if \(video !== activeVideo\) video\.pause\(\)/);
  assert.match(source, /visual\.controls = true;[\s\S]*visual\.autoplay = false/);
});

test('Home supports double tap to like without turning an existing like off', async () => {
  const [source, css] = await Promise.all([
    read('src/app.js'),
    Promise.all([read('app/assets/app.css'),read('app/assets/member-ui.css')]).then(parts=>parts.join('\n')),
  ]);

  assert.match(source, /const HOME_DOUBLE_TAP_WINDOW = 320/);
  assert.match(source, /function handleHomeFeedPointerUp\(event\)/);
  assert.match(source, /byId\('stream-feed'\)\.addEventListener\('pointerup', handleHomeFeedPointerUp\)/);
  assert.match(source, /if \(likeButton\.dataset\.active !== 'true'\) void toggleLike\(card, likeButton\)/);
  assert.match(source, /homeMediaOpenTimers\.delete\(media\)/);
  assert.match(source, /openHomeMediaAfterTap\(event, media\)/);
  assert.match(css, /button\{touch-action:manipulation/);
  assert.match(css, /\.sauti-double-tap-heart[\s\S]*pointer-events: none/);
  assert.match(css, /@keyframes sauti-heart-pop/);
});
