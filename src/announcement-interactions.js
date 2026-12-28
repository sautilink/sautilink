// Structured links and actions only. Announcement copy is never interpreted as HTML.
export function safeAnnouncementDestination(value) {
  if (typeof value !== 'string' || value.length > 500 || /[\s\\\u0000-\u001f]/u.test(value)) return null;
  if (/^\/(home|notifications|settings|messages|rooms|profile|videos|stories)\/?$/.test(value) ||
      /^\/u\/[a-z0-9][a-z0-9._]{2,29}$/.test(value) ||
      /^\/rooms\/[a-z0-9][a-z0-9-]{2,49}$/.test(value) ||
      /^\/(post|stories|messages)\/[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) return value;
  if (!/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:[/?#]|$)/i.test(value)) return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : null; } catch { return null; }
}

export function announcementSegments(body, links = []) {
  const ranges = links.flatMap(link => {
    const destination = safeAnnouncementDestination(link.destination);
    const start = typeof link.text === 'string' && link.text ? body.indexOf(link.text) : -1;
    return start >= 0 && destination ? [{ start, end: start + link.text.length, text: link.text, destination }] : [];
  }).sort((a,b) => a.start - b.start);
  const parts = []; let cursor = 0;
  for (const range of ranges) {
    if (range.start < cursor) continue;
    if (range.start > cursor) parts.push({text:body.slice(cursor,range.start)});
    parts.push({text:range.text,destination:range.destination}); cursor=range.end;
  }
  if (cursor < body.length) parts.push({text:body.slice(cursor)});
  return parts;
}

