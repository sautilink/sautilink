import {memberIcon} from './member61-icons.js';
import { installShortPostAudio } from './post-music.js';
import { getVideoAutoplayPreference, VIDEO_AUTOPLAY_EVENT } from './video-autoplay-preference.js';
import { refreshClonedVerificationSvgs } from './verification-inline-svg.js';
import { updateShortsMediaReadiness } from './web-media-readiness.js';
import { transferVideoPosition, installShortOptions } from './shorts-controls.js';
import { installShortLikeFeedback } from './like-feedback.js';

const SHORT_VIDEOS_STYLESHEET = '/app/assets/short-videos-feed.css?v=20261004-repost-icon1';
const HOME_VIDEO_TILE_SELECTOR = '#member-view .sauti-media-tile[data-media-kind="video"][data-open-media-id]';
const SOURCE_CARD_SELECTOR = '.sauti-card, .profile-activity-card';
let sourceScopeId = 'stream-feed';
const SHORT_VIDEOS_ROOT_ID = 'sauti-short-videos';
const SHORT_VIDEO_PREFETCH_DISTANCE = 1;
const SHORT_VIDEO_ROUTE = /^\/(?:app\/)?videos(?:\/[^/?#]+)?\/?$/;
const SVG_NS = 'http://www.w3.org/2000/svg';
const SHORT_SOURCE_STRUCTURE = '.sauti-card, .profile-activity-card, .sauti-media-gallery, .sauti-media-tile[data-media-kind="video"][data-open-media-id]';
const SHORT_SOURCE_ACTION = '[data-sauti-action], [data-profile-activity-action], [data-home-follow]';
const SHORT_SOURCE_COUNT = '[data-count-for], .profile-activity-metric-count, [data-home-follow], [data-sauti-action], [data-profile-activity-action]';

function changesShortVideoStructure(change) {
  return change.type === 'childList' && [...change.addedNodes, ...change.removedNodes].some((node) =>
    node.nodeType === Node.ELEMENT_NODE && (node.matches?.(SHORT_SOURCE_STRUCTURE) || node.querySelector?.(SHORT_SOURCE_STRUCTURE)));
}

function shortVideoMutationPostId(change) {
  const target = change.target.nodeType === Node.ELEMENT_NODE ? change.target : change.target.parentElement;
  if (!target || target.closest?.('svg, .sauti-video-player')) return '';
  if (change.type === 'attributes') {
    if (['data-media-object-url', 'data-media-poster-object-url'].includes(change.attributeName)) {
      if (!target.matches?.('.sauti-media-tile[data-media-kind="video"][data-open-media-id]')) return '';
    } else if (!target.matches?.(SHORT_SOURCE_ACTION)) return '';
  } else if (change.type === 'childList' || change.type === 'characterData') {
    const count = target.closest?.('[data-count-for], .profile-activity-metric-count');
    const follow = target.matches?.('[data-home-follow]');
    const changedControl = change.type === 'childList' && [...change.addedNodes, ...change.removedNodes].some((node) =>
      node.nodeType === Node.ELEMENT_NODE && (node.matches?.(SHORT_SOURCE_COUNT) || node.querySelector?.(SHORT_SOURCE_COUNT)));
    if (!count && !follow && !changedControl) return '';
  } else return '';
  return target.closest?.(SOURCE_CARD_SELECTOR)?.dataset.postId || '';
}

function shortIcon(name){return memberIcon(name==='close'?'arrow-left-0-2':name).outerHTML;}

function ensureShortVideosStylesheet() {
  if (document.querySelector(`link[href="${SHORT_VIDEOS_STYLESHEET}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = SHORT_VIDEOS_STYLESHEET;
  link.dataset.sautilinkShortVideos = 'true';
  document.head.append(link);
}

function shortVideoPath(postId = '') {
  return postId ? `/videos/${encodeURIComponent(postId)}` : '/videos';
}

function shortVideoPlaybackAllowed(root) {
  return root?.hidden === false
    && SHORT_VIDEO_ROUTE.test(window.location.pathname)
    && document.visibilityState !== 'hidden'
    && !document.querySelector('dialog[open]');
}

async function playActiveShortVideo(video, slide) {
  const root = slide.closest(`#${SHORT_VIDEOS_ROOT_ID}`);
  const allowed = () => slide.classList.contains('active') && shortVideoPlaybackAllowed(root)
    && video.dataset.sautiUserPaused !== 'true' && getVideoAutoplayPreference();
  if (!allowed()) return;
  await window.SautiLinkStreamPlayback?.prepare?.(video);
  if (!allowed()) return;
  await video.play().catch(() => {});
  if (!allowed()) video.pause();
}

function currentShortVideoReturnPath() {
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  return SHORT_VIDEO_ROUTE.test(window.location.pathname) ? '/home' : current;
}

function profileHrefFor(card) {
  const username = String(card?.dataset.authorUsername || '').trim();
  const existing = card?.querySelector('.sauti-card-head a[href*="/u/"], .sauti-caption-author[href*="/u/"]');
  if (existing?.href) return existing.href;
  return username ? `/u/${encodeURIComponent(username)}` : '/home';
}

function sourceCardForPost(postId) {
  return [...document.getElementById(sourceScopeId)?.querySelectorAll(SOURCE_CARD_SELECTOR) || []]
    .find((card) => card.dataset.postId === postId) || null;
}

function mediaUrlForTile(tile) {
  return String(tile?.dataset.mediaObjectUrl || '').trim();
}

function shortVideoUrlForTile(tile) {
  if (!mediaUrlForTile(tile)) return '';
  const mediaId = String(tile?.dataset.openMediaId || '').trim();
  const quality = window.SautiLinkVideoQuality?.qualityFor?.({ context: 'short', mediaId }) || 'original';
  return window.SautiLinkVideoQuality?.sourceUrl?.(mediaId, quality) || mediaUrlForTile(tile);
}

function sourceTileForSlide(slide) {
  const card = sourceCardForPost(slide?.dataset.postId);
  const mediaId = String(slide?.dataset.mediaId || '');
  if (!card || !mediaId) return null;
  return [...card.querySelectorAll('.sauti-media-tile[data-media-kind="video"][data-open-media-id]')]
    .find((tile) => tile.dataset.openMediaId === mediaId) || null;
}

function actionSourceFor(card, action) {
  if (!card) return null;
  return card.querySelector(`[data-sauti-action="${action}"]`)
    || card.querySelector(`[data-profile-activity-action="${action === 'comments' ? 'reply' : action}"]`);
}

function actionStateSourceFor(card, action) {
  if (!card) return null;
  return actionSourceFor(card, action);
}

function sourceActionCount(card, action) {
  const source = actionStateSourceFor(card, action);
  const count = source?.querySelector('[data-count-for]') || source?.querySelector('.profile-activity-metric-count');
  return count?.textContent?.trim() || '';
}

function createActionButton(action, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sauti-short-action';
  button.dataset.shortAction = action;
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
  button.innerHTML = `<span class="sauti-short-action-icon">${shortIcon(action)}</span><small data-short-action-count></small>`;
  return button;
}

function cloneSourceAvatar(card, target) {
  const source = card?.querySelector('.sauti-card-avatar, .profile-activity-card-avatar');
  if (!source || !target) return;

  const fallback = document.createElement('span');
  fallback.className = 'profile-avatar-fallback';
  fallback.textContent = String(card.dataset.authorName || card.dataset.authorUsername || 'S')
    .trim()
    .charAt(0)
    .toUpperCase() || 'S';
  target.replaceChildren(fallback);
  target.classList.remove('has-profile-photo');

  const sourceImage = source.querySelector('img');
  const sourceUrl = String(sourceImage?.currentSrc || sourceImage?.src || '').trim();
  if (!sourceUrl) return;

  const image = document.createElement('img');
  image.className = 'profile-avatar-photo';
  image.alt = '';
  image.decoding = 'async';
  image.loading = 'eager';

  const revealPhoto = () => {
    fallback.hidden = true;
    target.classList.add('has-profile-photo');
  };
  image.addEventListener('load', revealPhoto, { once: true });
  image.addEventListener('error', () => {
    image.remove();
    fallback.hidden = false;
    target.classList.remove('has-profile-photo');
  }, { once: true });
  image.src = sourceUrl;
  target.append(image);
  if (image.complete && image.naturalWidth > 0) revealPhoto();
}

function cloneVerificationBadge(card) {
  const source = card?.querySelector('.sauti-card-head .verification-badge, .sauti-caption-author .verification-badge, .profile-activity-author .verification-badge');
  if (!source) return null;
  const badge = source.cloneNode(true);
  badge.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  refreshClonedVerificationSvgs(badge);
  return badge;
}

function captionForCard(card) {
  const text = card?.querySelector('.sauti-caption-text, .profile-activity-body');
  return String(text?.dataset.fullCaption || text?.textContent || '').trim();
}

function compactCaption(value, limit = 150) {
  const text = String(value || '').trim();
  if (text.length <= limit) return { text, truncated: false };
  const candidate = text.slice(0, limit);
  const breakAt = candidate.lastIndexOf(' ');
  const cutoff = breakAt >= Math.floor(limit * 0.65) ? breakAt : limit;
  return { text: `${text.slice(0, cutoff).trimEnd()}…`, truncated: true };
}

function createShortVideoSlide(tile) {
  const card = tile.closest(SOURCE_CARD_SELECTOR);
  if (!card) return null;
  const postId = String(card.dataset.postId || '');
  const mediaId = String(tile.dataset.openMediaId || 'video');
  const key = `${postId}:${mediaId}`;
  const username = String(card.dataset.authorUsername || 'member');
  const displayName = String(card.dataset.authorName || username || 'SautiLink member');
  const profileHref = profileHrefFor(card);
  const captionValue = captionForCard(card);
  const caption = compactCaption(captionValue);
  const sourceVideo = tile.querySelector('video');

  const slide = document.createElement('article');
  slide.className = 'sauti-short-video-slide';
  slide.dataset.shortVideoKey = key;
  slide.dataset.postId = postId;
  slide.dataset.mediaId = mediaId;
  slide.dataset.authorId = String(card.dataset.authorId || '');
  slide.setAttribute('aria-label', `Short video by @${username}`);

  const stage = document.createElement('div');
  stage.className = 'sauti-short-video-stage';

  const frame = document.createElement('div');
  frame.className = 'sauti-media-tile sauti-short-video-frame';
  frame.dataset.mediaKind = 'video';
  frame.dataset.openMediaId = mediaId;

  const video = document.createElement('video');
  const mediaUrl = shortVideoUrlForTile(tile);
  video.dataset.sautiMediaId = mediaId;
  video.dataset.sautiQualityContext = 'short';
  video.playsInline = true;
  video.preload = 'none';
  video.loop = true;
  video.muted = false;
  video.defaultMuted = false;
  video.volume = sourceVideo?.volume > 0 ? sourceVideo.volume : 1;
  if (sourceVideo?.poster || tile.dataset.mediaPosterObjectUrl) {
    video.poster = sourceVideo?.poster || tile.dataset.mediaPosterObjectUrl;
  }
  video.setAttribute('aria-label', tile.dataset.mediaAlt ? `Video: ${tile.dataset.mediaAlt}` : `Video by @${username}`);
  frame.setAttribute('aria-busy', String(!mediaUrl));
  frame.append(video);
  stage.append(frame);

  const profile = document.createElement('div');
  profile.className = 'sauti-short-profile';

  const avatar = document.createElement('a');
  avatar.className = 'sauti-short-avatar';
  avatar.href = profileHref;
  avatar.setAttribute('aria-label', `View @${username} profile`);
  cloneSourceAvatar(card, avatar);

  const identity = document.createElement('div');
  identity.className = 'sauti-short-identity';
  const nameRow = document.createElement('div');
  nameRow.className = 'sauti-short-name-row';
  const nameLink = document.createElement('a');
  nameLink.href = profileHref;
  nameLink.className = 'sauti-short-name';
  nameLink.textContent = displayName;
  nameRow.append(nameLink);
  const badge = cloneVerificationBadge(card);
  if (badge) nameRow.append(badge);

  const usernameLink = document.createElement('a');
  usernameLink.href = profileHref;
  usernameLink.className = 'sauti-short-username';
  usernameLink.textContent = `@${username}`;
  const metadata = document.createElement('div');
  metadata.className = 'sauti-short-metadata';
  metadata.append(usernameLink);
  identity.append(nameRow, metadata);
  const coauthors=card.querySelector('.sauti-collaboration-identity');
  if(coauthors){identity.replaceChildren(coauthors.cloneNode(true));slide.setAttribute('aria-label',`Short video by ${coauthors.textContent}`);}


  const sourceFollow = card.querySelector('[data-home-follow]');
  let follow = null;
  if (!coauthors && sourceFollow && sourceFollow.dataset.following !== 'true') {
    follow = document.createElement('button');
    follow.type = 'button';
    follow.className = 'sauti-short-follow';
    follow.dataset.shortFollow = '';
    profile.append(avatar, identity, follow);
  } else {
    profile.append(avatar, identity);
  }

  const captionNode = document.createElement('p');
  captionNode.className = 'sauti-short-caption';
  const captionText = document.createElement('span');
  captionText.textContent = caption.text;
  captionText.dataset.fullCaption = captionValue;
  captionText.dataset.previewCaption = caption.text;
  captionNode.append(captionText);
  if (caption.truncated) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'sauti-short-caption-more';
    more.dataset.shortCaptionMore = '';
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-label', 'Expand caption');
    captionNode.append(document.createTextNode(' '), more);
  }

  const meta = document.createElement('div');
  meta.className = 'sauti-short-meta';
  meta.append(profile);
  if (captionValue) meta.append(captionNode);

  const rail = document.createElement('div');
  rail.className = 'sauti-short-actions';
  rail.setAttribute('aria-label', 'Post actions');
  rail.append(
    createActionButton('heart', 'Like video'),
    createActionButton('comment', 'View comments'),
    createActionButton('repost', 'Repost video'),
    createActionButton('share', 'Share video'),
    createActionButton('save', 'Save video'),
  );
  rail.querySelector('[data-short-action="heart"]').dataset.shortAction = 'like';
  rail.querySelector('[data-short-action="comment"]').dataset.shortAction = 'comments';

  installShortPostAudio(slide, card, identity, usernameLink);
  slide.append(stage, meta, rail);
  return slide;
}

function syncSlideFromSource(slide) {
  const card = sourceCardForPost(slide?.dataset.postId);
  if (!card) return;

  const sourceTile = sourceTileForSlide(slide);
  const mediaUrl = shortVideoUrlForTile(sourceTile);
  const frame = slide.querySelector('.sauti-short-video-frame');
  const video = frame?.querySelector('video');
  const posterUrl = sourceTile?.dataset.mediaPosterObjectUrl || '';
  if (video && posterUrl && video.poster !== posterUrl) video.poster = posterUrl;
  if (frame) frame.setAttribute('aria-busy', String(!mediaUrl));
  const loadVideo = !slide.closest(`#${SHORT_VIDEOS_ROOT_ID}`)?.hidden
    && (slide.classList.contains('active') || slide.classList.contains('prefetch'));
  if (video && loadVideo && mediaUrl && video.dataset.sautiQualityManaged !== 'true' && video.src !== mediaUrl) {
    video.preload = 'none';
    video.src = mediaUrl;
    window.SautiLinkStreamPlayback?.enhance?.(video);
    window.SautiLinkVideoQuality?.enhance?.(video, { context: 'short' });
    if (slide.classList.contains('active') && video.dataset.sautiUserPaused !== 'true'
      && shortVideoPlaybackAllowed(slide.closest(`#${SHORT_VIDEOS_ROOT_ID}`))
      && getVideoAutoplayPreference()) {
      void playActiveShortVideo(video, slide);
    }
  }

  const follow = slide.querySelector('[data-short-follow]');
  const sourceFollow = card.querySelector('[data-home-follow]');
  if (follow) follow.hidden = !sourceFollow;
  if (follow && sourceFollow) {
    const following = sourceFollow.dataset.following === 'true';
    follow.textContent = following ? 'Following' : 'Follow';
    follow.classList.toggle('following', following);
    follow.dataset.following = String(following);
    follow.disabled = sourceFollow.disabled || following;
    follow.setAttribute('aria-pressed', String(following));
    follow.setAttribute('aria-busy', sourceFollow.getAttribute('aria-busy') || 'false');
  }

  for (const action of ['like', 'comments', 'repost', 'save', 'share']) {
    const button = slide.querySelector(`[data-short-action="${action}"]`);
    if (!button) continue;
    const source = actionStateSourceFor(card, action);
    const active = source?.dataset.active === 'true';
    const pending = source?.dataset.pending === 'true' || source?.getAttribute('aria-busy') === 'true';
    button.dataset.active = String(active);
    button.dataset.pending = String(pending);
    button.disabled = action === 'share' ? false : !source || Boolean(source.disabled);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', ['like', 'repost', 'save'].includes(action) ? String(active) : 'false');
    button.setAttribute('aria-busy', String(pending));
    const label = source?.getAttribute('aria-label');
    if (label) {
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    }
    const count = button.querySelector('[data-short-action-count]');
    if (count) {
      count.textContent = sourceActionCount(card, action);
      count.hidden = !count.textContent;
    }
  }
}

function installShortVideosFeed() {
  if (document.getElementById(SHORT_VIDEOS_ROOT_ID)) return;
  ensureShortVideosStylesheet();

  const root = document.createElement('section');
  root.id = SHORT_VIDEOS_ROOT_ID;
  root.className = 'sauti-short-videos';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Short Videos');
  root.innerHTML = `
    <header class="sauti-short-videos-header">
      <button class="sauti-short-close" type="button" aria-label="Close Short Videos">${shortIcon('close')}</button>
      <span></span>
      <button class="sauti-short-more" type="button" aria-label="Video options">${shortIcon('more')}</button>
    </header>
    <div class="sauti-short-videos-track" tabindex="0" aria-label="Short Videos feed"></div>`;
  document.body.append(root);

  const track = root.querySelector('.sauti-short-videos-track');
  const close = root.querySelector('.sauti-short-close');
  const slides = new Map();
  const slideSources = new Map();
  let restoreFocus = null;
  let observer = null;
  let sourceObserver = null;
  let streamStateObserver = null;
  let loadTimer = 0;
  let sourceTimer = 0;
  let sourceStructureChanged = false;
  const sourcePostIds = new Set();
  let loadingMore = false;
  let endSlide = null;
  let pausedHomeVideos = [];
  let pendingOpenRequest = null;
  let returnPath = '/home';
  let returnHomeFeed = 'for-you';

  function videoSlides() {
    return [...track.querySelectorAll('.sauti-short-video-slide')];
  }

  function endIsKnown() {
    if (sourceScopeId !== 'stream-feed') return true;
    const streamMore = document.getElementById('stream-more');
    return Boolean(streamMore && streamMore.hidden);
  }

  function removeEndSlide() {
    endSlide?.remove();
    endSlide = null;
  }

  function ensureEndSlide() {
    if (!endIsKnown() || endSlide || !slides.size) return;
    endSlide = document.createElement('article');
    endSlide.className = 'sauti-short-video-end';
    endSlide.setAttribute('aria-label', 'End of Short Videos');
    endSlide.innerHTML = '<div><strong>You’re all caught up.</strong><p>You’ve seen the latest short videos for now.</p></div>';
    track.append(endSlide);
  }

  function observeSlide(slide) {
    observer?.observe(slide);
  }

  function currentSourceTiles() {
    const scope = document.getElementById(sourceScopeId);
    return new Map([...scope?.querySelectorAll('.sauti-media-tile[data-media-kind="video"][data-open-media-id]') || []].map((tile) => {
      const card = tile.closest(SOURCE_CARD_SELECTOR);
      return [`${card?.dataset.postId || ''}:${tile.dataset.openMediaId || tile.dataset.mediaObjectUrl || 'video'}`, tile];
    }));
  }

  function pruneUnavailableSlides(availableTiles = currentSourceTiles()) {
    slides.forEach((slide, key) => {
      if (availableTiles.get(key) === slideSources.get(key)) return;
      observer?.unobserve(slide);
      slide.querySelectorAll('video').forEach((video) => video.pause());
      slide.remove();
      slides.delete(key); slideSources.delete(key);
    });
    if (!slides.size) removeEndSlide();
  }

  function addAvailableSlides({ opening = false } = {}) {
    if (root.hidden && !opening) return;
    removeEndSlide();
    const availableTiles = currentSourceTiles();
    pruneUnavailableSlides(availableTiles);
    availableTiles.forEach((tile, key) => {
      if (slides.has(key)) {
        syncSlideFromSource(slides.get(key));
        return;
      }
      const slide = createShortVideoSlide(tile);
      if (!slide) return;
      slides.set(key, slide);
      slideSources.set(key, tile);
      track.append(slide);
      observeSlide(slide);
      syncSlideFromSource(slide);
    });
    ensureEndSlide();
  }

  function cancelPendingOpen() {
    pendingOpenRequest = null;
    window.clearTimeout(loadTimer); loadTimer = 0; loadingMore = false;
  }

  function pendingOpenIsCurrent() {
    if (!pendingOpenRequest) return false;
    return pendingOpenRequest.path === window.location.pathname
      && pendingOpenRequest.trigger?.getAttribute?.('aria-selected') !== 'false'
      && !document.getElementById('member-view')?.hidden;
  }

  function clearSourceSync() {
    window.clearTimeout(sourceTimer); sourceTimer = 0;
    sourceStructureChanged = false; sourcePostIds.clear();
  }

  function refreshSourceSlides() {
    sourceTimer = 0;
    if (pendingOpenRequest && !pendingOpenIsCurrent()) cancelPendingOpen();
    if (root.hidden && !pendingOpenRequest) { sourceStructureChanged = false; sourcePostIds.clear(); return; }
    if (!root.hidden) {
      if (sourceStructureChanged) addAvailableSlides();
      else for (const slide of slides.values()) if (sourcePostIds.has(slide.dataset.postId)) syncSlideFromSource(slide);
    }
    sourceStructureChanged = false; sourcePostIds.clear();
    if (pendingOpenRequest) { loadingMore = false; continuePendingOpen(); }
    if (!root.hidden) { loadingMore = false; requestMoreIfNeeded(); }
  }

  function sourceChanged(changes) {
    const structural = changes.some(changesShortVideoStructure);
    if (structural && slides.size) pruneUnavailableSlides();
    if (pendingOpenRequest && !pendingOpenIsCurrent()) cancelPendingOpen();
    if (root.hidden && !pendingOpenRequest) return;
    const posts = changes.map(shortVideoMutationPostId).filter(Boolean);
    if (!structural && !posts.length) return;
    sourceStructureChanged ||= structural;
    posts.forEach((id) => sourcePostIds.add(id));
    if (!sourceTimer) sourceTimer = window.setTimeout(refreshSourceSlides, 180);
  }

  function pauseShortVideos(except = null) {
    track.querySelectorAll('.sauti-short-video-frame video').forEach((video) => {
      if (video !== except) video.pause();
    });
  }

  function pausePlaybackOutsideShortVideos(except = null) {
    document.querySelectorAll('video, audio').forEach((media) => {
      if (media === except || root.contains(media)) return;
      if (media.closest('#stream-feed')) {
        media.dataset.sautiShortVideosPaused = 'true';
        media.dataset.sautiUserPaused = 'true';
      }
      media.pause();
    });
  }

  function syncActiveShortVideoRoute(slide) {
    const postId = String(slide?.dataset.postId || '');
    if (!postId) return;
    const nextPath = shortVideoPath(postId);
    if (window.location.pathname === nextPath && !window.location.search && !window.location.hash) return;

    if (SHORT_VIDEO_ROUTE.test(window.location.pathname)) {
      const state = {
        ...(window.history.state || {}),
        sautilinkShortVideos: {
          ...(window.history.state?.sautilinkShortVideos || {}),
          returnPath,
          returnHomeFeed,
          pushed: Boolean(window.history.state?.sautilinkShortVideos?.pushed),
        },
      };
      window.history.replaceState(state, '', nextPath);
    } else {
      const state = {
        ...(window.history.state || {}),
        sautilinkShortVideos: {
          returnPath,
          returnHomeFeed,
          pushed: true,
        },
      };
      window.history.pushState(state, '', nextPath);
    }
  }

  function activeSlideIndex() {
    const list = videoSlides();
    if (!list.length) return -1;
    const viewportMiddle = track.scrollTop + (track.clientHeight / 2);
    let closest = 0;
    let distance = Infinity;
    list.forEach((slide, index) => {
      const middle = slide.offsetTop + (slide.offsetHeight / 2);
      const nextDistance = Math.abs(middle - viewportMiddle);
      if (nextDistance < distance) {
        distance = nextDistance;
        closest = index;
      }
    });
    return closest;
  }

  function requestMediaAround(index = activeSlideIndex()) {
    const list = videoSlides();
    if (index < 0 || !list.length) return;
    const last = Math.min(list.length - 1, index + SHORT_VIDEO_PREFETCH_DISTANCE);
    for (let position = index; position <= last; position += 1) {
      const slide = list[position];
      const sourceTile = sourceTileForSlide(slide);
      if (!sourceTile || mediaUrlForTile(sourceTile)) continue;
      sourceTile.dispatchEvent(new CustomEvent('sautilink:request-media-load'));
    }
  }

  function requestMoreIfNeeded(index = activeSlideIndex()) {
    if (sourceScopeId !== 'stream-feed') return;
    const list = videoSlides();
    if (index < 0 || index < list.length - 1 - SHORT_VIDEO_PREFETCH_DISTANCE || endIsKnown() || loadingMore) return;
    const streamMore = document.getElementById('stream-more');
    const loadMore = document.getElementById('stream-load-more');
    if (!streamMore || streamMore.hidden || !loadMore || loadMore.disabled) return;
    loadingMore = true;
    loadMore.click();
    window.clearTimeout(loadTimer);
    loadTimer = window.setTimeout(() => {
      loadingMore = false;
      if (root.hidden) return;
      addAvailableSlides();
      if (!endIsKnown() && activeSlideIndex() >= videoSlides().length - 1 - SHORT_VIDEO_PREFETCH_DISTANCE) {
        requestMoreIfNeeded();
      }
    }, 900);
  }

  function activateSlide(slide) {
    if (!slide || root.hidden) return;
    const list = videoSlides();
    const index = list.indexOf(slide);
    updateShortsMediaReadiness(list, index);
    list.forEach((item, position) => {
      item.classList.toggle('active', item === slide);
      item.classList.toggle('prefetch', position === index + 1);
    });
    requestMediaAround(index);
    syncSlideFromSource(slide);
    if (list[index + 1]) syncSlideFromSource(list[index + 1]);
    const video = slide.querySelector('.sauti-short-video-frame video');
    pausePlaybackOutsideShortVideos(video);
    pauseShortVideos(video);
    syncActiveShortVideoRoute(slide);
    if (video?.src && video.dataset.sautiUserPaused !== 'true' && shortVideoPlaybackAllowed(root) && getVideoAutoplayPreference()) {
      void playActiveShortVideo(video, slide);
    }
    requestMoreIfNeeded(index);
  }

  function pauseHomePlayback() {
    pausedHomeVideos = [...document.querySelectorAll('#stream-feed video')]
      .filter((video) => !video.paused)
      .map((video) => ({ video, time: video.currentTime }));
    document.querySelectorAll('#stream-feed video').forEach((video) => {
      video.dataset.sautiShortVideosPaused = 'true';
      video.dataset.sautiUserPaused = 'true';
      video.pause();
    });
    pausePlaybackOutsideShortVideos();
  }

  function restoreHomePlayback() {
    document.querySelectorAll('#stream-feed video[data-sauti-short-videos-paused]').forEach((video) => {
      delete video.dataset.sautiShortVideosPaused;
      delete video.dataset.sautiUserPaused;
    });
    pausedHomeVideos = [];
  }

  function openShortVideos(tile, { restoreTarget = tile, returnFeed = '' } = {}) {
    cancelPendingOpen();
    sourceScopeId = tile.closest('#stream-feed')?'stream-feed':tile.closest('[id$="-surface"]')?.id||'stream-feed';
    addAvailableSlides({ opening: true });
    const card = tile.closest(SOURCE_CARD_SELECTOR);
    const key = `${card?.dataset.postId || ''}:${tile.dataset.openMediaId || tile.dataset.mediaObjectUrl || 'video'}`;
    const slide = slides.get(key);
    if (!slide) return;

    if (root.hidden) {
      returnPath = currentShortVideoReturnPath();
      const selectedFeed = document.querySelector('[data-home-feed-tab][aria-selected="true"]')?.dataset.homeFeedTab;
      returnHomeFeed = returnFeed || (selectedFeed === 'short-videos' ? 'for-you' : selectedFeed) || 'for-you';
    }
    restoreFocus = restoreTarget;
    transferVideoPosition(tile.querySelector('video'), slide.querySelector('video'));
    root.hidden = false;
    document.documentElement.classList.add('sauti-short-videos-open');
    root.setAttribute('aria-hidden', 'false');
    pauseHomePlayback();
    requestAnimationFrame(() => {
      track.scrollTop = slide.offsetTop;
      activateSlide(slide);
      track.focus({ preventScroll: true });
    });
  }

  function findVideoTile(postId = '') {
    const tiles = [...document.querySelectorAll(HOME_VIDEO_TILE_SELECTOR)];
    if (!postId) return tiles[0] || null;
    return tiles.find((tile) => tile.closest('.sauti-card')?.dataset.postId === postId) || null;
  }

  function continuePendingOpen() {
    if (!pendingOpenRequest) return;
    if (!pendingOpenIsCurrent()) { cancelPendingOpen(); return; }
    const tile = findVideoTile(pendingOpenRequest.postId);
    if (tile) {
      const request = pendingOpenRequest;
      pendingOpenRequest = null;
      openShortVideos(tile, {
        restoreTarget: request.trigger || tile,
        returnFeed: request.returnFeed,
      });
      return;
    }
    if (!pendingOpenRequest.postId || endIsKnown()) {
      const request = pendingOpenRequest;
      pendingOpenRequest = null;
      const firstTile = findVideoTile();
      if (firstTile) {
        openShortVideos(firstTile, {
          restoreTarget: request.trigger || firstTile,
          returnFeed: request.returnFeed,
        });
      }
      return;
    }
    if (loadingMore) return;
    const loadMore = document.getElementById('stream-load-more');
    const streamMore = document.getElementById('stream-more');
    if (!loadMore || loadMore.disabled || !streamMore || streamMore.hidden) return;
    loadingMore = true;
    loadMore.click();
    window.clearTimeout(loadTimer);
    loadTimer = window.setTimeout(() => {
      loadingMore = false;
      continuePendingOpen();
    }, 900);
  }

  function openFirstShortVideo(trigger = null, postId = '', returnFeed = 'for-you') {
    sourceScopeId = 'stream-feed';
    if (trigger?.getAttribute?.('aria-selected') === 'false') {
      cancelPendingOpen();
      return;
    }
    cancelPendingOpen();
    const tile = findVideoTile(postId);
    if (!tile) {
      pendingOpenRequest = { trigger, postId, returnFeed, path: window.location.pathname };
      continuePendingOpen();
      return;
    }
    pendingOpenRequest = null;
    openShortVideos(tile, { restoreTarget: trigger || tile, returnFeed });
  }

  function closeShortVideos({ restore = true } = {}) {
    cancelPendingOpen(); clearSourceSync();
    if (root.hidden) return;
    const current = track.querySelector('.sauti-short-video-slide.active');
    transferVideoPosition(current?.querySelector('video'), sourceTileForSlide(current)?.querySelector('video'));
    pauseShortVideos();
    root.hidden = true;
    root.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('sauti-short-videos-open');
    restoreHomePlayback();
    if (restore && restoreFocus instanceof HTMLElement && restoreFocus.isConnected) {
      restoreFocus.focus({ preventScroll: true });
    }
  }

  function leaveShortVideos() {
    const routeState = window.history.state?.sautilinkShortVideos;
    const destination = routeState?.returnPath || returnPath || '/home';
    const previousFeed = routeState?.returnHomeFeed || returnHomeFeed || 'for-you';
    closeShortVideos({ restore: false });
    document.dispatchEvent(new CustomEvent('sautilink:short-videos-closing', {
      detail: { returnHomeFeed: previousFeed },
    }));
    if (routeState?.pushed) {
      window.history.back();
      return;
    }
    window.history.replaceState({}, '', destination);
    window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
  }

  observer = new IntersectionObserver((entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visible?.intersectionRatio >= 0.62) activateSlide(visible.target);
  }, { root: track, threshold: [0.2, 0.62, 0.85] });

  const streamFeed = document.getElementById('stream-feed');
  if (streamFeed) {
    sourceObserver = new MutationObserver(sourceChanged);
    sourceObserver.observe(streamFeed, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
      attributeFilter: ['data-active', 'data-pending', 'aria-busy', 'aria-label', 'disabled', 'data-following', 'data-media-object-url', 'data-media-poster-object-url'],
    });
    const profileSurface = document.getElementById('profile-surface');
    if (profileSurface) sourceObserver.observe(profileSurface, {
      subtree: true, childList: true, attributes: true, characterData: true,
      attributeFilter: ['data-active', 'data-pending', 'aria-busy', 'aria-label', 'disabled', 'data-following', 'data-media-object-url', 'data-media-poster-object-url'],
    });
  }

  for(const id of ['discover-surface','saved-surface','post-surface','circles-surface']){const surface=document.getElementById(id);if(surface&&sourceObserver)sourceObserver.observe(surface,{subtree:true,childList:true,attributes:true,characterData:true,attributeFilter:['data-active','data-pending','aria-busy','aria-label','disabled','data-following','data-media-object-url','data-media-poster-object-url']});}

  const streamMore = document.getElementById('stream-more');
  if (streamMore) {
    streamStateObserver = new MutationObserver(() => {
      if (pendingOpenRequest) { loadingMore = false; continuePendingOpen(); }
      if (root.hidden) return;
      ensureEndSlide();
      if (!root.hidden) requestMoreIfNeeded();
    });
    streamStateObserver.observe(streamMore, { attributes: true, attributeFilter: ['hidden'] });
  }

  document.addEventListener('click', (event) => {
    const tile = event.target.closest?.(HOME_VIDEO_TILE_SELECTOR);
    if (!tile) return;
    if (event.target.closest('.sauti-video-control, .sauti-video-timeline, .sauti-video-rate, .sauti-video-quality')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openShortVideos(tile);
  }, true);
  document.addEventListener('keydown', event => {
    if (!['Enter', ' '].includes(event.key) || !event.target.matches?.(HOME_VIDEO_TILE_SELECTOR)) return;
    event.preventDefault(); event.stopImmediatePropagation(); openShortVideos(event.target);
  }, true);

  document.addEventListener('sautilink:open-short-videos', (event) => {
    openFirstShortVideo(
      event.detail?.trigger || null,
      event.detail?.postId || '',
      event.detail?.returnHomeFeed || 'for-you',
    );
  });

  close.addEventListener('click', () => leaveShortVideos());
  const navigateFromShorts=path=>{closeShortVideos({restore:false});window.history.replaceState({},'',path);window.dispatchEvent(new PopStateEvent('popstate',{state:window.history.state}));};
  installShortOptions(root, { sourceCardForPost, leave: leaveShortVideos, navigate: navigateFromShorts });
  installShortLikeFeedback(track, sourceCardForPost);

  document.addEventListener('play', (event) => {
    if (root.contains(event.target)) {
      if (!shortVideoPlaybackAllowed(root)) event.target.pause();
      return;
    }
    if (root.hidden) return;
    if (event.target instanceof HTMLMediaElement) event.target.pause();
  }, true);

  const syncShortVideoForeground = () => {
    if (pendingOpenRequest && !pendingOpenIsCurrent()) cancelPendingOpen();
    if (root.hidden) return;
    if (!SHORT_VIDEO_ROUTE.test(window.location.pathname)) {
      const previousFeed = returnHomeFeed || 'for-you';
      closeShortVideos({ restore: false });
      document.dispatchEvent(new CustomEvent('sautilink:short-videos-closing', {
        detail: { returnHomeFeed: previousFeed },
      }));
      return;
    }
    if (!shortVideoPlaybackAllowed(root)) {
      pauseShortVideos();
      return;
    }
    const video = track.querySelector('.sauti-short-video-slide.active .sauti-short-video-frame video');
    if (video?.src && video.paused && video.dataset.sautiUserPaused !== 'true' && getVideoAutoplayPreference()) {
      void playActiveShortVideo(video, video.closest('.sauti-short-video-slide'));
    }
  };
  document.addEventListener(VIDEO_AUTOPLAY_EVENT, (event) => {
    if (event.detail.enabled) syncShortVideoForeground();
    else {
      track.querySelectorAll('.sauti-short-video-frame video').forEach((video) => { delete video.dataset.sautiManualPlay; });
      pauseShortVideos();
    }
  });
  const shortVideoDialogObserver = new MutationObserver(syncShortVideoForeground);
  document.querySelectorAll('dialog').forEach((dialog) => {
    shortVideoDialogObserver.observe(dialog, { attributes: true, attributeFilter: ['open'] });
  });
  document.addEventListener('visibilitychange', syncShortVideoForeground);
  window.addEventListener('sautilink:routechange', syncShortVideoForeground);
  document.addEventListener('sautilink:comment-sheet-toggle', syncShortVideoForeground);

  track.addEventListener('click', (event) => {
    const profileLink = event.target.closest('.sauti-short-profile a');
    if (profileLink) {
      event.preventDefault();
      const href = profileLink.href;
      navigateFromShorts(href);
      return;
    }

    const more = event.target.closest('.sauti-short-caption')?.querySelector('[data-short-caption-more]');
    if (more) {
      const text = more.parentElement?.querySelector('span');
      if (!text) return;
      const expanded = more.getAttribute('aria-expanded') === 'true';
      text.textContent = expanded ? text.dataset.previewCaption : text.dataset.fullCaption;
      more.setAttribute('aria-expanded', String(!expanded));
      more.setAttribute('aria-label', expanded ? 'Expand caption' : 'Collapse caption');
      more.closest('.sauti-short-video-slide')?.classList.toggle('caption-expanded', !expanded);
      return;
    }

    const follow = event.target.closest('[data-short-follow]');
    if (follow) {
      const slide = follow.closest('.sauti-short-video-slide');
      const source = sourceCardForPost(slide?.dataset.postId)?.querySelector('[data-home-follow]');
      if (source && !source.disabled) {
        source.click();
        queueMicrotask(() => syncSlideFromSource(slide));
      }
      return;
    }

    const action = event.target.closest('[data-short-action]');
    if (!action) return;
    const slide = action.closest('.sauti-short-video-slide');
    const card = sourceCardForPost(slide?.dataset.postId);
    const actionName = action.dataset.shortAction;
    const source = actionSourceFor(card, actionName);

    if (actionName === 'share') {
      document.dispatchEvent(new CustomEvent('sautilink:share-short-video', {
        detail: { postId: slide?.dataset.postId || '', button: action },
      }));
      return;
    }
    if (!source || source.disabled) return;

    if (actionName === 'comments') {
      const request = new CustomEvent('sautilink:open-comments', {
        cancelable: true,
        detail: { postId: slide.dataset.postId, trigger: action },
      });
      if (document.dispatchEvent(request)) {
        closeShortVideos({ restore: false });
        source.click();
      }
      return;
    }

    source.click();
    window.setTimeout(() => syncSlideFromSource(slide), 0);
  });

  track.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      leaveShortVideos();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(event.key)) return;
    event.preventDefault();
    const list = videoSlides();
    if (!list.length) return;
    const current = Math.max(0, activeSlideIndex());
    const direction = event.key === 'ArrowDown' || event.key === 'PageDown' ? 1 : -1;
    const target = list[Math.max(0, Math.min(list.length - 1, current + direction))];
    target?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && event.target !== track) {
      event.preventDefault();
      leaveShortVideos();
    }
  });

  window.addEventListener('popstate', syncShortVideoForeground);
  const memberView = document.getElementById('member-view');
  if (memberView) new MutationObserver(() => {
    if (!memberView.hidden) return;
    closeShortVideos({ restore: false });
    slides.forEach((slide) => {
      observer?.unobserve(slide);
      slide.querySelectorAll('video').forEach((video) => video.pause());
      slide.remove();
    });
    slides.clear(); slideSources.clear(); removeEndSlide();
  }).observe(memberView, { attributes: true, attributeFilter: ['hidden'] });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', installShortVideosFeed, { once: true });
} else {
  queueMicrotask(installShortVideosFeed);
}
