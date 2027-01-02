// Cache only public, release-scoped resources. Never apply this cache to API
// responses, app shells, identities, media, or signed-in/conditional requests.
const APP_HOSTS = new Set(['sautilink.com', 'www.sautilink.com']);
const ASSOCIATION_HOSTS = new Set([
  ...APP_HOSTS, 'router.sautilink.com', 'www.router.sautilink.com',
  'cloudengine.sautilink.com', 'wifi.sautilink.com', 'business.sautilink.com',
  'tz.sautilink.com', 'mobile.sautilink.com',
]);
const BYPASS_HEADERS = [
  'Authorization', 'Cookie', 'Range', 'If-Match', 'If-None-Match',
  'If-Modified-Since', 'If-Unmodified-Since', 'If-Range', 'Origin',
  'Cache-Control', 'Pragma', 'Upgrade',
];
const STORED_CONTROL = 'X-SautiLink-Edge-Original-Cache-Control';
const EDGE_STATUS = 'X-SautiLink-Public-Cache';
const EDGE_TTL_SECONDS = 120;

export function publicCacheKind(request) {
  if (request.method !== 'GET' || BYPASS_HEADERS.some(h => request.headers.has(h))) return null;
  const url = new URL(request.url);
  if (url.protocol !== 'https:') return null;
  if (ASSOCIATION_HOSTS.has(url.hostname) && !url.search &&
      (url.pathname === '/.well-known/assetlinks.json' ||
       url.pathname === '/.well-known/web-app-origin-association')) return 'json';
  if (!APP_HOSTS.has(url.hostname) || !/^\/app\/assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9._-]+\.(?:js|css)$/.test(url.pathname)) return null;
  if (!/^\?v=[a-f0-9]{12}$/.test(url.search)) return null;
  return url.pathname.endsWith('.css') ? 'css' : 'js';
}

function cacheable(response, kind) {
  if (response.status !== 200 || response.headers.has('Set-Cookie') ||
      response.headers.has('Content-Range') || response.headers.has('Content-Encoding') ||
      response.headers.has('Vary')) return false;
  const control = response.headers.get('Cache-Control') || '';
  if (!/(?:^|,)\s*public\s*(?:,|$)/i.test(control) ||
      /(?:^|,)\s*(?:private|no-store|no-cache)(?:\s*=|\s*,|\s*$)/i.test(control) ||
      !/(?:^|,)\s*max-age\s*=\s*[1-9]\d*\s*(?:,|$)/i.test(control) ||
      /(?:^|,)\s*s-maxage\s*=\s*0\s*(?:,|$)/i.test(control)) return false;
  const type = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  return kind === 'json' ? type === 'application/json' :
    kind === 'css' ? type === 'text/css' :
    ['application/javascript', 'text/javascript', 'application/ecmascript', 'text/ecmascript'].includes(type);
}

export async function withPublicEdgeCache(request, env, ctx, loadResponse) {
  const kind = publicCacheKind(request);
  const version = env?.PUBLIC_CACHE_VERSION?.id;
  // No cache without a deployment-specific key or in an unsupported runtime.
  if (!kind || typeof version !== 'string' || !/^[a-f0-9-]{16,64}$/i.test(version) ||
      typeof ctx?.waitUntil !== 'function') return loadResponse();
  let cache;
  try { cache = globalThis.caches?.default; } catch { return loadResponse(); }
  if (!cache) return loadResponse();
  const url = new URL(request.url);
  url.searchParams.set('__sl_public_cache_release', version);
  const key = new Request(url.toString(), { method: 'GET' });
  try {
    const hit = await cache.match(key);
    const control = hit?.headers.get(STORED_CONTROL);
    if (hit && hit.status === 200 && control) {
      const headers = new Headers(hit.headers);
      headers.delete(STORED_CONTROL);
      headers.set('Cache-Control', control);
      headers.set(EDGE_STATUS, 'HIT');
      const supplied = request.headers.get('X-Request-ID') || '';
      headers.set('X-Request-ID', /^[A-Za-z0-9._:-]{8,128}$/.test(supplied) ? supplied : crypto.randomUUID());
      return new Response(hit.body, { status: 200, statusText: hit.statusText, headers });
    }
  } catch { /* Cache failures must not break the existing request path. */ }
  const response = await loadResponse();
  if (!cacheable(response, kind)) return response;
  try {
    const clone = response.clone();
    const headers = new Headers(clone.headers);
    headers.set(STORED_CONTROL, headers.get('Cache-Control'));
    const control = headers.get('Cache-Control');
    const maxAge = Number(/(?:^|,)\s*max-age\s*=\s*(\d+)/i.exec(control)?.[1] || 0);
    const sharedMaxAge = Number(/(?:^|,)\s*s-maxage\s*=\s*(\d+)/i.exec(control)?.[1] ?? maxAge);
    headers.set('Cache-Control', 'public, max-age=' + Math.min(EDGE_TTL_SECONDS, maxAge, sharedMaxAge));
    headers.delete('X-Request-ID');
    headers.delete(EDGE_STATUS);
    headers.delete('Age');
    ctx.waitUntil(cache.put(key, new Response(clone.body, {
      status: clone.status, statusText: clone.statusText, headers,
    })).catch(() => {}));
  } catch { /* Cache population is optional. */ }
  return response;
}
