import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { handleSautiMediaRequest, sautiMediaObjectKeys, sautiVideoPosterObjectKey } from '../src/sauti-media-api.js';
import { transformMediaPerformanceSource } from '../scripts/media-performance-source-transform.mjs';
import { transformPostMediaSource } from '../scripts/post-media-source-transform.mjs';

const MEDIA_ID = '123e4567-e89b-42d3-a456-426614174000';
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('video media session renews while visible playback remains on the page', async () => {
  const appPath = new URL('../src/app.js', import.meta.url).pathname;
  const source = await read('src/app.js');
  const transformed = transformMediaPerformanceSource(appPath, transformPostMediaSource(appPath, source));
  const start = transformed.indexOf('const SAUTI_MEDIA_VARIANT_WIDTHS =');
  const end = transformed.indexOf('function selectSautiMediaVariantWidth(', start);
  assert.ok(start >= 0 && end > start);

  const timers = new Map();
  const listeners = new Map();
  let now = 0;
  let nextTimer = 1;
  let sessionPosts = 0;
  const document = {
    hidden: false,
    querySelector: () => ({}),
    addEventListener(name, listener) { listeners.set(name, listener); },
  };
  const window = {
    location: { origin: 'https://sautilink.com' },
    setTimeout(callback) { const id = nextTimer++; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  const context = vm.createContext({
    window, document, URL, AbortController,
    Date: { now: () => now },
    currentAuthorizationHeader: async () => ({ Authorization: 'Bearer test.token.value' }),
    fetch: async (_url, options) => {
      if (options.method === 'POST') sessionPosts++;
      return new Response(null, { status: 204 });
    },
  });
  vm.runInContext(transformed.slice(start, end), context);
  const fireNextTimer = () => {
    const [id, callback] = timers.entries().next().value;
    timers.delete(id);
    callback();
  };

  await window.SautiLinkVideoMediaSession.ensure();
  assert.equal(sessionPosts, 1);
  now += 4 * 60 * 1000;
  fireNextTimer();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sessionPosts, 2);

  document.hidden = true;
  now += 4 * 60 * 1000;
  fireNextTimer();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sessionPosts, 2);
  document.hidden = false;
  listeners.get('visibilitychange')();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sessionPosts, 3);

  await vm.runInContext('clearSautiVideoSession()', context);
  assert.equal(timers.size, 0);
});

async function mediaSessionHarness() {
  const appPath = new URL('../src/app.js', import.meta.url).pathname;
  const source = await read('src/app.js');
  const transformed = transformMediaPerformanceSource(appPath, transformPostMediaSource(appPath, source));
  const start = transformed.indexOf('const SAUTI_MEDIA_VARIANT_WIDTHS =');
  const end = transformed.indexOf('function selectSautiMediaVariantWidth(', start);
  const timers = new Map(), listeners = new Map(), videos = [], requests = [];
  let now = 0, timerId = 0, pendingResponse, responder, authorizationReader, authCallback;
  let authorization = 'Bearer synthetic.test.token', authorizationReads = 0;
  const document = {
    hidden: false,
    querySelector(selector) {
      // Minimal attribute-selector semantics: an HLS MediaSource is a blob URL,
      // while its protected transport is identified by the production marker.
      return videos.find((video) => selector.split(',').some((part) => {
        const match = /^video\[([a-z-]+)(\*?=)"([^"]*)"\]$/.exec(part.trim());
        if (!match) throw new Error(`Unsupported fixture selector: ${part}`);
        const value = video[match[1]] || '';
        return match[2] === '*=' ? value.includes(match[3]) : value === match[3];
      })) || null;
    },
    addEventListener(name, listener) { listeners.set(name, listener); },
  };
  const window = {
    location: { origin: 'https://sautilink.com' },
    setTimeout(callback, delay) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout(id) { timers.delete(id); },
  };
  const context = vm.createContext({
    window, document, URL, AbortController, Date: { now: () => now },
    supabase: { auth: { onAuthStateChange(callback) { authCallback = callback; } } },
    currentAuthorizationHeader: async () => {
      authorizationReads++;
      return authorizationReader ? authorizationReader() : { Authorization: authorization };
    },
    fetch: async (url, options) => {
      assert.equal(url, '/api/sauti-media/session');
      requests.push(options);
      return responder ? responder(options) : pendingResponse || new Response(null, { status: 204 });
    },
  });
  vm.runInContext(transformed.slice(start, end), context);
  const authStart = transformed.indexOf('supabase.auth.onAuthStateChange((event, session) => {');
  const authEnd = transformed.indexOf("\n  if (event === 'PASSWORD_RECOVERY')", authStart);
  assert.ok(authStart >= 0 && authEnd > authStart);
  // Execute the production callback's media-session prefix without unrelated UI.
  vm.runInContext(`${transformed.slice(authStart, authEnd)}\n});`, context);
  return {
    window, document, videos, requests, timers,
    advance(ms) { now += ms; },
    pending(response) { pendingResponse = response; },
    respondWith(callback) { responder = callback; },
    authorize(value) { authorization = value; },
    readAuthorizationWith(callback) { authorizationReader = callback; },
    get authorizationReads() { return authorizationReads; },
    authEvent(event, token) { return authCallback(event, token ? { access_token: token } : null); },
    get readyUntil() { return vm.runInContext('sautiVideoSessionReadyUntil', context); },
    clear() { return vm.runInContext('clearSautiVideoSession()', context); },
    fireTimer(delay) {
      const [id, timer] = [...timers.entries()].find(([, timer]) => delay === undefined || timer.delay === delay);
      timers.delete(id); timer.callback();
    },
    visible() { document.hidden = false; listeners.get('visibilitychange')(); },
    async close() { pendingResponse = null; responder = null; await vm.runInContext('clearSautiVideoSession()', context); },
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((finish) => { resolve = finish; });
  return { promise, resolve };
}

test('HLS blob players keep the protected media cookie refreshed and renew on visibility return', async () => {
  const h = await mediaSessionHarness();
  try {
    h.videos.push({ src: 'blob:current-hls-player', 'data-sauti-stream-managed': 'true' });
    await h.window.SautiLinkVideoMediaSession.ensure();
    h.advance(4 * 60 * 1000); h.fireTimer();
    await new Promise(setImmediate);
    assert.equal(h.requests.length, 2, 'HLS MediaSource URLs still require a current media-session cookie');
    h.document.hidden = true;
    h.advance(4 * 60 * 1000); h.fireTimer();
    await new Promise(setImmediate);
    assert.equal(h.requests.length, 2, 'hidden players do not refresh in the background');
    h.visible(); await new Promise(setImmediate);
    assert.equal(h.requests.length, 3, 'returning to an HLS-only page refreshes its cookie');
    delete h.videos[0]['data-sauti-stream-managed'];
    h.advance(4 * 60 * 1000); h.fireTimer();
    await new Promise(setImmediate);
    assert.equal(h.requests.length, 3, 'an ordinary local blob does not keep a protected-media session alive');
  } finally { await h.close(); }
});

test('a rejected media cookie can be refreshed once despite the local ready window and concurrent callers join', async () => {
  const h = await mediaSessionHarness();
  try {
    await h.window.SautiLinkVideoMediaSession.ensure();
    h.advance(1000);
    await h.window.SautiLinkVideoMediaSession.ensure();
    assert.equal(h.requests.length, 1, 'ordinary callers retain the readiness window');
    let finish;
    h.pending(new Promise((resolve) => { finish = resolve; }));
    const first = h.window.SautiLinkVideoMediaSession.ensure({ force: true });
    const second = h.window.SautiLinkVideoMediaSession.ensure({ force: true });
    const ordinary = h.window.SautiLinkVideoMediaSession.ensure();
    await new Promise(setImmediate);
    assert.equal(h.requests.length, 2, 'one fresh authenticated cookie request serves all concurrent callers');
    finish(new Response(null, { status: 204 }));
    await Promise.all([first, second, ordinary]);
    assert.equal(h.requests.every((request) => request.credentials === 'same-origin'), true);
    assert.equal(h.requests.every((request) => request.headers.Authorization === 'Bearer synthetic.test.token'), true);
  } finally { await h.close(); }
});

test('clearing the media session aborts account A and late completion cannot satisfy account B', async () => {
  const h = await mediaSessionHarness();
  const oldPost = deferred();
  try {
    h.authorize('Bearer synthetic-account-A');
    h.respondWith((options) => options.method === 'POST' && options.headers.Authorization.endsWith('-A')
      ? oldPost.promise : new Response(null, { status: 204 }));
    const first = h.window.SautiLinkVideoMediaSession.ensure({ force: true }).catch((error) => error);
    await new Promise(setImmediate);
    h.authorize('');
    await h.clear();
    oldPost.resolve(new Response(null, { status: 204 }));
    await first;
    assert.equal(h.readyUntil, 0, 'a cleared request cannot restore the readiness window');
    assert.equal(h.timers.size, 0, 'a cleared request cannot reschedule refresh');
    assert.equal(h.requests[0].signal.aborted, true, 'the old cookie POST is actually aborted');
    h.authorize('Bearer synthetic-account-B');
    await h.window.SautiLinkVideoMediaSession.ensure();
    assert.deepEqual(h.requests.map((request) => [request.method, request.headers?.Authorization]), [
      ['POST', 'Bearer synthetic-account-A'], ['DELETE', undefined], ['POST', 'Bearer synthetic-account-B'],
    ]);
  } finally { oldPost.resolve(new Response(null, { status: 204 })); await h.close(); }
});

test('late account A finalization cannot clear or replace account B pending request', async () => {
  const h = await mediaSessionHarness();
  const oldPost = deferred(), newPost = deferred();
  try {
    h.authorize('Bearer synthetic-account-A');
    h.respondWith((options) => options.method === 'DELETE' ? new Response(null, { status: 204 })
      : options.headers.Authorization.endsWith('-A') ? oldPost.promise : newPost.promise);
    const first = h.window.SautiLinkVideoMediaSession.ensure().catch((error) => error);
    await new Promise(setImmediate);
    await h.clear();
    h.authorize('Bearer synthetic-account-B');
    const second = h.window.SautiLinkVideoMediaSession.ensure();
    await new Promise(setImmediate);
    oldPost.resolve(new Response(null, { status: 204 }));
    await first;
    const joined = h.window.SautiLinkVideoMediaSession.ensure({ force: true });
    await new Promise(setImmediate);
    assert.equal(h.requests.filter((request) => request.method === 'POST').length, 2,
      'ordinary and forced B callers join the active B request after A settles');
    assert.equal(h.readyUntil, 0, 'the unfinished B request cannot be made ready by A');
    newPost.resolve(new Response(null, { status: 204 }));
    await Promise.all([second, joined]);
    assert.ok(h.readyUntil > 0);
  } finally {
    oldPost.resolve(new Response(null, { status: 204 }));
    newPost.resolve(new Response(null, { status: 204 }));
    await h.close();
  }
});

test('media readiness and in-flight dedup follow the current authorization even without an auth event', async () => {
  const h = await mediaSessionHarness();
  const oldPost = deferred();
  try {
    h.authorize('Bearer synthetic-account-A');
    await h.window.SautiLinkVideoMediaSession.ensure();
    h.authorize('Bearer synthetic-account-B');
    await h.window.SautiLinkVideoMediaSession.ensure();
    assert.deepEqual(h.requests.map((request) => request.headers.Authorization), [
      'Bearer synthetic-account-A', 'Bearer synthetic-account-B',
    ], 'an unexpired local window must not reuse the previous account cookie');
    h.authorize('Bearer synthetic-account-C');
    h.respondWith((options) => options.headers?.Authorization.endsWith('-C')
      ? oldPost.promise : new Response(null, { status: 204 }));
    const old = h.window.SautiLinkVideoMediaSession.ensure().catch((error) => error);
    await new Promise(setImmediate);
    h.authorize('Bearer synthetic-account-D');
    await h.window.SautiLinkVideoMediaSession.ensure();
    assert.equal(h.requests[2].signal.aborted, true);
    assert.equal(h.requests[3].headers.Authorization, 'Bearer synthetic-account-D');
    oldPost.resolve(new Response(null, { status: 204 }));
    await old;
  } finally { oldPost.resolve(new Response(null, { status: 204 })); await h.close(); }
});

test('auth lifecycle invalidation stays synchronous and rejects an older pending authorization read', async () => {
  const h = await mediaSessionHarness();
  const authRead = deferred();
  try {
    h.readAuthorizationWith(() => authRead.promise);
    const first = h.window.SautiLinkVideoMediaSession.ensure().catch((error) => error);
    const readsBeforeEvent = h.authorizationReads;
    assert.equal(h.authEvent('SIGNED_OUT'), undefined);
    assert.equal(h.authEvent('SIGNED_IN', 'synthetic-account-B'), undefined);
    assert.equal(h.authorizationReads, readsBeforeEvent, 'auth callbacks must not call getSession inline');
    h.readAuthorizationWith(null);
    h.authorize('Bearer synthetic-account-B');
    await h.window.SautiLinkVideoMediaSession.ensure();
    authRead.resolve({ Authorization: 'Bearer synthetic-account-A' });
    await first;
    assert.deepEqual(h.requests.map((request) => request.headers.Authorization), ['Bearer synthetic-account-B'],
      'a delayed authorization read from before signout cannot start an A POST or disturb B');
    const readsAfterEnsure = h.authorizationReads;
    assert.equal(h.authEvent('TOKEN_REFRESHED', 'synthetic-account-B-refreshed'), undefined);
    assert.equal(h.authorizationReads, readsAfterEnsure);
    assert.equal(h.readyUntil, 0, 'a changed session token invalidates cookie readiness synchronously');
  } finally { authRead.resolve({ Authorization: 'Bearer synthetic-account-A' }); await h.close(); }
});

test('a delayed older authorization read cannot supersede a newer account without a lifecycle event', async () => {
  const h = await mediaSessionHarness();
  const oldRead = deferred();
  try {
    h.readAuthorizationWith(() => oldRead.promise);
    const first = h.window.SautiLinkVideoMediaSession.ensure().catch((error) => error);
    h.readAuthorizationWith(null);
    h.authorize('Bearer synthetic-account-B');
    await h.window.SautiLinkVideoMediaSession.ensure();
    oldRead.resolve({ Authorization: 'Bearer synthetic-account-A' });
    await first;
    assert.deepEqual(h.requests.map((request) => request.headers.Authorization), ['Bearer synthetic-account-B']);
  } finally { oldRead.resolve({ Authorization: 'Bearer synthetic-account-A' }); await h.close(); }
});

test('a new account waits for the pending cookie DELETE before issuing its POST', async () => {
  const h = await mediaSessionHarness();
  const deletion = deferred();
  try {
    await h.window.SautiLinkVideoMediaSession.ensure();
    h.respondWith((options) => options.method === 'DELETE' ? deletion.promise : new Response(null, { status: 204 }));
    const cleared = h.clear();
    h.authorize('Bearer synthetic-account-B');
    const next = h.window.SautiLinkVideoMediaSession.ensure();
    await new Promise(setImmediate);
    assert.deepEqual(h.requests.map((request) => request.method), ['POST', 'DELETE'],
      'a late DELETE must finish before a fresh cookie is issued');
    deletion.resolve(new Response(null, { status: 204 }));
    await Promise.all([cleared, next]);
    assert.deepEqual(h.requests.map((request) => request.method), ['POST', 'DELETE', 'POST']);
    assert.equal(h.requests[2].headers.Authorization, 'Bearer synthetic-account-B');
  } finally { deletion.resolve(new Response(null, { status: 204 })); await h.close(); }
});

test('a stalled cookie POST has a bounded deadline, aborts, and allows a later authenticated retry', async () => {
  const h = await mediaSessionHarness();
  const stalled = deferred();
  try {
    h.pending(stalled.promise);
    const first = h.window.SautiLinkVideoMediaSession.ensure().catch((error) => error);
    await new Promise(setImmediate);
    h.fireTimer(8000);
    const failure = await first;
    assert.equal(failure.message, 'MEDIA_SESSION_CANCELLED');
    assert.equal(h.requests[0].signal.aborted, true);
    assert.equal(h.readyUntil, 0);
    h.pending(null);
    await h.window.SautiLinkVideoMediaSession.ensure();
    stalled.resolve(new Response(null, { status: 204 }));
    await new Promise(setImmediate);
    assert.equal(h.requests.length, 2);
    assert.ok(h.readyUntil > 0);
  } finally { stalled.resolve(new Response(null, { status: 204 })); await h.close(); }
});

test('a stalled Home stream switches to an authorized blob and keeps the viewer URL usable', async () => {
  const appPath = new URL('../src/app.js', import.meta.url).pathname;
  const source = await read('src/app.js');
  const transformed = transformMediaPerformanceSource(appPath, transformPostMediaSource(appPath, source));
  const start = transformed.indexOf('function enableSautiVideoBlobFallback(');
  const end = transformed.indexOf('function revokeHomeFeedMediaObjectUrls(', start);
  assert.ok(start >= 0 && end > start);

  let callback;
  let loaded;
  const events = [];
  const video = {
    src: `https://sautilink.com/api/sauti-media/${MEDIA_ID}?quality=360`,
    isConnected: true,
    readyState: 0,
    paused: false,
    dataset: {},
    addEventListener(name, listener) { if (name === 'loadedmetadata') loaded = listener; },
    load() {},
    dispatchEvent(event) { events.push(event.type); },
  };
  const button = { dataset: {} };
  const context = vm.createContext({
    window: { setTimeout(fn) { callback = fn; return 1; }, clearTimeout() {} },
    URL: { revokeObjectURL() {} },
    CustomEvent: class { constructor(type) { this.type = type; } },
    getVideoAutoplayPreference: () => true,
    syncHomeFeedVideoPlayback() {},
    fetchSautiMediaBlobUrl: async () => 'blob:working-video',
  });
  vm.runInContext(transformed.slice(start, end), context);
  vm.runInContext('enableSautiVideoBlobFallback', context)(video, button, MEDIA_ID);
  assert.equal(typeof loaded, 'function');
  await callback();
  assert.equal(video.src, 'blob:working-video');
  assert.equal(button.dataset.mediaObjectUrl, 'blob:working-video');
  assert.equal(button.dataset.mediaStreaming, 'blob-fallback');
  assert.equal(video.dataset.sautiBlobFallback, 'true');
  assert.deepEqual(events, ['sautilink:video-blob-fallback']);
});

test('transformed composer previews retain video streaming, image blobs and exact draft-item cleanup', async () => {
  const appPath = new URL('../src/app.js', import.meta.url).pathname;
  const source = await read('src/app.js');
  const transformed = transformMediaPerformanceSource(appPath, transformPostMediaSource(appPath, source));
  const start = transformed.indexOf('async function ensureComposerMediaPreview(');
  const end = transformed.indexOf('function createComposerMediaPreview(', start);
  assert.ok(start >= 0 && end > start);
  const requests = []; const renders = []; const revoked = [];
  const request = (kind, id, quality) => new Promise((resolve) => requests.push({ kind, id, quality, resolve }));
  const context = vm.createContext({
    composerMedia: [],
    fetchSautiVideoStreamUrl: (id, quality) => request('stream', id, quality),
    fetchSautiMediaBlobUrl: (id) => request('blob', id),
    syncComposerMediaPreview: (item, host) => renders.push({ item, host }),
    URL: { revokeObjectURL: (url) => revoked.push(url) },
  });
  vm.runInContext(transformed.slice(start, end), context);
  const preview = vm.runInContext('ensureComposerMediaPreview', context);
  for (const mediaKind of ['video', 'image']) {
    const item = { id: `${mediaKind}-id`, localId: 'retained', mediaKind, localUrl: '' };
    const host = { isConnected: true };
    context.composerMedia = [item];
    const pending = preview(item, host);
    await preview(item, host);
    assert.equal(requests.length, 1, 'repeated render must not duplicate the pending fetch');
    const fetch = requests.shift();
    assert.equal(fetch.kind, mediaKind === 'video' ? 'stream' : 'blob');
    assert.equal(fetch.id, item.id);
    assert.equal(fetch.quality, mediaKind === 'video' ? 'original' : undefined);
    const url = mediaKind === 'video' ? 'https://sautilink.com/api/sauti-media/video-id' : 'blob:image';
    fetch.resolve(url); await pending;
    assert.equal(item.localUrl, url);
    assert.deepEqual(renders.pop(), { item, host });
    assert.equal(host.composerPreviewPending, undefined);
  }
  const item = { id: 'old-id', localId: 'same-local-id', mediaKind: 'image', localUrl: '' };
  const host = { isConnected: true };
  context.composerMedia = [item];
  const stale = preview(item, host);
  const replacement = { ...item, id: 'new-id', localUrl: 'blob:new-draft' };
  context.composerMedia = [replacement];
  requests.shift().resolve('blob:old-draft'); await stale;
  assert.deepEqual(revoked, ['blob:old-draft']);
  assert.equal(replacement.localUrl, 'blob:new-draft');
  assert.equal(item.localUrl, '');
  assert.equal(renders.length, 0);
  assert.equal(host.composerPreviewPending, undefined);
  context.composerMedia = [item];
  const superseded = preview(item, host);
  item.localUrl = 'blob:cached-preview';
  requests.shift().resolve('blob:duplicate-preview'); await superseded;
  assert.deepEqual(revoked, ['blob:old-draft', 'blob:duplicate-preview']);
  assert.equal(item.localUrl, 'blob:cached-preview');
  assert.equal(renders.length, 0);
  assert.equal(host.composerPreviewPending, undefined);
});

function videoRow() {
  return {
    id: MEDIA_ID,
    owner_id: '123e4567-e89b-42d3-a456-426614174111',
    post_id: '123e4567-e89b-42d3-a456-426614174222',
    object_key: `sauti/member/${MEDIA_ID}.mp4`,
    media_kind: 'video',
    content_type: 'video/mp4',
    size_bytes: 25_000_000,
    width: 1080,
    height: 1920,
    duration_ms: 30_000,
    alt_text: '',
    position: 0,
    upload_status: 'attached',
    expires_at: null,
    finalized_at: new Date().toISOString(),
  };
}

test('protected video poster is generated once, cached in R2, and never serves video bytes', async () => {
  const previousFetch = globalThis.fetch;
  const row = videoRow();
  const posterKey = sautiVideoPosterObjectKey(row.object_key);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const objects = new Map([[row.object_key, new Uint8Array([1, 2, 3, 4])]]);
  let transformCount = 0;
  let rowVisible = true;
  globalThis.fetch = async () => Response.json(rowVisible ? [row] : []);
  const env = {
    SAUTI_MEDIA: {
      async head(key) {
        const body = objects.get(key);
        return body ? { size: body.byteLength } : null;
      },
      async get(key) {
        const body = objects.get(key);
        return body ? { body, size: body.byteLength, etag: 'source-etag' } : null;
      },
      async put(key, body, options) {
        assert.equal(key, posterKey);
        assert.equal(options.httpMetadata.contentType, 'image/jpeg');
        objects.set(key, new Uint8Array(body));
      },
    },
    MEDIA: {
      input() {
        transformCount++;
        return {
          transform(options) {
            assert.deepEqual(options, { width: 640, fit: 'scale-down' });
            return { output(options) {
              assert.deepEqual(options, { mode: 'frame', time: '1s', format: 'jpg' });
              return { async media() { return jpeg; } };
            } };
          },
        };
      },
    },
  };
  const request = () => new Request(`https://sautilink.com/api/sauti-media/${MEDIA_ID}?poster=1`, {
    headers: { Authorization: 'Bearer viewer.token.value' },
  });
  try {
    const first = await handleSautiMediaRequest(request(), env);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('Content-Type'), 'image/jpeg');
    assert.match(first.headers.get('Cache-Control'), /^private/);
    assert.deepEqual(new Uint8Array(await first.arrayBuffer()), jpeg);
    const second = await handleSautiMediaRequest(request(), env);
    assert.equal(second.status, 200);
    assert.deepEqual(new Uint8Array(await second.arrayBuffer()), jpeg);
    assert.equal(transformCount, 1);
    assert.ok(sautiMediaObjectKeys(row).includes(posterKey));

    rowVisible = false;
    const denied = await handleSautiMediaRequest(request(), env);
    assert.equal(denied.status, 404);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('video media session uses a short-lived secure HttpOnly same-site cookie', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init = {}) => {
    assert.equal(init.headers.Authorization, 'Bearer header.token.value');
    return new Response(JSON.stringify({ id: videoRow().owner_id }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const response = await handleSautiMediaRequest(new Request('https://sautilink.com/api/sauti-media/session', {
      method: 'POST',
      headers: { Authorization: 'Bearer header.token.value' },
    }), {});
    assert.equal(response.status, 204);
    const cookie = response.headers.get('Set-Cookie') || '';
    assert.match(cookie, /__Secure-sautilink-media-session=header\.token\.value/);
    assert.match(cookie, /Path=\/api\/sauti-media/);
    assert.match(cookie, /Max-Age=300/);
    assert.match(cookie, /Secure/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('authenticated video delivery forwards byte ranges to R2 and returns HTTP 206', async () => {
  const previousFetch = globalThis.fetch;
  let r2Options = null;
  globalThis.fetch = async (_url, init = {}) => {
    assert.equal(init.headers.Authorization, 'Bearer cookie.token.value');
    return new Response(JSON.stringify([videoRow()]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const env = {
    SAUTI_MEDIA: {
      async get(_key, options) {
        r2Options = options;
        return {
          body: new Uint8Array(1024),
          size: 25_000_000,
          range: { offset: 0, length: 1024 },
          writeHttpMetadata(headers) {
            headers.set('Content-Type', 'video/mp4');
          },
        };
      },
    },
  };

  try {
    const response = await handleSautiMediaRequest(new Request(`https://sautilink.com/api/sauti-media/${MEDIA_ID}`, {
      headers: {
        Cookie: '__Secure-sautilink-media-session=cookie.token.value',
        Range: 'bytes=0-1023',
      },
    }), env);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('Accept-Ranges'), 'bytes');
    assert.equal(response.headers.get('Content-Range'), 'bytes 0-1023/25000000');
    assert.equal(response.headers.get('Content-Length'), '1024');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store, max-age=0');
    assert.deepEqual(r2Options.range, { offset: 0, length: 1024 });
    assert.equal((await response.arrayBuffer()).byteLength, 1024);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('open-ended video ranges are capped to avoid buffering an entire source file', async () => {
  const previousFetch = globalThis.fetch;
  let r2Options = null;
  globalThis.fetch = async () => Response.json([videoRow()]);
  const env = {
    SAUTI_MEDIA: {
      async get(_key, options) {
        r2Options = options;
        const { offset, length } = options.range;
        return {
          body: new Uint8Array(length),
          size: 25_000_000,
          range: { offset, length },
          writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
        };
      },
    },
  };

  try {
    const response = await handleSautiMediaRequest(new Request(`https://sautilink.com/api/sauti-media/${MEDIA_ID}`, {
      headers: {
        Cookie: '__Secure-sautilink-media-session=cookie.token.value',
        Range: 'bytes=0-',
      },
    }), env);
    assert.equal(response.status, 206);
    assert.deepEqual(r2Options.range, { offset: 0, length: 1024 * 1024 });
    assert.equal(response.headers.get('Content-Range'), 'bytes 0-1048575/25000000');
    assert.equal(response.headers.get('Content-Length'), '1048576');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('each video request rechecks authorization and does not use the obsolete token cache', async () => {
  const previousFetch = globalThis.fetch;
  const previousCaches = globalThis.caches;
  let accessChecks = 0, cacheReads = 0, cacheWrites = 0, permission = true, objectReads = 0;
  globalThis.caches = { default: {
    async match() { cacheReads++; return Response.json(videoRow()); },
    async put() { cacheWrites++; },
  } };
  globalThis.fetch = async (_url, init) => {
    accessChecks++;
    assert.equal(init.cache, 'no-store');
    const allowed = permission && init.headers.Authorization === 'Bearer allowed.token.value';
    return Response.json(allowed ? [videoRow()] : []);
  };
  const env = { SAUTI_MEDIA: {
    async get() { objectReads++; return {
      body: new Uint8Array([1, 2]), size: 2,
      writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
    }; },
  } };
  const request = (token) => new Request(`https://sautilink.com/api/sauti-media/${MEDIA_ID}`, {
    headers: { Cookie: `__Secure-sautilink-media-session=${token}` },
  });

  try {
    assert.equal((await handleSautiMediaRequest(request('allowed.token.value'), env)).status, 200);
    assert.equal((await handleSautiMediaRequest(request('allowed.token.value'), env)).status, 200);
    assert.equal(accessChecks, 2);
    assert.equal((await handleSautiMediaRequest(request('denied.token.value'), env)).status, 404);
    assert.equal((await handleSautiMediaRequest(request('denied.token.value'), env)).status, 404);
    permission = false;
    assert.equal((await handleSautiMediaRequest(request('allowed.token.value'), env)).status, 404);
    assert.equal(accessChecks, 5);
    assert.equal(objectReads, 2);
    assert.equal(cacheReads, 0);
    assert.equal(cacheWrites, 0);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.caches = previousCaches;
  }
});

test('requested video quality is transformed once, stored in R2, and served as MP4', async () => {
  const previousFetch = globalThis.fetch;
  const row = videoRow();
  const objects = new Map([[row.object_key, new Uint8Array([1, 2, 3, 4])]]);
  let transformOptions = null;
  let variantKey = '';
  globalThis.fetch = async () => new Response(JSON.stringify([row]), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const objectFor = (key) => {
    const body = objects.get(key);
    if (!body) return null;
    return {
      body,
      size: body.byteLength,
      etag: 'source-etag',
      writeHttpMetadata(headers) {
        headers.set('Content-Type', 'video/mp4');
      },
    };
  };
  const env = {
    SAUTI_MEDIA: {
      async head(key) { return objectFor(key); },
      async get(key) { return objectFor(key); },
      async put(key, body) {
        variantKey = key;
        assert.ok(body instanceof ArrayBuffer, 'R2 requires a known-length rendition body');
        objects.set(key, new Uint8Array(body));
      },
    },
    MEDIA: {
      input() {
        return {
          transform(options) {
            transformOptions = options;
            return {
              output(options) {
                assert.deepEqual(options, { mode: 'video', audio: true });
                return { async media() {
                  return new ReadableStream({
                    start(controller) {
                      controller.enqueue(new Uint8Array([9, 8, 7]));
                      controller.close();
                    },
                  });
                } };
              },
            };
          },
        };
      },
    },
  };

  try {
    const response = await handleSautiMediaRequest(new Request(
      `https://sautilink.com/api/sauti-media/${MEDIA_ID}?quality=360`,
      { headers: { Cookie: '__Secure-sautilink-media-session=cookie.token.value' } },
    ), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Sauti-Video-Quality'), '360p');
    assert.match(response.headers.get('X-Sauti-Media-Variant') || '', /q=360/);
    assert.deepEqual(transformOptions, { width: 360, height: 640, fit: 'scale-down' });
    assert.equal(variantKey, `${row.object_key}.video-v2-q360.mp4`);
    assert.equal((await response.arrayBuffer()).byteLength, 3);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('videos longer than the transform output limit keep their full original duration', async () => {
  const previousFetch = globalThis.fetch;
  const row = { ...videoRow(), duration_ms: 90_000 };
  let transformed = false;
  globalThis.fetch = async () => Response.json([row]);
  const env = {
    SAUTI_MEDIA: {
      async head() { return { size: 3 }; },
      async get() { return {
        body: new Uint8Array([1, 2, 3]), size: 3,
        writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
      }; },
    },
    MEDIA: { input() { transformed = true; throw new Error('unexpected transform'); } },
  };
  try {
    const response = await handleSautiMediaRequest(new Request(
      `https://sautilink.com/api/sauti-media/${MEDIA_ID}?quality=360`,
      { headers: { Cookie: '__Secure-sautilink-media-session=allowed.token.value' } },
    ), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Sauti-Media-Variant'), 'original');
    assert.equal(transformed, false);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([1, 2, 3]));
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('a low resolution original is never served as a misleading 720p variant', async () => {
  const previousFetch = globalThis.fetch;
  const row = { ...videoRow(), width: 240, height: 426 };
  let transformed = false;
  globalThis.fetch = async () => Response.json([row]);
  const env = {
    SAUTI_MEDIA: {
      async head() { return { size: 3 }; },
      async get() { return {
        body: new Uint8Array([1, 2, 3]), size: 3,
        writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
      }; },
    },
    MEDIA: { input() { transformed = true; throw new Error('unexpected transform'); } },
  };
  try {
    const response = await handleSautiMediaRequest(new Request(
      `https://sautilink.com/api/sauti-media/${MEDIA_ID}?quality=720`,
      { headers: { Cookie: '__Secure-sautilink-media-session=low.token.value' } },
    ), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Sauti-Media-Variant'), 'original');
    assert.equal(response.headers.get('X-Sauti-Video-Quality'), null);
    assert.equal(transformed, false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('a cold quality request without a background context can generate the smaller rendition', async () => {
  const previousFetch = globalThis.fetch;
  const row = videoRow();
  const objects = new Map([[row.object_key, new Uint8Array([1, 2, 3, 4])]]);
  globalThis.fetch = async () => new Response(JSON.stringify([row]), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const env = {
    SAUTI_MEDIA: {
      async head(key) { return objects.has(key) ? { size: objects.get(key).byteLength } : null; },
      async get(key) {
        const body = objects.get(key);
        return body ? {
          body,
          size: body.byteLength,
          range: { offset: 0, length: body.byteLength },
          writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
        } : null;
      },
      async put(key, body) { objects.set(key, body); },
    },
    MEDIA: {
      input() { return {
        transform() { return {
          output() { return { media: async () => new Uint8Array([9, 8]) }; },
        }; },
      }; },
    },
  };
  try {
    const response = await handleSautiMediaRequest(new Request(
      `https://sautilink.com/api/sauti-media/${MEDIA_ID}?quality=360&startup=1`, {
        headers: {
          Cookie: '__Secure-sautilink-media-session=cookie.token.value',
          Range: 'bytes=0-3',
        },
      },
    ), env);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('X-Sauti-Video-Quality'), '360p');
    assert.equal((await response.arrayBuffer()).byteLength, 2);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('production serves original range promptly while a cold rendition warms in the background', async () => {
  const previousFetch = globalThis.fetch;
  const row = videoRow();
  const original = new Uint8Array([1, 2, 3, 4]);
  let releaseTransform;
  const transformPending = new Promise((resolve) => { releaseTransform = resolve; });
  let backgroundJob;
  globalThis.fetch = async () => Response.json([row]);
  const env = {
    SAUTI_MEDIA: {
      async head(key) { return key === row.object_key ? { size: original.byteLength } : null; },
      async get() { return {
        body: original,
        size: original.byteLength,
        range: { offset: 0, length: original.byteLength },
        writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
      }; },
      async put() {},
    },
    MEDIA: { input() { return {
      transform() { return { output() { return { media: () => transformPending }; } }; },
    }; } },
  };

  try {
    const response = await handleSautiMediaRequest(new Request(
      `https://sautilink.com/api/sauti-media/${MEDIA_ID}?quality=360`, {
        headers: { Cookie: '__Secure-sautilink-media-session=cookie.token.value', Range: 'bytes=0-3' },
      },
    ), env, { waitUntil(job) { backgroundJob = job; } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('X-Sauti-Media-Variant'), 'original');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), original);
    assert.ok(backgroundJob);
  } finally {
    releaseTransform(new Uint8Array([9, 8]));
    await backgroundJob;
    globalThis.fetch = previousFetch;
  }
});

test('a failed video transform falls back to Original without a false quality label', async () => {
  const previousFetch = globalThis.fetch;
  const previousWarn = console.warn;
  const row = videoRow();
  globalThis.fetch = async () => Response.json([row]);
  let warning;
  console.warn = (_message, details) => { warning = details; };
  const env = {
    SAUTI_MEDIA: {
      async head() { return null; },
      async get() { return {
        body: new Uint8Array([1, 2, 3]),
        size: 3,
        writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
      }; },
    },
    MEDIA: {
      input() {
        const error = new Error('Unsupported source video');
        error.code = 9402;
        throw error;
      },
    },
  };

  try {
    const response = await handleSautiMediaRequest(new Request(
      `https://sautilink.com/api/sauti-media/${MEDIA_ID}?quality=360`,
      { headers: { Cookie: '__Secure-sautilink-media-session=cookie.token.value' } },
    ), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Sauti-Video-Quality'), null);
    assert.equal(response.headers.get('X-Sauti-Media-Variant'), 'original');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([1, 2, 3]));
    assert.equal(warning.code, '9402');
  } finally {
    globalThis.fetch = previousFetch;
    console.warn = previousWarn;
  }
});

test('feed videos use protected range URLs while images keep responsive blobs', async () => {
  const appPath = new URL('../src/app.js', import.meta.url).pathname;
  const source = await read('src/app.js');
  const transformed = transformMediaPerformanceSource(appPath, transformPostMediaSource(appPath, source));

  for (const marker of [
    "fetch('/api/sauti-media/session'",
    "method: 'POST'",
    "credentials: 'same-origin'",
    "fetchSautiVideoStreamUrl(media.id, videoQuality)",
    "qualityFor?.({ context: 'home', mediaId: media.id })",
    "button.dataset.mediaStreaming = 'range'",
    "url.startsWith('blob:')",
    "item.mediaKind === 'video'",
    "await fetchSautiVideoStreamUrl(item.id, 'original')",
    'loadSautiVideoPoster(media.id, button)',
    "visual.poster = button.dataset.mediaPosterObjectUrl",
    "[data-media-object-url], [data-media-poster-object-url]",
    'void clearSautiVideoSession()',
  ]) assert.ok(transformed.includes(marker), `missing transformed marker: ${marker}`);

  assert.match(transformed, /const url = streamingVideo[\s\S]*fetchSautiVideoStreamUrl\(media\.id, videoQuality\)[\s\S]*fetchSautiMediaBlobUrl\(media\.id, variantWidth, button\)/);
  assert.match(transformed, /SautiLinkVideoQuality\?\.sourceUrl\?\.\(id, quality\)/);
});


test('signed-out visitors can load a video poster but cannot stream the raw video', async () => {
  const previousFetch = globalThis.fetch;
  const row = videoRow();
  const posterKey = sautiVideoPosterObjectKey(row.object_key);
  const original = new Uint8Array([1, 2, 3, 4]);
  const poster = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  let originalReads = 0;

  globalThis.fetch = async () => Response.json([row]);
  const env = {
    SAUTI_MEDIA: {
      async head(key) {
        if (key === posterKey) return { size: poster.byteLength };
        if (key === row.object_key) return { size: original.byteLength };
        return null;
      },
      async get(key) {
        if (key === row.object_key) {
          originalReads += 1;
          return {
            body: original,
            size: original.byteLength,
            writeHttpMetadata(headers) { headers.set('Content-Type', 'video/mp4'); },
          };
        }
        if (key === posterKey) {
          return {
            body: poster,
            size: poster.byteLength,
            writeHttpMetadata(headers) { headers.set('Content-Type', 'image/jpeg'); },
          };
        }
        return null;
      },
    },
  };

  try {
    const denied = await handleSautiMediaRequest(
      new Request(`https://sautilink.com/api/sauti-media/${MEDIA_ID}`),
      env,
    );
    assert.equal(denied.status, 401);
    assert.match(await denied.text(), /AUTH_REQUIRED/);
    assert.equal(originalReads, 0);

    const preview = await handleSautiMediaRequest(
      new Request(`https://sautilink.com/api/sauti-media/${MEDIA_ID}?poster=1`),
      env,
    );
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get('Content-Type'), 'image/jpeg');
    assert.deepEqual(new Uint8Array(await preview.arrayBuffer()), poster);
    assert.equal(originalReads, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
