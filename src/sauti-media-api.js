import { originalVideoIndexObjectKey, originalVideoIndexReceiptObjectKey, servePrecomputedOriginalIndex } from './original-video-index-delivery.js';
import { inspectImageBytes } from './profile-media-api.js';
import { VIDEO_VARIANT_QUALITIES, videoVariantDimensions, availableVideoQualities } from './video-quality-levels.js';

const SUPABASE_URL = 'https://rggpyiterdbbugluejcs.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_omJ-5Mem-K4vgm6WLXRzJQ_jeGs65ca';
const IMAGE_LIMIT = 8 * 1024 * 1024;
const VIDEO_LIMIT = 100_000_000;
const MAX_VIDEO_DURATION_MS = 120_000;
const SHORT_VIDEO_DURATION_MS = 60_000;
const MAX_DIMENSION = 8192;
const UPLOAD_TTL_MS = 60 * 60 * 1000;
const IMAGE_VARIANT_VERSION = 'v1';
const IMAGE_VARIANT_WIDTHS = Object.freeze([480, 960, 1440]);
const IMAGE_VARIANT_EDGE_TTL_SECONDS = 30 * 24 * 60 * 60;
const VIDEO_VARIANT_VERSION = 'v2';
const VIDEO_POSTER_VERSION = 'v1';
const VIDEO_RANGE_CHUNK_BYTES = 1024 * 1024;
const VIDEO_MEDIA_SESSION_COOKIE = '__Secure-sautilink-media-session';
const VIDEO_MEDIA_SESSION_TTL_SECONDS = 5 * 60;
const videoVariantJobs = new Map();
const videoPosterJobs = new Map();

const TYPES = {
  'image/jpeg': { kind: 'image', extension: 'jpg', limit: IMAGE_LIMIT },
  'image/png': { kind: 'image', extension: 'png', limit: IMAGE_LIMIT },
  'image/webp': { kind: 'image', extension: 'webp', limit: IMAGE_LIMIT },
  'video/mp4': { kind: 'video', extension: 'mp4', limit: VIDEO_LIMIT },
};

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function apiError(status, code, message) {
  return json(status, { ok: false, error: { code, message } });
}

// Preserve the original thrown object; retain only its fatal delivery phase weakly.
const mediaDeliveryFailures = new WeakMap();
const mediaDeliveryPhases = new Set(['METADATA_LOOKUP', 'ORIGINAL_R2_HEAD', 'ORIGINAL_R2_GET', 'VARIANT_R2_GET', 'ORIGINAL_INDEX_R2_HEAD', 'ORIGINAL_INDEX_RECEIPT_R2_GET', 'ORIGINAL_INDEX_R2_GET']);
const mediaDeliveryErrorNames = new Set(['Error', 'TypeError', 'RangeError', 'SyntaxError',
  'DOMException', 'AbortError', 'TimeoutError', 'NetworkError']);
async function mediaDeliveryPhase(phase, operation) {
  try { return await operation(); } catch (error) {
    if (error !== null && (typeof error === 'object' || typeof error === 'function')) {
      mediaDeliveryFailures.set(error, phase);
    }
    throw error;
  }
}

export function mediaDeliveryFailureDiagnostic(error) {
  const object = error !== null && (typeof error === 'object' || typeof error === 'function');
  const taggedPhase = object ? mediaDeliveryFailures.get(error) : null;
  const phase = mediaDeliveryPhases.has(taggedPhase) ? taggedPhase : 'UNCLASSIFIED_MEDIA';
  let name = object ? 'UNKNOWN' : 'NON_OBJECT', code = null;
  try {
    const candidateName = object ? error.name : null;
    if (mediaDeliveryErrorNames.has(candidateName)) name = candidateName;
    const value = object ? error.code : null;
    if (Number.isSafeInteger(value) && value >= 0 && value <= 999999) code = value;
    // R2 can put its numeric code in this fixed prefix, rather than a code property.
    const message = object && code === null ? error.message : null;
    if (typeof message === 'string') {
      const match = /^R2 (?:GET|HEAD) failed:?\s*\((\d{3,6})\)/.exec(message.slice(0, 160));
      if (match) code = Number(match[1]);
    }
  } catch { /* A diagnostic must not replace the existing failure response. */ }
  return { delivery_phase: phase, exception_class: name, exception_code: code ?? 'NONE',
    delivery_reason: phase === 'METADATA_LOOKUP' ? 'METADATA_THROW'
      : phase === 'UNCLASSIFIED_MEDIA' ? 'UNCLASSIFIED_THROW' : 'R2_THROW' };
}

function authorization(request) {
  const value = request.headers.get('Authorization') || '';
  return /^Bearer\s+[^\s]+$/i.test(value) ? value : '';
}

function mediaSessionToken(request) {
  const cookies = String(request.headers.get('Cookie') || '').split(';');
  const prefix = `${VIDEO_MEDIA_SESSION_COOKIE}=`;
  const encoded = cookies.map((value) => value.trim()).find((value) => value.startsWith(prefix))?.slice(prefix.length) || '';
  if (!encoded || encoded.length > 4096) return '';
  try {
    const token = decodeURIComponent(encoded);
    return /^[^\s]+\.[^\s]+\.[^\s]+$/.test(token) ? token : '';
  } catch {
    return '';
  }
}

function mediaDeliveryAuthorization(request) {
  const header = authorization(request);
  if (header) return header;
  const token = mediaSessionToken(request);
  return token ? `Bearer ${token}` : '';
}

function supabaseHeaders(auth = '') {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: 'application/json' };
  if (auth) headers.Authorization = auth;
  return headers;
}

async function authenticate(request) {
  const auth = authorization(request);
  if (!auth) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: supabaseHeaders(auth) });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user?.id ? { auth, user } : null;
}

async function createVideoMediaSession(request) {
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before streaming video.');
  const token = session.auth.replace(/^Bearer\s+/i, '');
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  headers.append(
    'Set-Cookie',
    `${VIDEO_MEDIA_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/api/sauti-media; Max-Age=${VIDEO_MEDIA_SESSION_TTL_SECONDS}; Secure; HttpOnly; SameSite=Strict`,
  );
  return new Response(null, { status: 204, headers });
}

function clearVideoMediaSession() {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  headers.append(
    'Set-Cookie',
    `${VIDEO_MEDIA_SESSION_COOKIE}=; Path=/api/sauti-media; Max-Age=0; Secure; HttpOnly; SameSite=Strict`,
  );
  return new Response(null, { status: 204, headers });
}

async function consumeLimit(binding, key) {
  if (!binding?.limit) return { ready: false, allowed: false };
  const result = await binding.limit({ key });
  return { ready: true, allowed: Boolean(result?.success) };
}

function uuid(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(normalized)
    ? normalized
    : '';
}

export function normalizeSautiMediaVariantWidth(value) {
  const width = Number(value || 0);
  return IMAGE_VARIANT_WIDTHS.includes(width) ? width : 0;
}

export function normalizeSautiVideoQuality(value) {
  const quality = Number(value || 0);
  return VIDEO_VARIANT_QUALITIES.includes(quality) ? quality : 0;
}

export function sautiVideoVariantObjectKey(objectKey, quality) {
  const normalized = normalizeSautiVideoQuality(quality);
  return normalized ? `${String(objectKey || '')}.video-${VIDEO_VARIANT_VERSION}-q${normalized}.mp4` : '';
}

export function sautiVideoPosterObjectKey(objectKey) {
  return `${String(objectKey || '')}.poster-${VIDEO_POSTER_VERSION}.jpg`;
}

export function sautiMediaObjectKeys(row) {
  const original = String(row?.object_key || '');
  if (!original) return [];
  if (row?.media_kind !== 'video') return [original];
  return [original, originalVideoIndexReceiptObjectKey(original), originalVideoIndexObjectKey(original), sautiVideoPosterObjectKey(original),
    ...VIDEO_VARIANT_QUALITIES.map((quality) => sautiVideoVariantObjectKey(original, quality)),
    ...[360, 720].map((quality) => `${original}.video-v1-q${quality}.mp4`)];
}

function responsiveImagesEnabled(env) {
  return String(env?.SAUTI_MEDIA_VARIANTS_ENABLED || '').toLowerCase() === 'true' && Boolean(env?.IMAGES);
}

function mediaVariantEtag(id, width = 0) {
  const suffix = width ? `${IMAGE_VARIANT_VERSION}-w${width}` : 'original';
  return `W/"sauti-${id}-${suffix}"`;
}

function videoVariantEtag(id, quality) {
  return `W/"sauti-${id}-video-${VIDEO_VARIANT_VERSION}-q${quality}"`;
}

export function boundedSautiVideoRange(value, size) {
  const total = Number(size);
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(value || '').trim());
  if (!match || !Number.isSafeInteger(total) || total <= 0 || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffix = Number(match[2]);
    return Number.isSafeInteger(suffix) && suffix > 0
      ? { suffix: Math.min(suffix, VIDEO_RANGE_CHUNK_BYTES) } : null;
  }
  const offset = Number(match[1]);
  const end = match[2] ? Number(match[2]) : total - 1;
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(end)
    || offset < 0 || offset >= total || end < offset) return null;
  return { offset, length: Math.min(end - offset + 1, total - offset, VIDEO_RANGE_CHUNK_BYTES) };
}

function mediaResponseHeaders(contentType, etag, variantWidth = 0) {
  const headers = new Headers();
  if (contentType) headers.set('Content-Type', contentType);
  headers.set('Cache-Control', 'private, no-store, max-age=0');
  headers.set('Content-Security-Policy', "default-src 'none'");
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Disposition', 'inline');
  headers.set('ETag', etag);
  if (variantWidth) headers.set('X-Sauti-Media-Variant', `${IMAGE_VARIANT_VERSION};w=${variantWidth}`);
  else headers.set('X-Sauti-Media-Variant', 'original');
  return headers;
}

function requestHasEtag(request, etag) {
  return String(request.headers.get('If-None-Match') || '')
    .split(',')
    .map((value) => value.trim())
    .includes(etag);
}

function mediaVariantCacheKey(request, id, width) {
  const url = new URL(request.url);
  url.search = '';
  url.searchParams.set('w', String(width));
  url.searchParams.set('variant', IMAGE_VARIANT_VERSION);
  return new Request(url.toString(), { method: 'GET' });
}

function fixed16(value) {
  return Math.max(0, Math.round(value / 65536));
}

function boxType(bytes, offset) {
  if (offset + 8 > bytes.length) return '';
  return String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
}

function boxSize(view, bytes, offset) {
  if (offset + 8 > bytes.length) return 0;
  const size32 = view.getUint32(offset, false);
  if (size32 === 0) return bytes.length - offset;
  if (size32 === 1) {
    if (offset + 16 > bytes.length) return 0;
    const high = view.getUint32(offset + 8, false);
    const low = view.getUint32(offset + 12, false);
    const value = high * 2 ** 32 + low;
    return Number.isSafeInteger(value) ? value : 0;
  }
  return size32;
}

function findBoxes(bytes, start, end, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = [];
  let offset = start;
  while (offset + 8 <= end) {
    const size = boxSize(view, bytes, offset);
    if (size < 8 || offset + size > end) break;
    const type = boxType(bytes, offset);
    if (wanted.has(type)) found.push({ type, offset, size, header: view.getUint32(offset, false) === 1 ? 16 : 8 });
    offset += size;
  }
  return found;
}

function fullBoxDurationMs(bytes, view, box) {
  if (!box) return 0;
  const base = box.offset + box.header;
  const end = box.offset + box.size;
  const version = bytes[base];
  const timing = base + 4;
  let timescale = 0;
  let duration = 0;

  if (version === 0 && timing + 16 <= end) {
    timescale = view.getUint32(timing + 8, false);
    duration = view.getUint32(timing + 12, false);
    if (duration === 0xffffffff) return 0;
  } else if (version === 1 && timing + 28 <= end) {
    timescale = view.getUint32(timing + 16, false);
    const high = view.getUint32(timing + 20, false);
    const low = view.getUint32(timing + 24, false);
    if (high === 0xffffffff && low === 0xffffffff) return 0;
    duration = high * 2 ** 32 + low;
  }

  if (!timescale || !duration || !Number.isSafeInteger(duration)) return 0;
  const durationMs = Math.round((duration / timescale) * 1000);
  return Number.isSafeInteger(durationMs) && durationMs > 0 ? durationMs : 0;
}

function handlerType(bytes, box) {
  if (!box) return '';
  const offset = box.offset + box.header + 8;
  if (offset + 4 > box.offset + box.size) return '';
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

export function inspectMp4Bytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 32) return null;
  const top = findBoxes(bytes, 0, bytes.length, new Set(['ftyp', 'moov']));
  if (!top.some((box) => box.type === 'ftyp')) return null;
  const moov = top.find((box) => box.type === 'moov');
  if (!moov) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const children = findBoxes(bytes, moov.offset + moov.header, moov.offset + moov.size, new Set(['mvhd', 'trak']));
  const mvhd = children.find((box) => box.type === 'mvhd');
  const movieDurationMs = fullBoxDurationMs(bytes, view, mvhd);

  let width = 0;
  let height = 0;
  let videoDurationMs = 0;
  for (const trak of children.filter((box) => box.type === 'trak')) {
    const trackBoxes = findBoxes(bytes, trak.offset + trak.header, trak.offset + trak.size, new Set(['tkhd', 'mdia']));
    const tkhd = trackBoxes.find((box) => box.type === 'tkhd');
    if (!tkhd) continue;
    const base = tkhd.offset + tkhd.header;
    const tkVersion = bytes[base];
    const data = base + 4;
    const dimensionOffset = tkVersion === 1 ? data + 84 : data + 72;
    if (dimensionOffset + 8 > tkhd.offset + tkhd.size) continue;
    let w = fixed16(view.getUint32(dimensionOffset, false));
    let h = fixed16(view.getUint32(dimensionOffset + 4, false));
    // tkhd stores encoded dimensions followed by a display transform. Camera
    // MP4s commonly use a quarter turn; players/transcoders apply it, so the
    // attachment layout must describe the rotated display as well.
    const matrix = dimensionOffset - 36;
    const a = view.getInt32(matrix, false);
    const b = view.getInt32(matrix + 4, false);
    const c = view.getInt32(matrix + 12, false);
    const d = view.getInt32(matrix + 16, false);
    const quarterTurn = Math.abs(a) <= 1 && Math.abs(d) <= 1
      && Math.abs(Math.abs(b) - 65536) <= 1 && Math.abs(Math.abs(c) - 65536) <= 1;
    if (quarterTurn) [w, h] = [h, w];
    const mdia = trackBoxes.find((box) => box.type === 'mdia');
    const mediaBoxes = mdia
      ? findBoxes(bytes, mdia.offset + mdia.header, mdia.offset + mdia.size, new Set(['mdhd', 'hdlr']))
      : [];
    const mediaDurationMs = fullBoxDurationMs(bytes, view, mediaBoxes.find((box) => box.type === 'mdhd'));
    const mediaHandler = handlerType(bytes, mediaBoxes.find((box) => box.type === 'hdlr'));
    const isVideoTrack = mediaHandler === 'vide' || (w > 0 && h > 0);

    if (isVideoTrack && w * h > width * height) {
      width = w;
      height = h;
      videoDurationMs = mediaDurationMs;
    }
  }
  const durationMs = videoDurationMs || movieDurationMs;
  if (!width || !height) return null;
  if (!durationMs) return null;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || durationMs > MAX_VIDEO_DURATION_MS) return null;
  return { contentType: 'video/mp4', width, height, durationMs };
}

async function selectMedia(id, auth = '') {
  const params = new URLSearchParams({
    id: `eq.${id}`,
    select: 'id,owner_id,post_id,object_key,media_kind,content_type,size_bytes,width,height,duration_ms,alt_text,position,upload_status,expires_at,finalized_at',
    limit: '1',
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
    headers: supabaseHeaders(auth),
  });
  if (!response.ok) return null;
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function selectVideoMediaForDelivery(request, id, auth) {
  const cache = globalThis.caches?.default;
  if (!cache || !auth) return selectMedia(id, auth);

  // Cache only a successful, token-scoped RLS result for the burst of range
  // requests a browser makes when it starts a video. Never cache denials.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(auth));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const url = new URL(request.url);
  url.pathname = `/__sauti_media_access/${id}`;
  url.search = `?token=${tokenHash}`;
  const key = new Request(url.toString());
  const cached = await cache.match(key).catch(() => null);
  if (cached) return cached.json();

  const row = await selectMedia(id, auth);
  if (row?.upload_status === 'attached' && row.media_kind === 'video') {
    await cache.put(key, new Response(JSON.stringify(row), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3' },
    })).catch(() => {});
  }
  return row;
}

async function insertPending(session, row) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?select=id,object_key,media_kind,content_type,size_bytes,upload_status,expires_at`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(session.auth),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  });
  if (!response.ok) return null;
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function patchMedia(session, id, patch, expectedStatus = '') {
  const params = new URLSearchParams({ id: `eq.${id}`, owner_id: `eq.${session.user.id}`, select: 'id,upload_status,finalized_at' });
  if (expectedStatus) {
    params.set('upload_status', `eq.${expectedStatus}`);
    params.set('post_id', 'is.null');
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
    method: 'PATCH',
    headers: {
      ...supabaseHeaders(session.auth),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(patch),
  });
  if (!response.ok) return null;
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function deleteMediaRow(session, id, expectedStatus = '') {
  const params = new URLSearchParams({ id: `eq.${id}`, owner_id: `eq.${session.user.id}`, post_id: 'is.null', select: 'id' });
  if (expectedStatus) params.set('upload_status', `eq.${expectedStatus}`);
  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
    method: 'DELETE',
    headers: { ...supabaseHeaders(session.auth), Prefer: 'return=representation' },
  });
  if (!response.ok) return false;
  const rows = await response.json().catch(() => []);
  return Boolean(Array.isArray(rows) && rows[0]?.id);
}

async function cleanupExpiredOwnerUploads(session, env) {
  const params = new URLSearchParams({
    owner_id: `eq.${session.user.id}`,
    post_id: 'is.null',
    expires_at: `lt.${new Date().toISOString()}`,
    select: 'id,object_key,media_kind',
    limit: '12',
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
    headers: supabaseHeaders(session.auth),
  });
  if (!response.ok) return;

  const rows = await response.json().catch(() => []);
  if (!Array.isArray(rows) || !rows.length) return;

  await Promise.all(rows.map(async (row) => {
    if (!row?.id) return;
    const deleteParams = new URLSearchParams({
      id: `eq.${row.id}`,
      owner_id: `eq.${session.user.id}`,
      post_id: 'is.null',
      select: 'id',
    });
    const removal = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${deleteParams}`, {
      method: 'DELETE',
      headers: { ...supabaseHeaders(session.auth), Prefer: 'return=representation' },
    }).catch(() => null);
    const deleted = removal?.ok ? await removal.json().catch(() => []) : [];
    // Pending Room holds reject DB deletion. Never delete bytes first: another
    // transaction can claim an upload after the expired-upload SELECT.
    if (Array.isArray(deleted) && deleted.some((item) => item.id === row.id)) {
      await Promise.all(sautiMediaObjectKeys(row).map((key) => env.SAUTI_MEDIA.delete(key).catch(() => {})));
    }
  }));
}

async function beginUpload(request, env) {
  if (!env.SAUTI_MEDIA) return apiError(503, 'MEDIA_NOT_READY', 'Post media is not enabled yet.');
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before adding media.');

  await cleanupExpiredOwnerUploads(session, env);

  const limited = await consumeLimit(env.SAUTI_MEDIA_BEGIN_LIMITER, session.user.id);
  if (!limited.ready) return apiError(503, 'RATE_LIMIT_NOT_READY', 'Media uploads are not ready yet.');
  if (!limited.allowed) return apiError(429, 'RATE_LIMITED', 'You are starting uploads too quickly.');

  const payload = await request.json().catch(() => null);
  const contentType = String(payload?.content_type || '').toLowerCase();
  const sizeBytes = Number(payload?.size_bytes || 0);
  const type = TYPES[contentType];
  if (!type) return apiError(415, 'UNSUPPORTED_MEDIA', 'Use JPEG, PNG, WebP or MP4 media.');
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > type.limit) {
    return apiError(413, 'FILE_TOO_LARGE', type.kind === 'video' ? 'Videos must be 100 MB or smaller.' : 'Images must be 8 MB or smaller.');
  }

  const id = crypto.randomUUID();
  const objectKey = `sauti/${session.user.id}/${id}.${type.extension}`;
  const expiresAt = new Date(Date.now() + UPLOAD_TTL_MS).toISOString();
  const row = await insertPending(session, {
    id,
    owner_id: session.user.id,
    object_key: objectKey,
    media_kind: type.kind,
    content_type: contentType,
    size_bytes: sizeBytes,
    upload_status: 'pending',
    expires_at: expiresAt,
  });
  if (!row) return apiError(409, 'UPLOAD_BEGIN_FAILED', 'The media upload could not be started.');

  return json(201, {
    ok: true,
    data: {
      id,
      upload_url: `/api/sauti-media/upload/${id}`,
      finalize_url: `/api/sauti-media/finalize/${id}`,
      expires_at: expiresAt,
    },
  });
}

async function uploadMedia(request, env, id) {
  if (!env.SAUTI_MEDIA) return apiError(503, 'MEDIA_NOT_READY', 'Post media is not enabled yet.');
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before uploading media.');

  const row = await selectMedia(id, session.auth);
  if (!row || row.owner_id !== session.user.id || row.post_id || row.upload_status !== 'pending') {
    return apiError(404, 'UPLOAD_NOT_FOUND', 'This upload is unavailable.');
  }
  if (Date.parse(row.expires_at) < Date.now()) return apiError(410, 'UPLOAD_EXPIRED', 'This upload expired. Add the file again.');

  const declared = TYPES[row.content_type];
  const contentType = String(request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (!declared || contentType !== row.content_type) return apiError(415, 'CONTENT_TYPE_MISMATCH', 'The uploaded file type changed.');

  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength && contentLength !== Number(row.size_bytes)) return apiError(400, 'SIZE_MISMATCH', 'The uploaded file size changed.');

  let bytes;
  try { bytes = new Uint8Array(await request.arrayBuffer()); } catch {
    return apiError(400, 'UPLOAD_INTERRUPTED', 'The upload was interrupted. Try again.');
  }
  if (bytes.byteLength !== Number(row.size_bytes) || bytes.byteLength > declared.limit) {
    return apiError(400, 'SIZE_MISMATCH', 'The uploaded file size changed.');
  }

  let inspected;
  if (declared.kind === 'image') {
    inspected = inspectImageBytes(bytes);
    if (!inspected || inspected.contentType !== row.content_type || inspected.width > MAX_DIMENSION || inspected.height > MAX_DIMENSION) {
      return apiError(415, 'INVALID_MEDIA_BYTES', 'The image contents are invalid or unsupported.');
    }
    inspected.durationMs = null;
  } else {
    inspected = inspectMp4Bytes(bytes);
    if (!inspected) {
      await deleteMediaRow(session, id, 'pending').catch(() => false);
      return apiError(415, 'INVALID_VIDEO', 'Use a valid MP4 video no longer than 2 minutes.');
    }
    if (Number(inspected.durationMs || 0) > SHORT_VIDEO_DURATION_MS) {
      await deleteMediaRow(session, id, 'pending').catch(() => false);
      return apiError(422, 'VIDEO_TOO_LONG', 'This video is longer than 60 seconds. Trim it in the composer before uploading.');
    }
  }

  try {
    // The pending SELECT precedes body consumption. Another request may have
    // finalized/queued/published this ID during that await, so only an atomic
    // first write can protect the existing bytes. A HEAD check alone races.
    const stored = await env.SAUTI_MEDIA.put(row.object_key, bytes, {
      onlyIf: { etagDoesNotMatch: '*' },
      httpMetadata: { contentType: row.content_type },
      customMetadata: {
        ownerId: session.user.id,
        mediaId: id,
        validated: 'true',
        mediaKind: row.media_kind,
        width: String(inspected.width),
        height: String(inspected.height),
        durationMs: inspected.durationMs == null ? '' : String(inspected.durationMs),
      },
    });
    if (!stored) return apiError(409, 'UPLOAD_ALREADY_STORED', 'This media was already stored. Refresh its status or add the file again.');
  } catch {
    return apiError(502, 'R2_UPLOAD_FAILED', 'The media could not be stored. Try again.');
  }

  const patched = await patchMedia(session, id, {
    width: inspected.width,
    height: inspected.height,
    duration_ms: inspected.durationMs,
    upload_status: 'uploaded',
  }, 'pending').catch(() => null);
  if (!patched) {
    // Only this request's new object may be cleaned, and only after confirmed
    // deletion of its STILL-pending metadata. A ready/held/attached row, failed
    // DELETE or zero-row response must preserve its bytes.
    const removed = await deleteMediaRow(session, id, 'pending').catch(() => false);
    if (removed) await Promise.all(sautiMediaObjectKeys(row).map((key) => env.SAUTI_MEDIA.delete(key).catch(() => {})));
    return apiError(409, 'UPLOAD_METADATA_FAILED', 'The upload could not be recorded.');
  }

  return json(200, { ok: true, data: { id, width: inspected.width, height: inspected.height, duration_ms: inspected.durationMs } });
}

async function createSautiVideoVariant(env, row, id, quality) {
  const dimensions = videoVariantDimensions(row, quality);
  const objectKey = sautiVideoVariantObjectKey(row?.object_key, quality);
  if (!dimensions || !objectKey || !env?.MEDIA || !env?.SAUTI_MEDIA) {
    return '';
  }

  const existing = await env.SAUTI_MEDIA.head(objectKey).catch(() => null);
  if (existing) return objectKey;

  const jobKey = `${id}:${quality}`;
  if (videoVariantJobs.has(jobKey)) return videoVariantJobs.get(jobKey);

  const job = (async () => {
    const original = await env.SAUTI_MEDIA.get(row.object_key);
    if (!original?.body) return '';

    const result = env.MEDIA
      .input(original.body)
      .transform({ ...dimensions, fit: 'scale-down' })
      .output({ mode: 'video', audio: true });
    // R2 requires a known length for Worker-created streams. Media
    // Transformations currently returns an unbounded ReadableStream.
    const body = await new Response(await result.media()).arrayBuffer();
    await env.SAUTI_MEDIA.put(objectKey, body, {
      httpMetadata: { contentType: 'video/mp4' },
      customMetadata: {
        ownerId: String(row.owner_id || ''),
        mediaId: id,
        mediaKind: 'video',
        quality: String(quality),
        variantVersion: VIDEO_VARIANT_VERSION,
        sourceEtag: String(original.etag || ''),
      },
    });
    return objectKey;
  })().catch((error) => {
    console.warn('Sauti video rendition failed', {
      quality,
      code: String(error?.code || ''),
      message: String(error?.message || 'Unknown media transform error').slice(0, 160),
    });
    return '';
  }).finally(() => videoVariantJobs.delete(jobKey));

  videoVariantJobs.set(jobKey, job);
  return job;
}

async function createSautiVideoPoster(env, row, id) {
  if (row?.media_kind !== 'video' || !env?.MEDIA || !env?.SAUTI_MEDIA) return '';
  const objectKey = sautiVideoPosterObjectKey(row.object_key);
  if (await env.SAUTI_MEDIA.head(objectKey).catch(() => null)) return objectKey;
  if (videoPosterJobs.has(id)) return videoPosterJobs.get(id);

  const job = (async () => {
    const original = await env.SAUTI_MEDIA.get(row.object_key);
    if (!original?.body) return '';
    const time = Number(row.duration_ms) >= 1500 ? '1s' : '0s';
    const result = env.MEDIA.input(original.body)
      .transform({ width: 640, fit: 'scale-down' })
      .output({ mode: 'frame', time, format: 'jpg' });
    const body = await new Response(await result.media()).arrayBuffer();
    if (!body.byteLength) return '';
    await env.SAUTI_MEDIA.put(objectKey, body, {
      httpMetadata: { contentType: 'image/jpeg' },
      customMetadata: {
        ownerId: String(row.owner_id || ''),
        mediaId: id,
        mediaKind: 'video-poster',
        variantVersion: VIDEO_POSTER_VERSION,
        sourceEtag: String(original.etag || ''),
      },
    });
    return objectKey;
  })().catch((error) => {
    console.warn('Sauti video poster failed', {
      code: String(error?.code || ''),
      message: String(error?.message || 'Unknown media transform error').slice(0, 160),
    });
    return '';
  }).finally(() => videoPosterJobs.delete(id));
  videoPosterJobs.set(id, job);
  return job;
}

function prewarmSautiVideoVariants(env, row, id, ctx) {
  if (row?.media_kind !== 'video' || !ctx?.waitUntil || !env?.MEDIA) return;
  ctx.waitUntil(Promise.allSettled(
    [createSautiVideoPoster(env, row, id),
      ...availableVideoQualities(row).map((quality) => createSautiVideoVariant(env, row, id, quality))],
  ));
}

async function finalizeUpload(request, env, id, ctx = null) {
  if (!env.SAUTI_MEDIA) return apiError(503, 'MEDIA_NOT_READY', 'Post media is not enabled yet.');
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before finalizing media.');

  const row = await selectMedia(id, session.auth);
  if (!row || row.owner_id !== session.user.id || row.post_id || !['uploaded', 'ready'].includes(row.upload_status)) {
    return apiError(404, 'UPLOAD_NOT_FOUND', 'This upload is unavailable.');
  }
  if (row.upload_status === 'ready') return json(200, { ok: true, data: { id, ready: true } });

  const object = await env.SAUTI_MEDIA.head(row.object_key);
  if (
    !object ||
    object.size !== Number(row.size_bytes) ||
    object.customMetadata?.ownerId !== session.user.id ||
    object.customMetadata?.mediaId !== id ||
    object.customMetadata?.validated !== 'true'
  ) {
    return apiError(409, 'FINALIZE_VALIDATION_FAILED', 'The stored media failed validation.');
  }

  const finalizedAt = new Date().toISOString();
  const patched = await patchMedia(session, id, { upload_status: 'ready', finalized_at: finalizedAt });
  if (!patched) return apiError(409, 'FINALIZE_FAILED', 'The media could not be finalized.');

  prewarmSautiVideoVariants(env, row, id, ctx);

  return json(200, {
    ok: true,
    data: {
      id,
      ready: true,
      media_kind: row.media_kind,
      content_type: row.content_type,
      width: row.width,
      height: row.height,
      duration_ms: row.duration_ms,
      preview_url: `/api/sauti-media/${id}`,
    },
  });
}

async function removeUpload(request, env, id) {
  if (!env.SAUTI_MEDIA) return apiError(503, 'MEDIA_NOT_READY', 'Post media is not enabled yet.');
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before removing media.');
  const row = await selectMedia(id, session.auth);
  if (!row || row.owner_id !== session.user.id || row.post_id) return apiError(404, 'MEDIA_NOT_FOUND', 'This media is unavailable.');
  const deleted = await deleteMediaRow(session, id);
  if (!deleted) return apiError(409, 'MEDIA_REMOVE_FAILED', 'The media could not be removed.');
  await Promise.all(sautiMediaObjectKeys(row).map((key) => env.SAUTI_MEDIA.delete(key).catch(() => {})));
  return json(200, { ok: true, data: { id, removed: true } });
}

async function serveOriginalMedia(request, env, row, id) {
  const etag = mediaVariantEtag(id);
  const headers = mediaResponseHeaders(row.content_type, etag);
  const video = row.media_kind === 'video';
  const rangeHeader = video ? String(request.headers.get('Range') || '') : '';
  if (video) headers.set('Accept-Ranges', 'bytes');
  if (!rangeHeader && requestHasEtag(request, etag)) return new Response(null, { status: 304, headers });

  if (request.method === 'HEAD') {
    const object = await mediaDeliveryPhase('ORIGINAL_R2_HEAD', () => env.SAUTI_MEDIA.head(row.object_key));
    if (!object) return apiError(404, 'MEDIA_NOT_FOUND', 'This media is unavailable.');
    object.writeHttpMetadata(headers);
    headers.set('Cache-Control', video ? 'private, max-age=300, must-revalidate' : 'private, no-store, max-age=0');
    headers.set('Content-Length', String(object.size));
    if (video) headers.set('Accept-Ranges', 'bytes');
    headers.set('ETag', etag);
    return new Response(null, { status: 200, headers });
  }

  const object = await mediaDeliveryPhase('ORIGINAL_R2_GET', () => env.SAUTI_MEDIA.get(
    row.object_key,
    rangeHeader ? { range: boundedSautiVideoRange(rangeHeader, row.size_bytes) || request.headers } : undefined,
  ));
  if (!object) return apiError(404, 'MEDIA_NOT_FOUND', 'This media is unavailable.');
  object.writeHttpMetadata(headers);
  headers.set('Cache-Control', video ? 'private, max-age=300, must-revalidate' : 'private, no-store, max-age=0');
  headers.set('Content-Security-Policy', "default-src 'none'");
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Disposition', 'inline');
  headers.set('ETag', etag);
  headers.set('X-Sauti-Media-Variant', 'original');
  if (video) headers.set('Accept-Ranges', 'bytes');

  if (video && object.range) {
    const length = Number(object.range.length || object.range.suffix || 0);
    const offset = Number.isFinite(object.range.offset)
      ? Number(object.range.offset)
      : Math.max(0, Number(object.size || 0) - length);
    if (length > 0) {
      headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
      headers.set('Content-Length', String(length));
      return new Response(object.body, { status: 206, headers });
    }
  }

  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}

async function serveVideoVariant(request, env, row, id, quality, ctx = null) {
  const objectKey = sautiVideoVariantObjectKey(row.object_key, quality);
  if (!objectKey || row.media_kind !== 'video') return serveOriginalMedia(request, env, row, id);
  // Media Transformations currently caps output at one minute. A longer
  // variant would silently end before the source video does.
  if (!videoVariantDimensions(row, quality)) {
    return serveOriginalMedia(request, env, row, id);
  }

  let available = await env.SAUTI_MEDIA.head(objectKey).catch(() => null);
  if (!available && request.method !== 'HEAD') {
    const generation = createSautiVideoVariant(env, row, id, quality);
    if (ctx?.waitUntil) {
      // Keep playback responsive while the first request warms this rendition.
      ctx.waitUntil(generation);
    } else {
      const generatedKey = await generation;
      if (generatedKey) available = await env.SAUTI_MEDIA.head(generatedKey).catch(() => null);
    }
  }
  if (!available) return serveOriginalMedia(request, env, row, id);

  const etag = videoVariantEtag(id, quality);
  const headers = mediaResponseHeaders('video/mp4', etag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'private, max-age=300, must-revalidate');
  headers.set('X-Sauti-Media-Variant', `video-${VIDEO_VARIANT_VERSION};q=${quality}`);
  headers.set('X-Sauti-Video-Quality', `${quality}p`);
  const rangeHeader = String(request.headers.get('Range') || '');
  if (!rangeHeader && requestHasEtag(request, etag)) return new Response(null, { status: 304, headers });

  if (request.method === 'HEAD') {
    available.writeHttpMetadata(headers);
    headers.set('Content-Length', String(available.size));
    return new Response(null, { status: 200, headers });
  }

  const object = await mediaDeliveryPhase('VARIANT_R2_GET', () => env.SAUTI_MEDIA.get(
    objectKey,
    rangeHeader ? { range: boundedSautiVideoRange(rangeHeader, available.size) || request.headers } : undefined,
  ));
  if (!object) return serveOriginalMedia(request, env, row, id);
  object.writeHttpMetadata(headers);
  headers.set('Content-Security-Policy', "default-src 'none'");
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Disposition', 'inline');

  if (object.range) {
    const length = Number(object.range.length || object.range.suffix || 0);
    const offset = Number.isFinite(object.range.offset)
      ? Number(object.range.offset)
      : Math.max(0, Number(object.size || 0) - length);
    if (length > 0) {
      headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
      headers.set('Content-Length', String(length));
      return new Response(object.body, { status: 206, headers });
    }
  }

  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}

async function serveVideoPoster(request, env, row, id) {
  if (row.media_kind !== 'video') return apiError(404, 'MEDIA_NOT_FOUND', 'This media is unavailable.');
  const objectKey = sautiVideoPosterObjectKey(row.object_key);
  let available = await env.SAUTI_MEDIA.head(objectKey).catch(() => null);
  if (!available && request.method === 'GET') {
    const generated = await createSautiVideoPoster(env, row, id);
    if (generated) available = await env.SAUTI_MEDIA.head(generated).catch(() => null);
  }
  if (!available) return apiError(404, 'POSTER_UNAVAILABLE', 'This video has no preview image yet.');

  const etag = `W/"sauti-${id}-poster-${VIDEO_POSTER_VERSION}"`;
  const headers = mediaResponseHeaders('image/jpeg', etag);
  headers.set('Cache-Control', 'private, max-age=300, must-revalidate');
  headers.set('X-Sauti-Media-Variant', `poster-${VIDEO_POSTER_VERSION}`);
  if (requestHasEtag(request, etag)) return new Response(null, { status: 304, headers });
  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(available.size));
    return new Response(null, { status: 200, headers });
  }
  const object = await env.SAUTI_MEDIA.get(objectKey);
  if (!object) return apiError(404, 'POSTER_UNAVAILABLE', 'This video has no preview image yet.');
  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}

async function serveImageVariant(request, env, row, id, width) {
  if (!responsiveImagesEnabled(env) || row.media_kind !== 'image') {
    return serveOriginalMedia(request, env, row, id);
  }

  const etag = mediaVariantEtag(id, width);
  const clientHeaders = mediaResponseHeaders('image/webp', etag, width);
  if (requestHasEtag(request, etag)) return new Response(null, { status: 304, headers: clientHeaders });
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers: clientHeaders });

  const cache = globalThis.caches?.default;
  const cacheKey = mediaVariantCacheKey(request, id, width);
  if (cache) {
    const cached = await cache.match(cacheKey).catch(() => null);
    if (cached) {
      const headers = mediaResponseHeaders(cached.headers.get('Content-Type') || 'image/webp', etag, width);
      headers.set('X-Sauti-Media-Cache', 'HIT');
      return new Response(cached.body, { status: 200, headers });
    }
  }

  const original = await env.SAUTI_MEDIA.get(row.object_key);
  if (!original) return apiError(404, 'MEDIA_NOT_FOUND', 'This media is unavailable.');

  const sourceWidth = Math.max(1, Number(row.width || width));
  const targetWidth = Math.max(1, Math.min(width, sourceWidth));

  try {
    const output = await env.IMAGES
      .input(original.body)
      .transform({ width: targetWidth, fit: 'scale-down' })
      .output({ format: 'image/webp', quality: 85, anim: true });
    const transformed = output.response();
    if (!transformed.ok) return serveOriginalMedia(request, env, row, id);

    const edgeHeaders = new Headers();
    edgeHeaders.set('Content-Type', transformed.headers.get('Content-Type') || 'image/webp');
    edgeHeaders.set('Cache-Control', `public, max-age=${IMAGE_VARIANT_EDGE_TTL_SECONDS}, immutable`);
    edgeHeaders.set('ETag', etag);
    edgeHeaders.set('X-Sauti-Media-Variant', `${IMAGE_VARIANT_VERSION};w=${width}`);
    const edgeResponse = new Response(transformed.body, { status: 200, headers: edgeHeaders });

    if (cache) await cache.put(cacheKey, edgeResponse.clone()).catch(() => {});

    const headers = mediaResponseHeaders(edgeHeaders.get('Content-Type'), etag, width);
    headers.set('X-Sauti-Media-Cache', 'MISS');
    return new Response(edgeResponse.body, { status: 200, headers });
  } catch {
    return serveOriginalMedia(request, env, row, id);
  }
}

export async function servePublicSautiMediaPreview(request, env, media) {
  if (!env.SAUTI_MEDIA) return apiError(503, 'MEDIA_NOT_READY', 'Post media is not enabled yet.');

  const id = uuid(media?.id);
  const ownerId = uuid(media?.owner_id);
  const contentType = String(media?.content_type || '').toLowerCase();
  const declared = TYPES[contentType];
  const kind = media?.media_kind === 'video' ? 'video' : media?.media_kind === 'image' ? 'image' : '';
  if (!id || !ownerId || !declared || declared.kind !== kind) {
    return apiError(404, 'MEDIA_NOT_FOUND', 'This media is unavailable.');
  }

  const row = {
    id,
    owner_id: ownerId,
    object_key: `sauti/${ownerId}/${id}.${declared.extension}`,
    media_kind: kind,
    content_type: contentType,
    width: Math.max(0, Number(media?.width || 0)) || null,
    height: Math.max(0, Number(media?.height || 0)) || null,
    duration_ms: Math.max(0, Number(media?.duration_ms || 0)) || null,
    upload_status: 'attached',
  };

  const url = new URL(request.url);
  if (kind === 'video') {
    if (url.searchParams.get('poster') !== '1') {
      return apiError(401, 'AUTH_REQUIRED', 'Join or sign in to watch this video.');
    }
    return serveVideoPoster(request, env, row, id);
  }

  const width = normalizeSautiMediaVariantWidth(url.searchParams.get('w'));
  if (width) return serveImageVariant(request, env, row, id, width);
  return serveOriginalMedia(request, env, row, id);
}

async function serveMedia(request, env, id, ctx = null) {
  if (!env.SAUTI_MEDIA) return apiError(503, 'MEDIA_NOT_READY', 'Post media is not enabled yet.');
  const deliveryAuth = mediaDeliveryAuthorization(request);
  const row = await mediaDeliveryPhase('METADATA_LOOKUP', () => selectVideoMediaForDelivery(request, id, deliveryAuth));
  if (!row || !['ready', 'attached'].includes(row.upload_status)) return apiError(404, 'MEDIA_NOT_FOUND', 'This media is unavailable.');

  const url = new URL(request.url);
  const posterOnly = url.searchParams.get('poster') === '1';
  if (row.media_kind === 'video' && !deliveryAuth && !posterOnly) {
    return apiError(401, 'AUTH_REQUIRED', 'Join or sign in to watch this video.');
  }

  const width = normalizeSautiMediaVariantWidth(url.searchParams.get('w'));
  const quality = normalizeSautiVideoQuality(url.searchParams.get('quality'));
  const indexed = !posterOnly && row.media_kind === 'video'
    ? await servePrecomputedOriginalIndex(request, env, row, mediaDeliveryPhase) : null;
  if (indexed) return indexed;
  if (posterOnly) return serveVideoPoster(request, env, row, id);
  if (width && row.media_kind === 'image') return serveImageVariant(request, env, row, id, width);
  if (quality && row.media_kind === 'video') return serveVideoVariant(request, env, row, id, quality, ctx);
  return serveOriginalMedia(request, env, row, id);
}

export async function handleSautiMediaRequest(request, env, ctx = null) {
  const url = new URL(request.url);

  if (url.pathname === '/api/sauti-media/status' && request.method === 'GET') {
    return json(200, {
      ok: true,
      data: {
        ready: Boolean(env.SAUTI_MEDIA),
        responsive_images: responsiveImagesEnabled(env),
        image_variant_widths: IMAGE_VARIANT_WIDTHS,
        adaptive_video: Boolean(env.SAUTI_MEDIA && env.MEDIA),
        video_variant_qualities: VIDEO_VARIANT_QUALITIES,
      },
    });
  }
  if (url.pathname === '/api/sauti-media/session' && request.method === 'POST') {
    return createVideoMediaSession(request);
  }
  if (url.pathname === '/api/sauti-media/session' && request.method === 'DELETE') {
    return clearVideoMediaSession();
  }
  if (url.pathname === '/api/sauti-media/begin' && request.method === 'POST') return beginUpload(request, env);

  let match = url.pathname.match(/^\/api\/sauti-media\/upload\/([0-9a-f-]{36})$/i);
  if (match && request.method === 'PUT') return uploadMedia(request, env, uuid(match[1]));

  match = url.pathname.match(/^\/api\/sauti-media\/finalize\/([0-9a-f-]{36})$/i);
  if (match && request.method === 'POST') return finalizeUpload(request, env, uuid(match[1]), ctx);

  match = url.pathname.match(/^\/api\/sauti-media\/([0-9a-f-]{36})$/i);
  if (match && (request.method === 'GET' || request.method === 'HEAD')) return serveMedia(request, env, uuid(match[1]), ctx);
  if (match && request.method === 'DELETE') return removeUpload(request, env, uuid(match[1]));

  return null;
}
