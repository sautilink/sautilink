import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { uploadPostMedia } from '../src/post-media-upload.js';
import { verificationAccountType, verificationEvidenceReady } from '../src/verification-request-policy.js';
import { transformPostMediaSource } from '../scripts/post-media-source-transform.mjs';
import { transformVerificationCaseFlowSource } from '../scripts/verification-case-flow-source-transform.mjs';

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const app = await read('src/app.js');
const formats = await read('src/composer-formats.js');
const extract = (source, start, end) => {
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing function ${start}`);
  return source.slice(from, to);
};
const id = '00000000-0000-4000-8000-000000000001';
const chunkSession = (size) => ({ upload_url: `/api/sauti-media/upload/${id}`, chunk_upload: { part_size_bytes: 8388608,
  part_count: Math.ceil(size / 8388608), part_url: `/api/sauti-media/upload/${id}?part={part}`,
  complete_url: `/api/sauti-media/upload/${id}?complete=1` } });
const videoFile = (size) => ({ size, type: 'video/mp4', slice(from, to, type) { return { size: to - from, type }; } });

test('a 250 MiB video uploads in bounded ordered parts then completes with current credentials', async () => {
  const calls = [], progress = [];
  let tokens = 0;
  await uploadPostMedia(chunkSession(262144000), videoFile(262144000), async () => `Bearer renewed-${++tokens}`,
    (value) => progress.push(value), async (url, bytes, token, report) => { calls.push({ url, size: bytes.size, token }); report(50); report(100); });
  assert.equal(calls.length, 33);
  assert.equal(calls[0].size, 8388608);
  assert.equal(calls[31].size, 2097152);
  assert.equal(calls[32].size, 0);
  assert.ok(calls[32].url.endsWith('?complete=1'));
  assert.equal(tokens, 33);
  assert.ok(calls.every((call, i) => call.token === `Bearer renewed-${i + 1}`));
  assert.ok(progress.every((value, i) => value >= 0 && value <= 100 && (!i || value >= progress[i - 1])));
  assert.equal(progress.at(-1), 100);
});

test('upload stops without completion when an account or selected item changes', async () => {
  let active = true;
  const calls = [];
  await assert.rejects(uploadPostMedia(chunkSession(20000000), videoFile(20000000), 'Bearer current', () => {},
    async (url) => { calls.push(url); active = false; }, () => active), /cancelled/);
  assert.equal(calls.length, 1);
  assert.ok(!calls.some((url) => url.includes('complete')));
});

test('invalid chunk targets cannot receive a bearer and small media retains its existing upload path', async () => {
  const bad = chunkSession(9000000); bad.chunk_upload.part_url = `https://other.invalid/${id}?part={part}`;
  let calls = 0;
  await assert.rejects(uploadPostMedia(bad, videoFile(9000000), 'Bearer private', () => {}, () => { calls++; }), /invalid/);
  assert.equal(calls, 0);
  const mismatch = chunkSession(9000000); mismatch.upload_url = '/api/sauti-media/upload/00000000-0000-4000-8000-000000000002';
  await assert.rejects(uploadPostMedia(mismatch, videoFile(9000000), 'Bearer private', () => {}, () => { calls++; }), /invalid/);
  await assert.rejects(uploadPostMedia(chunkSession(262144001), videoFile(262144001), 'Bearer private', () => {}, () => { calls++; }), /invalid/);
  assert.equal(calls, 0);
  await uploadPostMedia({ upload_url: `/api/sauti-media/upload/${id}` }, videoFile(1000), 'Bearer current', () => {},
    (url, file, token) => { calls++; assert.equal(file.size, 1000); assert.equal(token, 'Bearer current'); assert.ok(url.endsWith(id)); });
  assert.equal(calls, 1);
});

test('individual evidence rules stay intact and every nonindividual type requires an article', async () => {
  const policy=await read('src/verification-form-policy.js'),form=await read('src/verification-application.js');
  assert.match(policy,/!individual&&!articles\.length/);assert.match(policy,/Add at least two public evidence links/);
  assert.match(policy,/p_account_type:kind/);assert.match(form,/submit_verification_application_v2/);
  assert.doesNotMatch(form,/mailto:/);
});

test('badge policy definitions sit inside the existing account and identity legal sections', async () => {
  for (const [file, section] of [['terms.html', 'accounts'], ['community-guidelines.html', 'identity']]) {
    const html = await read(file);
    const start = html.indexOf(`<section class="legal-section" id="${section}"`);
    const end = html.indexOf('</section>', start);
    assert.ok(start >= 0 && end > start);
    assert.match(html.slice(start, end), /Verification badge meanings/);
    assert.doesNotMatch(html.slice(html.indexOf('<section class="trust-grid"'), html.indexOf('<article class="legal-document"')), /Verification badge meanings/);
  }
});

test('verification form switches the actual required field when the identity type changes', async () => {
  const form=await read('src/verification-application.js');
  assert.match(form,/individual=inputs\.type\.value==='individual'/);
  assert.match(form,/inputs\.articles\.required=!individual/);
  assert.match(form,/inputs\.address\.required=!individual/);
  assert.match(form,/photo\.hidden=!individual;selfie\.hidden=!individual/);
  assert.match(form,/inputs\.type\.addEventListener\('change',\(\)=>setType\(\)\)/);
});

test('post media runtime admits ten items at 5 MiB/photo and preserves the full gallery count', () => {
  const runtime = transformPostMediaSource('/repo/src/app.js', app);
  assert.match(runtime, /Math\.max\(0, 10 - composerMedia\.length\)/);
  assert.match(runtime, /composerMedia\.length \+ files\.length > 10/);
  assert.match(runtime, /window\.SautiLinkPostMedia\.metadata/);
  assert.match(runtime, /image \? 5 \* 1024 \* 1024 : 250 \* 1024 \* 1024/);
});

test('all media entry paths share 180-second preparation and oversized files fail before a metadata read', async () => {
  const source = extract(formats, 'export async function preparePostComposerFiles(', 'async function validateSelectedShortVideo(').replace('export ', '');
  let reads = 0, trims = 0;
  const prepare = runInNewContext(`${source}\npreparePostComposerFiles;`, {
    editCreatorMedia: async file => file, POST_VIDEO_LIMIT_SECONDS: 180, POST_VIDEO_MAX_BYTES: 262144000, preparedPostVideos: new WeakSet(),
    videoDuration: async (file) => { reads++; return file.duration; },
    promptVideoTrim: async (file) => { trims++; return { ...file, duration: 180, trimmed: true }; },
  });
  const boundary = { type: 'video/mp4', size: 262144000, duration: 180 };
  assert.equal((await prepare([boundary]))[0], boundary);
  assert.equal(trims, 0);
  await prepare([boundary]); assert.equal(reads, 1, 'a validated file is not read again by the input and queue paths');
  const longer = await prepare([{ type: 'video/mp4', size: 1000, duration: 180.01 }]);
  assert.equal(longer[0].trimmed, true); assert.equal(trims, 1);
  await assert.rejects(prepare([{ type: 'video/mp4', size: 262144001, duration: 2 }]), /250 MiB/);
  assert.equal(reads, 2);
  await assert.rejects(prepare([{ type: 'video/mp4', size: 1000, duration: null }]), /duration/);
  assert.match(app, /async function addComposerFiles[^]*?await preparePostComposerFiles/);
});

test('after publishing, Home is selected and an authoritative own post is prepended without a history back race', async () => {
  const changes = [], feed = { children: [], querySelectorAll() { return this.children; }, prepend(card) { this.children.unshift(card); } };
  const context = { currentMemberId: 'owner', activeHomeFeed: 'short-videos', streamRequest: 1, streamLoading: true, streamSurface: { hidden: false }, THREAD_POST_SELECT: 'id',
    closeSautiComposer(options) { assert.equal(options.syncUrl, false); changes.push('close'); },
    showMemberSurface(name, options) { assert.equal(name, 'stream'); assert.equal(options.syncUrl, false); changes.push('home'); },
    window: { history: { replaceState(_state, _title, url) { assert.equal(url, '/home'); changes.push('route'); } }, dispatchEvent() {}, scrollTo() {} }, Event,
    loadStream: async () => { changes.push('fresh-feed'); }, byId: (name) => name === 'stream-feed' ? feed : {},
    supabase: { from() { return { select() { return this; }, eq(key, value) { if (key === 'author_id') assert.equal(value, 'owner'); return this; }, maybeSingle: async () => ({ data: { id } }) }; } },
    hydrateDirectPosts: async (rows) => rows, createSautiCard: (row) => ({ dataset: { postId: row.id } }),
  };
  const navigate = runInNewContext(`${extract(app, 'async function returnHomeAfterPost(', 'async function shareSauti(')}\nreturnHomeAfterPost;`, context);
  await navigate(id, 'owner');
  assert.deepEqual(changes, ['close', 'route', 'home', 'fresh-feed']);
  assert.equal(feed.children[0].dataset.postId, id);
  assert.equal(context.activeHomeFeed, 'for-you');
  context.currentMemberId = 'other'; await navigate(id, 'owner'); assert.equal(changes.length, 4);
});

test('web Shorts keep creator identity and Follow without app-only Trending ranks', async () => {
  const shorts = await read('src/short-videos-feed.js');
  assert.doesNotMatch(shorts, /trending|Trending/);
  assert.match(shorts, /sauti-short-username/);
  assert.match(shorts, /sauti-short-avatar/);
  assert.match(shorts, /if \(!coauthors && sourceFollow && sourceFollow\.dataset\.following !== 'true'\)/);
  assert.match(shorts, /follow\.disabled = sourceFollow\.disabled \|\| following/);
});
