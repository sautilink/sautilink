import {memberIcon} from './member61-icons.js';
import {createCollapsibleText} from './collapsible-text.js';
import { createPostActionIcon } from './social-icons.js';
import { setEngagementCount } from './social-presentation.js';
import { installPostAudio } from './post-music.js';
import { homeVideoAspect } from './home-navigation.js';
import {collaborationIdentityNode} from './post-collaboration-identity.js';
import { createInlineVerificationSvg } from './verification-inline-svg.js';
const PROFILE_ACTIVITY_STYLESHEET = '/app/assets/member-ui.css';
const PROFILE_ACTIVITY_SUPABASE_URL = 'https://rggpyiterdbbugluejcs.supabase.co';
const PROFILE_ACTIVITY_PUBLISHABLE_KEY = 'sb_publishable_omJ-5Mem-K4vgm6WLXRzJQ_jeGs65ca';
const PROFILE_ACTIVITY_SESSION_KEY = 'sautilink.auth.session';
const PROFILE_ACTIVITY_TABS = Object.freeze(['posts', 'reposts', 'replies', 'likes', 'saves', 'hashtags']);
const PROFILE_ACTIVITY_LABELS = Object.freeze({
  posts: 'Posts',
  reposts: 'Reposts',
  replies: 'Comments',
  likes: 'Likes',
  saves: 'Saves',
  hashtags: 'Hashtags',
});
let profileActivityViewerId = '';
let profileActivityRenderedKey = '';
let profileActivityPage = {key:'',rows:[],offset:0,more:false,loading:false};
let profileActivityPageObserver;
let profileActivityState = null;
let profileActivityUsername = '';
let profileActivityTab = 'posts';
let profileActivitySyncRequest = 0;
let profileActivityFeedRequest = 0;
let profileActivitySyncTimer = 0;
let profileActivityStatusTimer = 0;
let profileActivityPinnedIds = new Set();
let profileActivityPinCount = 0;

function ensureProfileActivityStylesheet() {
  if (document.querySelector(`link[href="${PROFILE_ACTIVITY_STYLESHEET}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = PROFILE_ACTIVITY_STYLESHEET;
  document.head.append(link);
}

function profileActivityAccessToken() {
  try {
    const raw = window.localStorage.getItem(PROFILE_ACTIVITY_SESSION_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    if (typeof parsed?.access_token === 'string') return parsed.access_token;
    if (typeof parsed?.currentSession?.access_token === 'string') return parsed.currentSession.access_token;
    if (Array.isArray(parsed)) {
      const match = parsed.find((item) => typeof item?.access_token === 'string');
      return match?.access_token || '';
    }
  } catch {
    // The profile activity surface simply stays unavailable until a valid session is restored.
  }
  return '';
}

async function profileActivityRpc(name, body = {}) {
  const viewer = window.SautiLinkPostMedia?.owner() || '';
  const token = profileActivityAccessToken();
  if (!viewer || !token) throw new Error('AUTH_REQUIRED');
  const response = await fetch(`${PROFILE_ACTIVITY_SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: PROFILE_ACTIVITY_PUBLISHABLE_KEY,
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (viewer !== (window.SautiLinkPostMedia?.owner() || '')) throw new Error('AUTH_CHANGED');
  if (!response.ok) {
    const message = String(payload?.message || payload?.details || payload?.hint || 'PROFILE_ACTIVITY_REQUEST_FAILED');
    throw new Error(message);
  }
  return payload;
}

function profileActivityNodes() {
  return {
    shell: document.getElementById('profile-activity-shell'),
    tools: document.getElementById('profile-activity-tools'),
    status: document.getElementById('profile-activity-status'),
    privacyToggle: document.getElementById('profile-activity-privacy-toggle'),
    privacyPanel: document.getElementById('profile-activity-privacy'),
    privacyForm: document.getElementById('profile-activity-privacy-form'),
    likesVisibility: document.getElementById('profile-activity-likes-visibility'),
    savesVisibility: document.getElementById('profile-activity-saves-visibility'),
    hashtagsVisibility: document.getElementById('profile-activity-hashtags-visibility'),
    tabs: document.getElementById('profile-activity-tabs'),
    pinned: document.getElementById('profile-activity-pinned'),
    pinnedList: document.getElementById('profile-activity-pinned-list'),
    loading: document.getElementById('profile-activity-loading'),
    error: document.getElementById('profile-activity-error'),
    errorCopy: document.getElementById('profile-activity-error-copy'),
    feed: document.getElementById('profile-activity-feed'),
    hashtags: document.getElementById('profile-activity-hashtags'),
    empty: document.getElementById('profile-activity-empty'),
    emptyTitle: document.getElementById('profile-activity-empty-title'),
    emptyCopy: document.getElementById('profile-activity-empty-copy'),
    emptyAction: document.getElementById('profile-activity-empty-action'),
  };
}

function ensureProfileActivityShell() {
  const profileCard = document.getElementById('profile-card');
  if (!profileCard) return null;
  const existing = document.getElementById('profile-activity-shell');
  if (existing) return existing;

  const shell = document.createElement('section');
  shell.className = 'profile-activity-shell';
  shell.id = 'profile-activity-shell';
  shell.setAttribute('aria-label', 'Profile activity');
  shell.hidden = true;
  shell.innerHTML = `
    <div class="profile-activity-heading"><h3>${memberIcon("analytics-0-1").outerHTML}Profile activity</h3>
    <div class="profile-activity-tools" id="profile-activity-tools" hidden>
      <span class="profile-activity-status" id="profile-activity-status" role="status" aria-live="polite"></span>
      <button class="profile-activity-privacy-toggle" id="profile-activity-privacy-toggle" type="button" aria-expanded="false">Activity privacy</button>
    </div></div>
    <section class="profile-activity-privacy" id="profile-activity-privacy" aria-labelledby="profile-activity-privacy-title" hidden>
      <div class="profile-activity-privacy-heading">
        <h3 id="profile-activity-privacy-title">Activity privacy</h3>
        <p>Choose who can see your Likes, Saves and Hashtags on your profile. Posts and Comments still follow each post’s own audience settings.</p>
      </div>
      <form id="profile-activity-privacy-form">
        <div class="profile-activity-privacy-grid">
          <label>Likes
            <select id="profile-activity-likes-visibility">
              <option value="public">Public</option>
              <option value="followers">Followers</option>
              <option value="private">Only you</option>
            </select>
          </label>
          <label>Saves
            <select id="profile-activity-saves-visibility">
              <option value="public">Public</option>
              <option value="followers">Followers</option>
              <option value="private">Only you</option>
            </select>
          </label>
          <label>Hashtags
            <select id="profile-activity-hashtags-visibility">
              <option value="public">Public</option>
              <option value="followers">Followers</option>
              <option value="private">Only you</option>
            </select>
          </label>
        </div>
        <div class="profile-activity-privacy-actions">
          <button class="profile-activity-privacy-save" type="submit">Save privacy</button>
        </div>
      </form>
    </section>
    <nav class="profile-activity-tabs" id="profile-activity-tabs" role="tablist" aria-label="Profile content">
      ${PROFILE_ACTIVITY_TABS.map((tab) => `<button class="profile-activity-tab" type="button" role="tab" data-profile-activity-tab="${tab}" aria-selected="${tab === 'posts'}">${PROFILE_ACTIVITY_LABELS[tab]}</button>`).join('')}
    </nav>
    <section class="profile-activity-pinned" id="profile-activity-pinned" aria-label="Pinned posts" hidden>
      <div class="profile-activity-pinned-heading">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 8 8M14 3l7 7-4 2-5 5-1 4-2-2 1-4 5-5-1-7Z"></path></svg>
        <span>Pinned</span>
      </div>
      <div class="profile-activity-pinned-list" id="profile-activity-pinned-list"></div>
    </section>
    <section class="profile-activity-loading" id="profile-activity-loading" role="status" aria-live="polite" hidden>
      <span class="sr-only">Loading profile activity…</span>
      <div class="sl-skeleton" aria-hidden="true"><div class="sl-skeleton-row"><i></i><span><b></b><b></b></span><em></em></div><div class="sl-skeleton-row"><i></i><span><b></b><b></b></span><em></em></div><div class="sl-skeleton-row"><i></i><span><b></b><b></b></span><em></em></div></div>
    </section>
    <section class="profile-activity-error" id="profile-activity-error" role="alert" hidden>
      <h3>Profile activity could not load</h3>
      <p id="profile-activity-error-copy">Try again without leaving this profile.</p>
      <button class="profile-activity-retry" id="profile-activity-retry" type="button">Try again</button>
    </section>
    <section class="profile-activity-feed" id="profile-activity-feed" aria-live="polite"></section>
    <button id="profile-activity-more" type="button" hidden>Load more</button>
    <section class="profile-activity-hashtags" id="profile-activity-hashtags" aria-live="polite" hidden></section>
    <section class="profile-activity-empty" id="profile-activity-empty" hidden>
      <h3 id="profile-activity-empty-title">No posts yet.</h3>
      <p id="profile-activity-empty-copy"></p>
      <a class="profile-activity-empty-cta primary" id="profile-activity-empty-action" href="/home" hidden>Create your first post</a>
    </section>
  `;
  profileCard.insertAdjacentElement('afterend', shell);
  return shell;
}

function setProfileActivityStatus(message = '', type = '') {
  if (type === 'success') message = '';
  const { status: node, tools } = profileActivityNodes();
  if (!node) return;
  window.clearTimeout(profileActivityStatusTimer);
  tools.hidden = !profileActivityState?.owner && !message;
  node.textContent = message;
  node.className = `profile-activity-status${type ? ` ${type}` : ''}`;
  if (message) {
    profileActivityStatusTimer = window.setTimeout(() => {
      node.textContent = '';
      node.className = 'profile-activity-status';
      if (!profileActivityState?.owner) tools.hidden = true;
    }, 4200);
  }
}

function syncProfileActivityBadges() {
  document.querySelectorAll('[data-profile-activity-badge-type]').forEach((badge) => {
    badge.replaceChildren(createInlineVerificationSvg(badge.dataset.profileActivityBadgeType));
  });
}

function createProfileActivityBadge(profile = {}) {
  if (!profile?.is_verified) return null;
  const type = String(profile.verification_badge_type || '').toLowerCase() === 'team' ? 'team' : 'standard';
  const badge = document.createElement('span');
  badge.className = 'verification-badge';
  badge.dataset.profileActivityBadgeType = type;
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', type === 'team' ? 'Verified business, brand, organisation or entity' : 'Verified account');
  badge.title = type === 'team' ? 'Verified business, brand, organisation or entity' : 'Verified account';
  badge.append(createInlineVerificationSvg(type));
  return badge;
}

function profileActivityTime(value) {
  const timestamp = Date.parse(value || '');
  if (!Number.isFinite(timestamp)) return '';
  const diff = Math.max(0, Date.now() - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return 'now';
  if (diff < hour) return `${Math.floor(diff / minute)}m`;
  if (diff < day) return `${Math.floor(diff / hour)}h`;
  if (diff < 7 * day) return `${Math.floor(diff / day)}d`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(timestamp));
}

function profileActivityUsernameValue() {
  const value = String(document.getElementById('profile-username')?.textContent || '').trim().replace(/^@/, '').toLowerCase();
  return /^[a-z0-9][a-z0-9._]{2,29}$/.test(value) ? value : '';
}

function profileActivityPostPath(postId) {
  return `/post/${encodeURIComponent(postId)}?view=post`;
}

function profileActivityCommentsPath(postId) {
  return `/post/${encodeURIComponent(postId)}`;
}

function navigateProfileActivityCard(card, { comments = false, trigger = null } = {}) {
  const postId = card?.dataset.postId;
  if (!postId) return;
  if (card.dataset.profileReply === 'true') {
    window.SautiLinkPostMedia?.navigate(`${profileActivityCommentsPath(postId)}?from=notification`);
    return;
  }
  if (comments) {
    const request = new CustomEvent('sautilink:open-comments', {
      cancelable: true,
      detail: { postId, trigger: trigger || card },
    });
    if (!document.dispatchEvent(request)) return;
  }
  window.SautiLinkPostMedia?.navigate(comments ? profileActivityCommentsPath(postId) : profileActivityPostPath(postId));
}

function createProfileActivityMetric(kind, count, active = false) {
  const metric = document.createElement('button');
  metric.className = `profile-activity-metric${active ? ' active' : ''}${kind === 'save' ? ' saved' : ''}`;
  {
    metric.type = 'button';
    metric.dataset.profileActivityAction = kind;
    metric.dataset.active = String(active);
    if (kind === 'save') metric.dataset.sautiAction = 'save';
    metric.setAttribute('aria-label', kind === 'reply' ? 'Comment' : active ? (kind === 'like' ? 'Unlike' : 'Undo repost') : (kind === 'like' ? 'Like' : 'Repost'));
    if (kind !== 'reply') metric.setAttribute('aria-pressed', String(active));
  }
  const svg = createPostActionIcon(kind === 'reply' ? 'comment' : kind);
  const value = document.createElement('span');
  value.className = 'profile-activity-metric-count';
  if (kind === 'save' || kind === 'share') value.textContent = '';
  else setEngagementCount(value, count);
  metric.append(svg, value);
  if (kind === 'save') metric.setAttribute('aria-label', active ? 'Unsave post' : 'Save post');
  if (kind === 'share') metric.setAttribute('aria-label', 'Share post');
  return metric;
}

function appendProfileActivityBody(body, text) {
  const source = String(text || '');
  const pattern = /(https?:\/\/[^\s]+|@[a-z0-9][a-z0-9._]{2,29}|#[\p{L}\p{N}_]{1,64})/giu;
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) body.append(document.createTextNode(source.slice(cursor, index)));
    const token = match[0];
    const link = document.createElement('a');
    link.textContent = token;
    if (token.startsWith('@')) {
      link.href = `/u/${encodeURIComponent(token.slice(1).toLowerCase())}`;
    } else if (token.startsWith('#')) {
      link.href = `/discover?q=${encodeURIComponent(token)}`;
    } else {
      link.href = token;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    body.append(link);
    cursor = index + token.length;
  }
  if (cursor < source.length) body.append(document.createTextNode(source.slice(cursor)));
}

function createProfileActivityAvatar(author,requestId) {
 const avatar=document.createElement('a');avatar.className='profile-activity-card-avatar sauti-card-avatar';avatar.href='/u/'+encodeURIComponent(author.username||'member');
 window.SautiLinkPostMedia?.avatar(avatar,author);return avatar;
}

function createProfileActivityMedia(mediaRows,requestId,postId) {
 const rows=(Array.isArray(mediaRows)?mediaRows:[]).slice(0,10);if(!rows.length)return null;
 const gallery=document.createElement('div');gallery.className='sauti-media-gallery loading';gallery.setAttribute('aria-label','Post media');
 if(rows.length===1){const row=rows[0],ratio=row.kind==='video'?homeVideoAspect(row.width,row.height):Number(row.width)>0&&Number(row.height)>0?row.width/row.height:4/5;gallery.classList.add('single');gallery.style.setProperty('--single-media-aspect-ratio',String(ratio));}
 const metadata=rows.map((row,index)=>({...row,media_kind:row.media_kind||row.kind,alt_text:row.alt_text||'',position:index,content_type:row.content_type||(row.kind==='video'?'video/mp4':'image/jpeg')}));
 queueMicrotask(()=>{if(gallery.parentNode&&requestId===profileActivityFeedRequest)void window.SautiLinkPostMedia?.hydrate(postId,gallery,metadata);});
 return gallery;
}

function createProfileActivityCard(item, { pinned = false, allowPin = false, requestId = profileActivityFeedRequest } = {}) {
  if (profileActivityState?.owner && item?.author_id === profileActivityState?.profile?.id
    && !item?.parent_post_id) void window.__sautilinkLoadPostEditor?.();
  const author = item?.author || {};
  const username = String(author.username || 'member');
  const displayName = String(author.display_name || username || 'SautiLink member');
  const card = document.createElement('article');
  card.className = 'profile-activity-card';
  card.dataset.postId = String(item.id || '');
  if (item.parent_post_id || profileActivityTab === 'replies') card.dataset.profileReply = 'true';
  card.dataset.authorId = String(item.author_id || '');
  card.dataset.authorUsername = username; card.dataset.authorName = displayName;
  card.setAttribute('role', 'link');
  card.tabIndex = 0;
  card.setAttribute('aria-label', `Open post by @${username}`);

  const avatar = createProfileActivityAvatar(author, requestId);
  const main = document.createElement('div');
  main.className = 'profile-activity-card-main';

  const head = document.createElement('div');
  head.className = 'profile-activity-card-head';
  const authorName = document.createElement('span');
  authorName.className = 'profile-activity-author';
  const authorText = document.createElement('a');
  authorText.href='/u/'+encodeURIComponent(username);
  authorText.className = 'profile-activity-author-name';
  authorText.textContent = displayName;
  authorName.append(authorText);
  const badge = createProfileActivityBadge(author);
  if (badge) authorText.append(badge);
  const handle = document.createElement('span');
  handle.className = 'profile-activity-handle';
  handle.textContent = `@${username}`;
  const dot = document.createElement('span');
  dot.className = 'profile-activity-dot';
  dot.textContent = '·';
  const time = document.createElement('time');
  time.className = 'profile-activity-time';
  time.dateTime = String(item.created_at || '');
  time.textContent = profileActivityTime(item.created_at);
  head.append(authorName, handle, dot, time);
  if (item.audio_selection) { dot.remove(); installPostAudio(card, item, { identity: head, profileLink: handle, time }); }
  const coauthors=collaborationIdentityNode(item,{badge:createProfileActivityBadge});
  if(coauthors){authorName.replaceChildren(coauthors);handle.hidden=true;dot.hidden=true;}

  if (profileActivityState?.owner && item.author_id === profileActivityState?.profile?.id
    && card.dataset.profileReply !== 'true') {
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'sauti-edit';
    edit.dataset.postEdit = String(item.id);
    edit.disabled = !String(item.body || '').trim();
    if (edit.disabled) edit.title = 'This post has no caption to edit.';
    edit.textContent = 'Edit';
    head.append(edit);
  }

  if(profileActivityState?.owner&&item.author_id===profileActivityState?.profile?.id
    &&card.dataset.profileReply==='true'&&Number(item.edit_count||0)===0){
    const edit=document.createElement('button');edit.type='button';edit.className='profile-comment-edit';edit.dataset.editComment=String(item.id);edit.textContent='Edit';
    edit.onclick=()=>window.__sautilinkEditComment?.(item);head.append(edit);
  }

  if (profileActivityState?.owner && allowPin && item.author_id === profileActivityState?.profile?.id) {
    const isPinned = pinned || Boolean(item.is_pinned) || profileActivityPinnedIds.has(item.id);
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'profile-activity-pin-action';
    pin.dataset.profilePin = String(item.id || '');
    pin.dataset.pinned = String(isPinned);
    pin.textContent = isPinned ? 'Unpin' : 'Pin';
    if (!isPinned && profileActivityPinCount >= 3) {
      pin.disabled = true;
      pin.title = 'You can pin up to 3 posts or comments.';
    } else {
      pin.title = isPinned ? 'Remove from pinned posts' : 'Pin to profile';
    }
    head.append(pin);
  }

  const controls=[...head.querySelectorAll('.sauti-edit,.profile-activity-pin-action,[data-edit-comment]')];
  if(controls.length){const menu=document.createElement('details');menu.className='profile-post-menu';const toggle=document.createElement('summary');toggle.setAttribute('aria-label','Post options');toggle.append(memberIcon('more'));const panel=document.createElement('div');panel.className='profile-post-menu-options';panel.append(...controls);menu.append(toggle,panel);head.append(menu);for(const control of controls)control.addEventListener('click',()=>menu.open=false);}
  main.append(head);

  if (item.replying_to?.username) {
    const replying = document.createElement('p');
    replying.className = 'profile-activity-replying';
    replying.append(document.createTextNode('Commenting on '));
    const link = document.createElement('a');
    link.href = `/u/${encodeURIComponent(item.replying_to.username)}`;
    link.textContent = `@${item.replying_to.username}`;
    replying.append(link);
    main.append(replying);
  }

  const body=createCollapsibleText(item.body||'',{className:'profile-activity-body',render:appendProfileActivityBody});
  main.append(body);

  if (item.quote_post_id) {
    const quote = document.createElement('a');
    quote.className = 'profile-activity-quote-link';
    quote.href = profileActivityPostPath(item.quote_post_id);
    quote.textContent = 'View quoted post';
    main.append(quote);
  }

  const media = createProfileActivityMedia(item.media, requestId, item.id);
  if (media) main.append(media);

  const metrics = document.createElement('div');
  metrics.className = 'profile-activity-metrics';
  metrics.append(
    createProfileActivityMetric('like', item.like_count, Boolean(item.viewer_liked)),
    createProfileActivityMetric('reply', item.comment_count),
    createProfileActivityMetric('repost', item.repost_count, Boolean(item.viewer_reposted)),
    createProfileActivityMetric('share', 0),
    createProfileActivityMetric('save', 0, Boolean(item.viewer_saved)),
  );
  main.append(metrics);
  card.append(avatar, main);
  return card;
}

async function profileActivitySocialMutation(postId, action, { method = 'POST', body } = {}) {
  const token = profileActivityAccessToken();
  if (!token) throw new Error('Sign in again before using social interactions.');
  const response = await fetch(`/api/social/posts/${encodeURIComponent(postId)}/${action}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false) throw new Error(payload?.error?.message || 'This action could not be completed.');
  return payload?.data;
}

function updateProfileActivityMetric(postId, kind, active, delta = 0, pending = false) {
  document.querySelectorAll('.profile-activity-card').forEach((card) => {
    if (card.dataset.postId !== postId) return;
    const button = card.querySelector(`[data-profile-activity-action="${kind}"]`);
    if (!button) return;
    button.dataset.active = String(active);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-busy', String(pending));
    button.setAttribute('aria-label', kind === 'like' ? (active ? 'Unlike' : 'Like') : (active ? 'Undo repost' : 'Repost'));
    const count = button.querySelector('.profile-activity-metric-count');
    if (count && delta) setEngagementCount(count, Math.max(0, Number(count.dataset.rawCount ?? count.textContent) + delta));
  });
}

async function toggleProfileActivityMetric(button, card, kind) {
  const postId = card.dataset.postId;
  if (!postId || button.getAttribute('aria-busy') === 'true') return;
  const active = button.dataset.active === 'true';
  const delta = active ? -1 : 1;
  updateProfileActivityMetric(postId, kind, !active, delta, true);
  try {
    await profileActivitySocialMutation(postId, kind, { method: active ? 'DELETE' : 'POST' });
    updateProfileActivityMetric(postId, kind, !active);
    if (kind === 'repost') setProfileActivityStatus(active ? 'Repost removed.' : 'Post reposted.', 'success');
  } catch (error) {
    updateProfileActivityMetric(postId, kind, active, -delta);
    setProfileActivityStatus(error?.message || 'This action could not be completed.', 'error');
  }
}

function profileActivityEmptyCopy(tab, owner) {
  const copy = {
    posts: owner
      ? ['You haven’t posted yet.', 'Share your first post and it’ll appear on your profile.']
      : ['No posts yet.', 'When this account posts, you’ll see it here.'],
    reposts: owner
      ? ['You haven’t reposted anything yet.', 'Posts you repost will appear here without being published as new Home posts.']
      : ['No reposts yet.', 'When this account reposts a post, you’ll see it here.'],
    replies: owner
      ? ['You haven’t commented yet.', 'Join a conversation and your comments will appear here.']
      : ['No comments yet.', 'This account hasn’t commented on any conversations yet.'],
    likes: owner
      ? ['No liked posts yet.', 'Posts you like will appear here based on your Activity privacy setting.']
      : ['No liked posts to show.', 'There aren’t any visible liked posts from this account.'],
    saves: owner
      ? ['Nothing saved yet.', 'Save useful posts and choose who can see them from Activity privacy.']
      : ['No saved posts to show.', 'There aren’t any visible saved posts from this account.'],
    hashtags: owner
      ? ['No hashtags yet.', 'Hashtags you use in your posts will appear here.']
      : ['No hashtags to show.', 'This account hasn’t used any visible hashtags yet.'],
  };
  return copy[tab] || copy.posts;
}

function showProfileActivityEmpty(tab) {
  const nodes = profileActivityNodes();
  const [title, copy] = profileActivityEmptyCopy(tab, Boolean(profileActivityState?.owner));
  nodes.emptyTitle.textContent = title;
  nodes.emptyCopy.textContent = copy;
  nodes.empty.hidden = false;
  nodes.emptyAction.hidden = !(profileActivityState?.owner && tab === 'posts');
  nodes.emptyAction.textContent = 'Create your first post';
}

function resetProfileActivityViewer(id = '') {
  if (profileActivityViewerId === id) return;
  profileActivityViewerId = id;
  profileActivityState = null;
  profileActivityUsername = '';
  profileActivityRenderedKey = '';
  profileActivityPageObserver?.disconnect();profileActivityPage={key:'',rows:[],offset:0,more:false,loading:false};
  profileActivityTab = 'posts';
  profileActivityPinnedIds.clear();
  profileActivityPinCount = 0;
  profileActivitySyncRequest++;
  profileActivityFeedRequest++;
  const nodes = profileActivityNodes();
  for (const key of ['feed','pinnedList','hashtags']) nodes[key]?.replaceChildren();
  for (const key of ['shell','tools','privacyPanel']) if(nodes[key]) nodes[key].hidden=true;
}
window.addEventListener('sautilink:member-account', event => resetProfileActivityViewer(String(event.detail?.id || '')));

function profileActivityFeedKey() { return `${profileActivityViewerId}:${profileActivityUsername}:${profileActivityTab}`; }
function setProfileActivityLoading(loading) {
  const nodes = profileActivityNodes();
  const retained = profileActivityRenderedKey === profileActivityFeedKey() && !!(nodes.feed.childElementCount || nodes.pinnedList.childElementCount);
  nodes.loading.hidden = !loading || retained;
  if (loading) {
    nodes.error.hidden = true;
    nodes.empty.hidden = true;
    if (retained) return;
    nodes.feed.replaceChildren();
    nodes.hashtags.replaceChildren();
    nodes.hashtags.hidden = true;
    nodes.pinned.hidden = true;
    nodes.pinnedList.replaceChildren();
  }
}

function renderProfileActivityTabs() {
  const nodes = profileActivityNodes();
  nodes.tabs.querySelectorAll('[data-profile-activity-tab]').forEach((button) => {
    const tab = button.dataset.profileActivityTab;
    const allowed = Boolean(profileActivityState?.tabs?.[tab]);
    button.hidden = !allowed;
    button.setAttribute('aria-selected', String(tab === profileActivityTab));
    button.tabIndex = tab === profileActivityTab ? 0 : -1;
  });
}

function syncProfileActivityPrivacyControls() {
  const nodes = profileActivityNodes();
  const owner = Boolean(profileActivityState?.owner);
  nodes.tools.hidden = !owner;
  nodes.privacyToggle.hidden = !owner;
  if (!owner) {
    nodes.privacyPanel.hidden = true;
    nodes.privacyToggle.setAttribute('aria-expanded', 'false');
    return;
  }
  const preferences = profileActivityState?.preferences || {};
  nodes.likesVisibility.value = preferences.likes || 'private';
  nodes.savesVisibility.value = preferences.saves || 'private';
  nodes.hashtagsVisibility.value = preferences.hashtags || 'private';
}

function reconcileProfileActivityCards(container, rows, options) {
  const existing = new Map([...container.children].map(card => [card.dataset.postId, card]));
  let cursor = container.firstElementChild;
  for (const item of rows) {
    const {like_count,comment_count,repost_count,viewer_liked,viewer_reposted,viewer_saved,...content} = item;
    const signature = JSON.stringify(content);
    let card = existing.get(String(item.id));
    if (!card || card.dataset.contentSignature !== signature) {
      const next = createProfileActivityCard(item, options);
      next.dataset.contentSignature = signature;
      if(card) { if(cursor===card) cursor=next; card.replaceWith(next); }
      card = next;
    }
    if(card!==cursor) {
      if(card.parentNode===container && typeof container.moveBefore==='function') container.moveBefore(card,cursor);
      else container.insertBefore(card,cursor);
    }
    for (const [kind,count,active] of [['like',like_count,viewer_liked],['reply',comment_count,false],['repost',repost_count,viewer_reposted],['save',null,viewer_saved]]) {
      const button=card.querySelector(`[data-profile-activity-action="${kind}"]`);
      if(!button || button.getAttribute('aria-busy')==='true') continue;
      if(kind!=='reply') {button.dataset.active=String(!!active);button.classList.toggle('active',!!active);button.setAttribute('aria-pressed',String(!!active));}
      const metric=button.querySelector('.profile-activity-metric-count');if(metric&&count!=null)setEngagementCount(metric,Number(count)||0);
    }
    cursor=card.nextElementSibling;
    existing.delete(String(item.id));
  }
  for(const card of existing.values()) card.remove();
}
function renderProfileActivityPinned(items, requestId) {
  const nodes = profileActivityNodes();
  const rows = Array.isArray(items) ? items : [];
  profileActivityPinnedIds = new Set(rows.map((item) => item.id));
  profileActivityPinCount = profileActivityPinnedIds.size;
  reconcileProfileActivityCards(nodes.pinnedList,rows,{pinned:true,allowPin:true,requestId});
  nodes.pinned.hidden = rows.length === 0;
}
function renderProfileActivityFeed(items, { tab, requestId, exclude = new Set() } = {}) {
  const nodes = profileActivityNodes();
  const rows = (Array.isArray(items) ? items : []).filter((item) => !exclude.has(item.id));
  reconcileProfileActivityCards(nodes.feed,rows,{allowPin:tab==='posts'||tab==='replies',requestId});
  profileActivityRenderedKey=profileActivityFeedKey();
  return rows.length;
}

function renderProfileActivityHashtags(items) {
  const nodes = profileActivityNodes();
  const rows = Array.isArray(items) ? items : [];
  nodes.hashtags.replaceChildren();
  rows.forEach((item) => {
    const tag = String(item.tag || '').replace(/^#/, '');
    if (!tag) return;
    const link = document.createElement('a');
    link.className = 'profile-activity-hashtag';
    link.href = `/discover?q=${encodeURIComponent(`#${tag}`)}`;
    const copy = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = `#${tag}`;
    const small = document.createElement('small');
    small.textContent = item.last_used_at ? `Last used ${profileActivityTime(item.last_used_at)}` : 'Used in posts';
    copy.append(strong, small);
    const count = document.createElement('span');
    count.className = 'profile-activity-hashtag-count';
    const uses = Number(item.count) || 0;
    count.textContent = `${uses} ${uses === 1 ? 'use' : 'uses'}`;
    link.append(copy, count);
    nodes.hashtags.append(link);
  });
  nodes.hashtags.hidden = rows.length === 0;
  return rows.length;
}

function watchProfileActivityPage(){
 profileActivityPageObserver?.disconnect();
 const more=document.getElementById('profile-activity-more');if(!more)return;
 more.hidden=!profileActivityPage.more;more.disabled=profileActivityPage.loading;more.onclick=()=>void loadMoreProfileActivity();
 if(!profileActivityPage.more||profileActivityPage.loading||profileActivityPage.failed||typeof IntersectionObserver!=='function')return;
 const rows=[...profileActivityNodes().feed.children];const target=rows[Math.max(0,rows.length-50)];if(!target)return;
 profileActivityPageObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!document.getElementById('profile-surface')?.hidden)void loadMoreProfileActivity();},{rootMargin:'600px'});profileActivityPageObserver.observe(target);
}
async function loadMoreProfileActivity(){
 const page=profileActivityPage,key=profileActivityFeedKey(),requestId=profileActivityFeedRequest,tab=profileActivityTab;
 if(page.key!==key||!page.more||page.loading||tab==='hashtags')return;
 page.loading=true;page.failed=false;profileActivityPageObserver?.disconnect();const more=document.getElementById('profile-activity-more');if(more)more.textContent='Load more';watchProfileActivityPage();
 try{
  const result=await profileActivityRpc(tab==='reposts'?'profile_reposts_feed_phase35':'profile_activity_feed_phase33',{p_username:profileActivityUsername,...(tab==='reposts'?{}:{p_tab:tab}),p_limit:50,p_offset:page.offset});
  if(page!==profileActivityPage||key!==profileActivityFeedKey()||requestId!==profileActivityFeedRequest)return;
  if(!result?.allowed){page.more=false;profileActivityNodes().feed.replaceChildren();profileActivityNodes().pinnedList.replaceChildren();throw Error('PROFILE_ACTIVITY_NOT_ALLOWED');}
  const rows=result.items||[];page.offset+=rows.length;page.more=rows.length===50;
  const ids=new Set(page.rows.map(row=>row.id));for(const row of rows)if(!ids.has(row.id)){page.rows.push(row);ids.add(row.id);}
  renderProfileActivityFeed(page.rows,{tab,requestId,exclude:tab==='posts'?profileActivityPinnedIds:new Set()});
 }catch(error){if(page===profileActivityPage&&requestId===profileActivityFeedRequest){page.failed=true;const more=document.getElementById('profile-activity-more');if(more){more.hidden=false;more.textContent='Try loading more again';}setProfileActivityStatus(String(error?.message||'').includes('NOT_ALLOWED')?'This profile activity is private.':'More posts could not load. Your current posts are still available.','error');}}
 finally{if(page===profileActivityPage){page.loading=false;watchProfileActivityPage();}}
}

async function loadProfileActivityTab(tab = profileActivityTab) {
  if (!profileActivityState?.available || !profileActivityUsername) return;
  const safeTab = PROFILE_ACTIVITY_TABS.includes(tab) && profileActivityState?.tabs?.[tab] ? tab : 'posts';
  profileActivityTab = safeTab;
  renderProfileActivityTabs();
  const requestId = ++profileActivityFeedRequest;
  profileActivityPageObserver?.disconnect();
  profileActivityPage={key:profileActivityFeedKey(),rows:[],offset:0,more:false,loading:false};
  const more=document.getElementById('profile-activity-more');if(more)more.hidden=true;
  setProfileActivityLoading(true);
  const nodes = profileActivityNodes();

  try {
    if (safeTab === 'hashtags') {
      const result = await profileActivityRpc('profile_hashtags_phase33', { p_username: profileActivityUsername });
      if (requestId !== profileActivityFeedRequest) return;
      setProfileActivityLoading(false);
      if (!result?.allowed) throw new Error('PROFILE_ACTIVITY_NOT_ALLOWED');
      const count = renderProfileActivityHashtags(result.items || []);
      if (!count) showProfileActivityEmpty('hashtags');
      return;
    }

    let feedResult;
    let pinsResult = null;
    if (safeTab === 'reposts') {
      feedResult = await profileActivityRpc('profile_reposts_feed_phase35', { p_username: profileActivityUsername, p_limit: 50, p_offset: 0 });
    } else if (safeTab === 'posts') {
      [feedResult, pinsResult] = await Promise.all([
        profileActivityRpc('profile_activity_feed_phase33', { p_username: profileActivityUsername, p_tab: 'posts', p_limit: 50, p_offset: 0 }),
        profileActivityRpc('profile_activity_feed_phase33', { p_username: profileActivityUsername, p_tab: 'pins', p_limit: 3, p_offset: 0 }),
      ]);
    } else if (safeTab === 'replies' && profileActivityState.owner) {
      [feedResult, pinsResult] = await Promise.all([
        profileActivityRpc('profile_activity_feed_phase33', { p_username: profileActivityUsername, p_tab: 'replies', p_limit: 50, p_offset: 0 }),
        profileActivityRpc('profile_activity_feed_phase33', { p_username: profileActivityUsername, p_tab: 'pins', p_limit: 3, p_offset: 0 }),
      ]);
    } else {
      feedResult = await profileActivityRpc('profile_activity_feed_phase33', { p_username: profileActivityUsername, p_tab: safeTab, p_limit: 50, p_offset: 0 });
    }

    if (requestId !== profileActivityFeedRequest) return;
    setProfileActivityLoading(false);
    if (!feedResult?.allowed) throw new Error('PROFILE_ACTIVITY_NOT_ALLOWED');

    if (pinsResult?.allowed) {
      profileActivityPinnedIds = new Set((pinsResult.items || []).map((item) => item.id));
      profileActivityPinCount = profileActivityPinnedIds.size;
      if (safeTab === 'posts') renderProfileActivityPinned(pinsResult.items || [], requestId);
    } else if (safeTab === 'posts') {
      profileActivityPinnedIds = new Set();
      profileActivityPinCount = 0;
      nodes.pinned.hidden = true;
    }

    const exclude = safeTab === 'posts' ? profileActivityPinnedIds : new Set();
    profileActivityPage.rows=feedResult.items||[];profileActivityPage.offset=profileActivityPage.rows.length;profileActivityPage.more=profileActivityPage.rows.length===50;
    const feedCount = renderProfileActivityFeed(feedResult.items || [], { tab: safeTab, requestId, exclude });
    watchProfileActivityPage();
    const pinnedCount = safeTab === 'posts' ? profileActivityPinCount : 0;
    if (feedCount + pinnedCount === 0) showProfileActivityEmpty(safeTab);
  } catch (error) {
    if (requestId !== profileActivityFeedRequest) return;
    setProfileActivityLoading(false);
    if (String(error?.message || '').includes('NOT_ALLOWED')) {
      nodes.feed.replaceChildren(); nodes.pinnedList.replaceChildren(); nodes.pinned.hidden=true;
    }
    nodes.hashtags.hidden = true;
    nodes.empty.hidden = true;
    nodes.errorCopy.textContent = String(error?.message || '').includes('NOT_ALLOWED')
      ? 'This profile activity is private.'
      : 'Try again without leaving this profile.';
    nodes.error.hidden = false;
  }
}

async function syncProfileActivity(force = false) {
  const shell = ensureProfileActivityShell();
  const profileSurface = document.getElementById('profile-surface');
  const profileCard = document.getElementById('profile-card');
  if (!shell || !profileSurface || !profileCard) return;

  resetProfileActivityViewer(window.SautiLinkPostMedia?.owner() || '');
  const username = profileActivityUsernameValue();
  const token = profileActivityAccessToken();
  if (profileSurface.hidden || profileCard.hidden || !username || !token) {
    shell.hidden = true;
    if (!username || profileCard.hidden) profileActivityUsername = '';
    profileActivitySyncRequest += 1;
    profileActivityFeedRequest += 1;
      return;
  }

  if (!force && profileActivityUsername === username && profileActivityState?.available) {
    shell.hidden = false;
    return;
  }

  const requestId = ++profileActivitySyncRequest;
  if (profileActivityUsername !== username) { profileActivityTab = 'posts'; profileActivityState = null; delete profileSurface.dataset.postCount; }
  profileActivityUsername = username;
  shell.hidden = false;
  setProfileActivityLoading(true);

  try {
    const state = await profileActivityRpc('profile_activity_state_phase33', { p_username: username });
    if (requestId !== profileActivitySyncRequest || profileActivityUsername !== username) return;
    if (!state?.available) {
      shell.hidden = true; profileActivityState=null; profileActivityRenderedKey='';
      profileActivityNodes().feed.replaceChildren(); profileActivityNodes().pinnedList.replaceChildren();
      return;
    }
    profileActivityState = state;
    if(state.profile?.id)void profileActivityRpc('collaboration_profile_post_count_v1',{p_profile:state.profile.id}).then(count=>{
      if(requestId!==profileActivitySyncRequest||profileActivityUsername!==username)return;
      const value=Number(count);if(Number.isSafeInteger(value)&&value>=0)profileSurface.dataset.postCount=String(value);
    }).catch(()=>{});
    if (!state.tabs?.[profileActivityTab]) profileActivityTab = 'posts';
    renderProfileActivityTabs();
    syncProfileActivityPrivacyControls();
    await loadProfileActivityTab(profileActivityTab);
  } catch {
    if (requestId !== profileActivitySyncRequest) return;
    profileActivityState = null;
    setProfileActivityLoading(false);
    const nodes = profileActivityNodes();
    nodes.errorCopy.textContent = 'Try again without leaving this profile.';
    nodes.error.hidden = false;
  }
}

function scheduleProfileActivitySync(force = false, delay = 70) {
  window.clearTimeout(profileActivitySyncTimer);
  profileActivitySyncTimer = window.setTimeout(() => void syncProfileActivity(force), delay);
}

async function saveProfileActivityPrivacy(form) {
  if (!profileActivityState?.owner) return;
  const nodes = profileActivityNodes();
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const result = await profileActivityRpc('update_profile_activity_preferences_phase33', {
      p_likes_visibility: nodes.likesVisibility.value,
      p_saves_visibility: nodes.savesVisibility.value,
      p_hashtags_visibility: nodes.hashtagsVisibility.value,
    });
    profileActivityState.preferences = result;
    setProfileActivityStatus('Activity privacy updated.', 'success');
    nodes.privacyPanel.hidden = true;
    nodes.privacyToggle.setAttribute('aria-expanded', 'false');
    await syncProfileActivity(true);
  } catch {
    setProfileActivityStatus('Activity privacy could not be updated.', 'error');
  } finally {
    submit.disabled = false;
  }
}

async function toggleProfileActivityPin(button) {
  if (!profileActivityState?.owner) return;
  const postId = String(button.dataset.profilePin || '');
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return;
  const pinned = button.dataset.pinned === 'true';
  button.disabled = true;
  try {
    await profileActivityRpc('set_profile_pin_phase33', {
      p_post_id: postId,
      p_pinned: !pinned,
    });
    setProfileActivityStatus(pinned ? 'Post unpinned.' : 'Post pinned to your profile.', 'success');
    await loadProfileActivityTab(profileActivityTab);
  } catch (error) {
    const provider = String(error?.message || '');
    setProfileActivityStatus(
      provider.includes('PROFILE_PIN_LIMIT')
        ? 'You can pin up to 3 posts or comments. Unpin one first.'
        : 'This post could not be pinned right now.',
      'error',
    );
    button.disabled = false;
  }
}

function updateSavedSurfaceCopy() {
  const toolbar = document.querySelector('#saved-surface .saved-toolbar');
  if (!toolbar) return;
  const paragraphs = toolbar.querySelectorAll('p:not(.section-label)');
  const copy = paragraphs[paragraphs.length - 1];
  if (copy) copy.textContent = 'Keep useful posts here and return to them later. Visibility on your profile follows your Activity privacy setting.';
}

function installProfileActivity() {
  if (window.__sautilinkProfileActivityInstalled) return;
  window.__sautilinkProfileActivityInstalled = true;
  ensureProfileActivityStylesheet();
  const shell = ensureProfileActivityShell();
  const profileSurface = document.getElementById('profile-surface');
  const profileCard = document.getElementById('profile-card');
  const profileUsernameNode = document.getElementById('profile-username');
  if (!shell || !profileSurface || !profileCard || !profileUsernameNode) return;

  updateSavedSurfaceCopy();

  const nodes = profileActivityNodes();
  nodes.tabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-profile-activity-tab]');
    if (!button || button.hidden) return;
    const tab = button.dataset.profileActivityTab;
    if (!PROFILE_ACTIVITY_TABS.includes(tab) || !profileActivityState?.tabs?.[tab]) return;
    void loadProfileActivityTab(tab);
  });

  nodes.privacyToggle.addEventListener('click', () => {
    if (!profileActivityState?.owner) return;
    const open = nodes.privacyPanel.hidden;
    nodes.privacyPanel.hidden = !open;
    nodes.privacyToggle.setAttribute('aria-expanded', String(open));
    if (open) syncProfileActivityPrivacyControls();
  });

  nodes.privacyForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void saveProfileActivityPrivacy(nodes.privacyForm);
  });

  document.getElementById('profile-activity-retry')?.addEventListener('click', () => void syncProfileActivity(true));

  shell.addEventListener('click', (event) => {
    const action = event.target.closest('[data-profile-activity-action]');
    if (action) {
      event.preventDefault();
      event.stopPropagation();
      const card = action.closest('.profile-activity-card');
      if (!card) return;
      const kind = action.dataset.profileActivityAction;
      if (kind === 'reply') navigateProfileActivityCard(card, { comments: true, trigger: action });
      if (kind === 'like' || kind === 'repost') void toggleProfileActivityMetric(action, card, kind);
      if (kind === 'save') document.dispatchEvent(new CustomEvent('sautilink:profile-save', { detail: { card, button: action } }));
      if (kind === 'share') document.dispatchEvent(new CustomEvent('sautilink:share-short-video', { detail: { postId: card.dataset.postId, button: action } }));
      return;
    }
    const pin = event.target.closest('[data-profile-pin]');
    if (pin) {
      event.preventDefault();
      event.stopPropagation();
      void toggleProfileActivityPin(pin);
      return;
    }
    if (event.target.closest('.profile-activity-media')) return;
    const card = event.target.closest('.profile-activity-card');
    if (!card || event.target.closest('a, button, video')) return;
    navigateProfileActivityCard(card);
  });

  shell.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest('.profile-activity-card');
    if (!card || event.target.closest('a, button, video')) return;
    event.preventDefault();
    navigateProfileActivityCard(card);
  });

  new MutationObserver(() => scheduleProfileActivitySync(false))
    .observe(profileSurface, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => scheduleProfileActivitySync(false))
    .observe(profileCard, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => scheduleProfileActivitySync(true))
    .observe(profileUsernameNode, { childList: true, characterData: true, subtree: true });
  new MutationObserver(syncProfileActivityBadges)
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // Following updates the relationship and counts, never the loaded activity feed.

  window.addEventListener('popstate', () => scheduleProfileActivitySync(true, 40));
  window.addEventListener('storage', (event) => {
    if (event.key === PROFILE_ACTIVITY_SESSION_KEY) scheduleProfileActivitySync(true, 0);
  });

  scheduleProfileActivitySync(true, 0);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', installProfileActivity, { once: true });
} else {
  queueMicrotask(installProfileActivity);
}
