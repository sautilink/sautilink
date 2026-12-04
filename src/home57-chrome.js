export function homeVideoAspect(width, height) {
  const ratio = Number(width) / Number(height);
  return Number.isFinite(ratio) && ratio > 0 ? Math.max(2 / 3, ratio) : 2 / 3;
}

export async function trendingFeedEvents(client, limit, offset) {
  const { data, error } = await client.rpc('social_trending_chart_v2', { p_limit: limit, p_offset: offset });
  return { error, data: Array.isArray(data) ? data.map(row => ({ ...row,
    post_id: row.id, actor_id: row.author_id, event_type: 'post',
    event_at: row.created_at, event_key: `trending:${row.id}` })) : [] };
}

/** One direction decision per intentional movement; no feed mutation, observer
 * scan or media teardown on scroll. The top logo bar stays outside this state. */
export function installHome57Chrome({ win = window, doc = document } = {}) {
  const tabs = doc.getElementById('home-feed-tabs'), nav = doc.querySelector('.mobile-nav');
  const feed = doc.getElementById('stream-feed'), surface = doc.getElementById('stream-surface');
  const member = doc.getElementById('member-view');
  if (!tabs || !nav || !feed || !surface || !member) return null;
  const arrow = doc.createElement('button'); arrow.type = 'button'; arrow.className = 'home57-return-top';
  arrow.setAttribute('aria-label', 'Back to top'); arrow.hidden = true;
  arrow.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';
  doc.body.append(arrow);
  arrow.addEventListener('click', () => { show(); win.scrollTo({ top: 0, behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); });
  let hidden = false, previous = win.scrollY, distance = 0, frame = 0, idle = 0, gestureUntil = 0;
  let settlingUntil = 0;
  let previousTouchY = null;
  let tenth = null;
  const active = () => win.matchMedia('(max-width: 900px)').matches
    && !member.hidden && !surface.hidden && /^\/(?:home|app)\/?$/.test(win.location.pathname)
    && !doc.documentElement.classList.contains('sauti-short-videos-open') && !doc.querySelector('dialog[open]');
  function setHidden(next) {
    if (hidden === next) return;
    hidden = next; doc.documentElement.classList.toggle('home57-chrome-hidden', next);
    settlingUntil = Date.now() + 260;
    // Hidden chrome cannot receive keyboard or screen-reader focus mid-transition.
    tabs.inert = next; nav.inert = next;
  }
  function show() { distance = 0; setHidden(false); }
  function sync() {
    frame = 0;
    const current = win.scrollY, delta = current - previous; previous = current;
    if (!active()) { show(); arrow.hidden = true; return; }
    if (current <= 8) show();
    else if (Date.now() >= settlingUntil && Date.now() <= gestureUntil && Math.abs(delta) > .1) {
      if (Math.sign(delta) !== Math.sign(distance)) distance = 0;
      distance = Math.max(-12, Math.min(12, distance + delta));
      if (distance >= 12) setHidden(true); else if (distance <= -12) setHidden(false);
      arrow.hidden = !(tenth?.isConnected && tenth.getBoundingClientRect().bottom <= 0);
      win.clearTimeout(idle); idle = win.setTimeout(() => { arrow.hidden = true; }, 900);
    }
  }
  const scroll = () => { if (!frame) frame = win.requestAnimationFrame(sync); };
  const intent = event => {
    if (event.type === 'keydown' && (!['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(event.key)
      || event.target.closest?.('input,textarea,select,[contenteditable="true"]'))) return;
    // An explicit upward input wins immediately, even during the collapse animation.
    if ((event.type === 'wheel' && event.deltaY < 0)
      || (event.type === 'keydown' && ['ArrowUp','PageUp','Home'].includes(event.key))) show();
    const touchY = event.touches?.[0]?.clientY;
    if (Number.isFinite(touchY)) {
      if (event.type === 'touchmove' && previousTouchY !== null && touchY > previousTouchY) show();
      previousTouchY = touchY;
    }
    gestureUntil = Date.now() + 1800;
  };
  const refreshAnchor = () => { tenth = feed.querySelectorAll(':scope > .sauti-card')[9] || null; };
  const observer = new MutationObserver(refreshAnchor); observer.observe(feed, { childList: true }); refreshAnchor();
  const route = () => { previous = win.scrollY; gestureUntil = 0; show(); arrow.hidden = true; };
  tabs.addEventListener('click', show);
  win.addEventListener('scroll', scroll, { passive: true });
  for (const type of ['wheel','touchstart','touchmove','keydown']) win.addEventListener(type, intent, { passive: true });
  for (const type of ['popstate','sautilink:routechange']) win.addEventListener(type, route);
  const visibility = new MutationObserver(route);
  visibility.observe(member, { attributes: true, attributeFilter: ['hidden'] });
  visibility.observe(surface, { attributes: true, attributeFilter: ['hidden'] });
  return { show, destroy() {
    observer.disconnect(); visibility.disconnect(); arrow.remove(); win.clearTimeout(idle);
    if (frame) win.cancelAnimationFrame(frame);
    tabs.removeEventListener('click', show); win.removeEventListener('scroll', scroll);
    for (const type of ['wheel','touchstart','touchmove','keydown']) win.removeEventListener(type, intent);
    for (const type of ['popstate','sautilink:routechange']) win.removeEventListener(type, route);
    show();
  } };
}
