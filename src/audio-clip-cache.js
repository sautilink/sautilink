// Public, already-authorized preview clips only. Never cache account requests.
export function createAudioClipCache({ fetcher = globalThis.fetch, now = Date.now,
  maxBytes = 8 * 1024 * 1024, ttlMs = 45000,
  createUrl = blob => URL.createObjectURL(blob), revokeUrl = url => URL.revokeObjectURL(url) } = {}) {
  const entries = new Map(), pending = new Map();
  let bytes = 0;
  function sweep(required = 0) {
    for (const [key, row] of entries) {
      if (row.refs || (now() - row.at < ttlMs && bytes + required <= maxBytes)) continue;
      revokeUrl(row.url); bytes -= row.bytes; entries.delete(key);
    }
  }
  function lease(row) {
    row.refs++; row.at = now(); let released = false;
    return { url: row.url, release() { if (released) return; released = true; row.refs--; sweep(); } };
  }
  return {
    async acquire(path) {
      if (!/^\/api\/music\/tracks\/[a-z0-9-]{1,80}\/preview\?/.test(path)) throw new Error('Invalid audio clip.');
      sweep();
      const cached = entries.get(path);
      if (cached) return lease(cached);
      let request = pending.get(path);
      if (!request) {
        request = (async () => {
          const response = await fetcher(path, { credentials: 'omit' });
          if (!response.ok) throw new Error('Audio preview unavailable.');
          const declared = Number(response.headers.get('Content-Length'));
          if (declared > maxBytes) { await response.body?.cancel(); return null; }
          const reader = response.body?.getReader();
          if (!reader) return null;
          const chunks = []; let size = 0;
          try {
            while (true) {
              const { done, value } = await reader.read(); if (done) break;
              size += value.byteLength;
              if (size > maxBytes) { await reader.cancel(); return null; }
              chunks.push(value);
            }
          } finally { reader.releaseLock(); }
          sweep(size);
          if (bytes + size > maxBytes) return null;
          const row = { url: createUrl(new Blob(chunks, { type: response.headers.get('Content-Type') || 'audio/wav' })),
            bytes: size, refs: 0, at: now() };
          entries.set(path, row); bytes += size; return row;
        })();
        pending.set(path, request);
        request.finally(() => { if (pending.get(path) === request) pending.delete(path); }).catch(() => {});
      }
      const row = await request;
      return row ? lease(row) : { url: path, release() {} };
    },
    clear() { for (const row of entries.values()) row.at = -Infinity; sweep(); },
    get sizeBytes() { return bytes; },
  };
}

// Correct small clock drift through playback rate, reserving seeks for scrubs,
// loop boundaries and genuine discontinuities. Seeking on every timeupdate stutters.
export function soundtrackClock(videoTime, audioTime, duration, rate = 1, force = false) {
  const position = Math.max(0, Number(videoTime) || 0) % Math.max(.001, duration);
  const drift = position - Math.max(0, Number(audioTime) || 0);
  const seek = force || Math.abs(drift) > .8;
  const correction = !seek && Math.abs(drift) > .08 ? Math.max(-.035, Math.min(.035, drift * .08)) : 0;
  return { position, seek, playbackRate: Math.max(.1, rate * (1 + correction)) };
}
