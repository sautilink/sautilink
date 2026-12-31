import {createProfileEditorNavigation} from './profile-editor-navigation.js';
import './auth-flow-hardening.js';
import './email-change-ui-polish.js';
import {reconcilePostCards,postCardContentKey} from './post-card-reconcile.js';
import {createCommentEditor} from './comment-editor.js';
import {createShortVideoDownloader} from './short-video-export.js';
import {createPostMediaMetadataCache} from './post-media-metadata-cache.js';
import {createDmForwarder} from './dm-forward.js';
import {createProfileMediaCache} from './profile-media-cache.js';
import {createCollapsibleText} from './collapsible-text.js';
import {completePostIdentity} from './post-identity-metadata.js';
import {installMemberStories} from './member-stories.js';
import {renderStoryReplyContent} from './story-reply-content.js';
import {renderNativeMenu} from './member-menu.js';
import {renderSettingsIdentity} from './member-settings.js';
import {createCollaborationComposer} from './collaboration-composer.js';
import {prioritizeProfiles,showSuggestedProfiles,DISCOVERY_PRIORITY} from './suggested-profiles.js';
import {installNotificationInbox} from './notification-inbox.js';
import {createRankedFeed,installNewPosts} from './ranked-feed.js';
import {installContentLimits} from './content-limits.js';
import {installAnnouncements} from './announcements-client.js';
import {installPlatformAnalytics} from './platform-analytics-client.js';
import {COLLABORATION_POST_SELECT,collaborationIdentityNode,collaborationControl} from './post-collaboration-identity.js';
import { mountInlineVerificationSvg, refreshClonedVerificationSvgs } from './verification-inline-svg.js';
import {openAppOnlyFeature} from './app-only-features.js';
import {appOnlyFeatureForPath,rememberAppOnlyReturnPath,appOnlyReturnPath} from './app-only-features.js';
import { preparePostComposerFiles } from './composer-formats.js';
import { uploadPostMedia } from './post-media-upload.js';
import { runMediaPreviewRequest, readMediaPreviewBlob, mediaPreviewPriority } from './media-preview-queue.js';
import { roomPublishRequestId, confirmRoomPublishRequest, roomPublishOutcome } from './room-publish-outcome.js';
import { formatEngagementCount, setEngagementCount } from './social-presentation.js';
import { createPostActionIcon, installSocialIcons } from './social-icons.js';
import { installPostAudio, configurePostMusic } from './post-music.js';
import { createMusicComposer } from './music-composer.js';
import { installCommentEmojis } from './comment-emojis.js';
import { installForegroundTones } from './foreground-tones.js';
import { stickerPreviewText } from './sticker-preview.js';
import { createClient } from '@supabase/supabase-js';
import { getVideoAutoplayPreference, setVideoAutoplayPreference, VIDEO_AUTOPLAY_EVENT } from './video-autoplay-preference.js';
import { installVideoPlaybackCoordinator } from './video-playback-coordinator.js';
import { applyHomeVideoAudio, resetHomeVideoAudio } from './home-video-audio-session.js';
import { POST_BODY_LIMIT, hasPostFormatting } from './post-text-formatting.js';
import { notificationPostDestination } from './notification-destinations.js';
import { disposeDmTimeline, reconcileDmTimeline } from './messages-timeline-ui.js';
import { createMemberCommentSheet } from './member-comment-sheet.js';
import { createMemberSurfaceRetention } from './member-surface-retention.js';
import { installHomeFeedPagination } from './home-feed-pagination.js';
import { installHomeChrome, homeVideoAspect, trendingFeedEvents } from './home-navigation.js';
import { installMemberUi } from './member61-shell.js';
import { memberIcon } from './member61-icons.js';
import { showLikeFeedback } from './like-feedback.js';
import { normalizeOtpPhone, otpPhoneError } from './phone-number-validation.js';
import {
  displayNameError,
  emailError,
  friendlyAuthError,
  normalizeEmail,
  normalizeUsername,
  passwordError,
  usernameError,
} from './auth-validation.js';
import {
  EMAIL_OTP_LENGTH,
  EMAIL_OTP_MAX_LENGTH,
  EMAIL_OTP_MIN_LENGTH,
  isValidEmailOtp,
  normalizeEmailOtp,
} from './auth-email-contract.js';
import {
  AUTH_RESULT_COPY,
  TOKEN_HASH_EMAIL_TYPES,
  actionFromRedirect,
  cleanedAuthReturnUrl,
  parseAuthReturnUrl,
} from './auth-action-state.js';

const SUPABASE_URL = 'https://rggpyiterdbbugluejcs.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_omJ-5Mem-K4vgm6WLXRzJQ_jeGs65ca';
const USERNAME_API = `${SUPABASE_URL}/functions/v1/sautilink-waitlist`;
const APP_HOME_URL = 'https://sautilink.com/home';
const INITIAL_AUTH_RETURN = parseAuthReturnUrl(window.location.href);
const THEME_STORAGE_KEY = 'sautilink.theme';
const CAPTION_PREVIEW_LIMIT = 180;
const HOME_VIDEO_VISIBILITY_THRESHOLD = 0.58;
const HOME_VIDEO_PAUSE_THRESHOLD = 0.2;
const HOME_DOUBLE_TAP_WINDOW = 320;
const THEME_COLORS = Object.freeze({ dark: '#0b0c0f', light: '#ffffff' });
const memberSurfaceRetention = createMemberSurfaceRetention();

function authRedirectUrl(action) {
  const url = new URL(APP_HOME_URL);
  url.searchParams.set('auth_action', action);
  return url.href;
}

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'sautilink.auth.session',
  },
});

const announcementEngine=installAnnouncements(supabase, path => { window.history.pushState({}, '', path); void applyLocationRoute(); });
installPlatformAnalytics(supabase);
const rankedFeed = createRankedFeed(supabase);
const byId = (id) => document.getElementById(id);
installVideoPlaybackCoordinator();
const loadingView = byId('loading-view');
const authView = byId('auth-view');
const memberView = byId('member-view');
const streamSurface = byId('stream-surface');
const profileSurface = byId('profile-surface');
const settingsSurface = byId('settings-surface');
const menuSurface = byId('menu-surface');
const notificationsSurface = byId('notifications-surface');
const circlesSurface = byId('circles-surface');
const messagesSurface = byId('messages-surface');
const discoverSurface = byId('discover-surface');
const savedSurface = byId('saved-surface');
const appealsSurface = byId('appeals-surface');
const moderationSurface = byId('moderation-surface');
const conversationSurface = byId('conversation-surface');
let memberCommentSheet = null;
const viewTitle = byId('view-title');
const authTabs = byId('auth-tabs');
const railAccount = byId('rail-account');
const mobileSignoutButton = byId('mobile-signout-button');
const actionError = byId('action-error');

const panels = {
  login: byId('login-panel'),
  signup: byId('signup-panel'),
  signupPhone: byId('signup-phone-panel'),
  verify: byId('verify-panel'),
  passwordless: byId('passwordless-panel'),
  recovery: byId('recovery-panel'),
  password: byId('password-panel'),
  onboarding: byId('onboarding-panel'),
};

const PENDING_SIGNUP_STORAGE_KEY = 'sautilink.auth.pending_signup';
const SIGNUP_PHONE_CHANGE_KEY = 'sautilink.auth.signup_phone_change';

function normalizeSignupPhone(value) {
  return normalizeOtpPhone(value);
}

function normalizeSignupCode(value) {
  const code = String(value || '').replace(/\D/g, '');
  return /^\d{6,10}$/.test(code) ? code : '';
}

function signupPhoneMethod(value) {
  return value === 'sms' ? 'sms' : 'whatsapp';
}

function restorePendingSignup() {
  try {
    const value = JSON.parse(sessionStorage.getItem(PENDING_SIGNUP_STORAGE_KEY) || 'null');
    if (!value?.email) return null;
    return {
      email: normalizeEmail(value.email),
      username: normalizeUsername(value.username),
      displayName: String(value.displayName || '').trim().slice(0, 80),
      phone: normalizeSignupPhone(value.phone),
      phoneChannel: signupPhoneMethod(value.phoneChannel),
      termsAccepted: value.termsAccepted === true,
    };
  } catch {
    return null;
  }
}

let pendingSignup = restorePendingSignup();
let signupPhoneChange = sessionStorage.getItem(SIGNUP_PHONE_CHANGE_KEY) || '';

function setSignupPhoneChange(phone) {
  signupPhoneChange = phone;
  if (phone) sessionStorage.setItem(SIGNUP_PHONE_CHANGE_KEY, phone);
  else sessionStorage.removeItem(SIGNUP_PHONE_CHANGE_KEY);
}

function setPendingSignup(value) {
  pendingSignup = value;
  try {
    if (value) sessionStorage.setItem(PENDING_SIGNUP_STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(PENDING_SIGNUP_STORAGE_KEY);
  } catch {
    // Session persistence is best effort; the in-memory verification flow still works.
  }
}
let usernameTimer = 0;
let usernameRequest = 0;
let availableUsername = '';
let recoverySession = false;
let actionErrorTimer = 0;
let currentMember = null;
let currentMemberId = '';
const profileImageCache=createProfileMediaCache({client:supabase,owner:()=>currentMemberId||null});
const profileImageVersions=new Map();
let profileMediaRenderKey='',profileMediaLoadedKey='';
let musicComposer = null;
let collaborationComposer=null;
window.__sautilinkMessagesUserId = () => currentMemberId;
let currentAccountEmail = '';
let pendingPasswordlessEmail = sessionStorage.getItem('sautilink.auth.passwordless_email') || '';
let reauthCodeRequested = false;
let authResultKey = '';
let resolvingAuthTokenHash = false;
let profileRouteRequest = 0;
let profileFollowStateRequest = 0;
let profileFollowMutationVersion = 0;
let profileMediaReady = false;
let profileMediaRenderRequest = 0;
let renderedProfileOwner = false;
let renderedProfileUsername = '';
let renderedProfileId = '';
let visibleProfileSummary=null;
let reportTarget = null;
let currentDeletionRequest = null;
let currentSettingsPreferences = null;
let currentExportRequest = null;
let privacyDownloadEnabled = false;
let settingsRequest = 0;
let verificationRemovalAction = null;
let verificationRemovalEpoch = 0;
let identityControlsRequest = 0;
let currentModerationRole = '';
let moderationReports = [];
let moderationAppeals = [];
let moderationActions = [];
let selectedModerationReportId = '';
let appealsRequest = 0;
let moderationRequestId = 0;
const profileMediaPresence = { avatar: false, header: false };
const profileMediaObjectUrls = { avatar: '', header: '' };
const STREAM_PAGE_SIZE = 20;
const STREAM_INITIAL_PAGE_SIZE = 5;
const HOME_FEED_COPY = Object.freeze({
  trending: {
    rpcMode: 'trending', ariaLabel: 'Trending Charts', loading: 'Loading Trending…',
    error: 'Trending could not load. Please try again.', emptyTitle: 'Trending is quiet.',
    emptyCopy: 'Popular posts from across SautiLink will appear here.',
  },
  'for-you': {
    rpcMode: 'for_you',
    ariaLabel: 'For You feed',
    loading: 'Loading the latest posts…',
    error: 'Something went wrong while opening the latest posts.',
    emptyTitle: 'No posts yet.',
    emptyCopy: 'New posts from across SautiLink will appear here.',
  },
  following: {
    rpcMode: 'following',
    ariaLabel: 'Following feed',
    loading: 'Loading posts from people you follow…',
    error: 'Something went wrong while opening posts from people you follow.',
    emptyTitle: 'Your Following feed is quiet.',
    emptyCopy: 'Follow people in Discover and their newest posts will appear here.',
  },
  'short-videos': {
    rpcMode: 'short_videos',
    ariaLabel: 'Short Videos feed',
    loading: 'Loading short videos…',
    error: 'Something went wrong while opening Short Videos.',
    emptyTitle: 'No short videos yet.',
    emptyCopy: 'New short videos from across SautiLink will appear here.',
  },
});
const COMPOSER_DRAFT_LIMIT = 5;
const COMPOSER_DRAFTS_PREFIX = 'sautilink.composer.drafts.v1:';
const COMPOSER_CURRENT_PREFIX = 'sautilink.composer.current.v1:';
let composerDrafts = [];
let composerMedia = [];
let restoringComposerState = false;
let composerRestoreFocus = null;
let streamCursor = null;
let streamOffset = 0;
let streamHasMore = false;
let streamLoading = false;
let streamRequest = 0;
let activeHomeFeed = 'for-you';
let homeVideoObserver = null;
const homeVideoVisibility = new Map();
const homeMediaOpenTimers = new Map();
const homeMediaClickSuppression = new WeakMap();
let homeDoubleTapState = { card: null, target: null, time: 0 };
let notificationsRequest = 0;
let notificationUnreadCount = 0;
let notificationSocialUnreadCount = 0;
let messagesRequest = 0;
let messagesSearchRequest = 0;
let messagesSearchTimer = null;
let messageUnreadCount = 0;
let activeConversation = null;
let dmInboxRealtimeChannel = null;
let dmConversationRealtimeChannel = null;
let dmConversationRealtimeId = '';
let dmTypingStopTimer = 0;
let dmTypingSent = false;
let dmRealtimeSyncTimer = 0;
let dmThreadSyncRequest = 0;
const MEMBER_ACTIVITY_HEARTBEAT_MS = 5 * 60_000;
let memberActivityRealtimeChannel = null;
let memberActivityMemberId = '';
let memberActivityHeartbeatTimer = 0;
let dmPeerActivityChannel = null;
let dmPeerActivityId = '';
let dmPeerActivityOnline = false;
let dmPeerActivityRecent = false;
let dmPeerVisibility = 'unknown';
let dmPeerLastSeen = null;
let dmPeerActivityRequest = 0;
let discoverRequest = 0;
let savedRequest = 0;
let sautiConversationRequest = 0;
let activeSautiConversation = null;
let threadReplyRequestId = '';
const THREAD_DRAFT_PREFIX = 'sautilink.thread.draft.v1:';
const THREAD_POST_SELECT = 'id, author_id, circle_id, visibility, reply_access, quote_post_id, parent_post_id, root_post_id, thread_depth, audience_owner_id, body, audio_selection, edit_count, edited_at, created_at, like_count, dislike_count, comment_count, repost_count, author:social_profiles!social_posts_author_id_fkey(username, display_name, avatar_key, updated_at, is_discoverable, is_verified, verification_badge_type), '+COLLABORATION_POST_SELECT;
const THREAD_RENDER_DEPTH = 4;
let circlesRequest = 0;
let activeCircle = null;
let circleStreamRequest = 0;
let circleStreamLoading = false;
let roomActivityTimer;
let roomTimelineTimer;
let roomHistoryHasMore = false;
let roomRefreshAfterLoad = false;
const roomTimelineRows = new Map();
const roomTimelineDates = new Map();
const ROOM_MESSAGE_PAGE_SIZE = 50;
let roomTypingAt = 0;
let signedOutStatusTimer;

function motionBehavior() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

function showToast(message, type = 'notice') {
  if (type !== 'error' || !actionError) return;
  window.clearTimeout(actionErrorTimer);
  actionError.textContent = message;
  actionError.hidden = false;
  actionErrorTimer = window.setTimeout(() => { actionError.hidden = true; }, 7000);
}
window.__sautilinkShowActionError = (message) => showToast(message, 'error');

function setMessage(node, message, type = 'error') {
  node.textContent = message || '';
  node.className = `form-message${type === 'success' ? ' success' : ''}`;
  node.hidden = !message;
}

function normalizeVerificationBadgeType(value) {
  return String(value || '').toLowerCase() === 'team' ? 'team' : 'standard';
}

function applyVerificationBadgeAsset(badge, badgeType = 'standard') {
  if (!badge) return;
  const normalizedType = normalizeVerificationBadgeType(badgeType);
  badge.dataset.verificationBadgeType = normalizedType;
  const image = badge.matches?.('[data-verification-badge-image]')
    ? badge
    : badge.querySelector?.('[data-verification-badge-image]');
  if (image) mountInlineVerificationSvg(image, normalizedType);
}

function syncVerificationBadgeAssets() {
  document.querySelectorAll('.verification-badge[data-verification-badge-type]')
    .forEach((badge) => applyVerificationBadgeAsset(badge, badge.dataset.verificationBadgeType));
}

function normalizeTheme(value) {
  return value === 'light' ? 'light' : 'dark';
}

function syncThemeControls() {
  const theme = normalizeTheme(document.documentElement.dataset.theme);
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const label = `Switch to ${nextTheme} theme`;
  document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(theme === 'light'));
    button.title = label;
  });
}

function applyTheme(value, { persist = true } = {}) {
  const theme = normalizeTheme(value);
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // The active theme still works when browser storage is unavailable.
    }
  }

  syncThemeControls();
  syncVerificationBadgeAssets();
}

function toggleTheme() {
  const current = normalizeTheme(document.documentElement.dataset.theme);
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

function createVerificationBadge(label = 'Verified account', badgeType = 'standard') {
  const badge = document.createElement('span');
  badge.className = 'verification-badge';
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', label);
  badge.title = label;

  const vector = document.createElement('span');
  vector.dataset.verificationBadgeImage = '';
  badge.append(vector);
  applyVerificationBadgeAsset(badge, badgeType);
  return badge;
}

function verificationBadgeLabel(badgeType = 'standard') {
  return normalizeVerificationBadgeType(badgeType) === 'team'
    ? 'Verified business, brand, organisation or entity'
    : 'Verified account';
}

function appendVerificationBadge(node, isVerified, badgeType = 'standard') {
  if (!node || !isVerified) return null;
  const normalizedType = normalizeVerificationBadgeType(badgeType);
  const badge = createVerificationBadge(verificationBadgeLabel(normalizedType), normalizedType);
  node.append(badge);
  return badge;
}

function inlineVerifiedNameNode(displayName, isVerified, badgeType = 'standard') {
  const wrap = document.createElement('span');
  wrap.className = 'inline-verified-name';
  wrap.append(document.createTextNode(displayName));
  appendVerificationBadge(wrap, isVerified, badgeType);
  return wrap;
}

function setInlineVerifiedName(node, displayName, profile = {}) {
  if (!node) return;
  node.replaceChildren(inlineVerifiedNameNode(
    displayName,
    Boolean(profile?.is_verified),
    profile?.verification_badge_type,
  ));
}

function verifiedNameNode(displayName, isVerified, badgeType = 'standard') {
  const wrap = document.createElement('span');
  wrap.className = 'verified-name';

  const name = document.createElement('strong');
  name.textContent = displayName;
  wrap.append(name);

  appendVerificationBadge(wrap, isVerified, badgeType);
  return wrap;
}

function configureProfileVerificationBadge(profile, { owner = false } = {}) {
  const badge = byId('profile-verified-badge');
  const displayName = String(profile?.display_name || profile?.full_name || profile?.username || 'SautiLink member');
  const isVerified = Boolean(profile?.is_verified);
  badge.hidden = !isVerified;
  if (!isVerified) return;

  const badgeType = normalizeVerificationBadgeType(profile?.verification_badge_type);
  badge.dataset.profileName = displayName;
  badge.dataset.profileOwner = owner ? 'true' : 'false';
  applyVerificationBadgeAsset(badge, badgeType);
  badge.title = badgeType === 'team' ? 'Verified Profile' : 'Verified profile';
  badge.setAttribute('aria-label', `About ${displayName}'s verified profile`);
}

function openVerificationInfoDialog() {
  const source = byId('profile-verified-badge');
  if (!source || source.hidden) return;

  const dialog = byId('verification-info-dialog');
  const displayName = String(source.dataset.profileName || 'this account');
  const badgeType = normalizeVerificationBadgeType(source.dataset.verificationBadgeType);
  const owner = source.dataset.profileOwner === 'true';
  const team = badgeType === 'team';

  mountInlineVerificationSvg(byId('verification-info-badge-image'), badgeType);
  byId('verification-info-label').textContent = 'Verification';
  byId('verification-info-title').textContent = team ? 'Verified Profile' : 'Verified profile';
  byId('verification-team-wordmark').hidden = true;

  if (owner) {
    byId('verification-info-message').textContent = team
      ? 'This profile represents a business, brand, government body, organisation or other entity verified by SautiLink Corporation. Some profiles with this badge may represent team accounts that are part of the SautiLink Corporation brand. The orange checkmark confirms the account’s public identity; it does not by itself certify a Marketplace merchant. Verification may be removed if the account no longer meets our requirements or violates our rules or policies.'
      : 'This profile is verified. Verification may be removed at any time if you violate SautiLink rules or policies.';
  } else {
    byId('verification-info-message').textContent = team
      ? `This profile represents ${displayName}, a business, brand, government body, organisation or other entity verified by SautiLink Corporation. Some profiles with this badge may represent team accounts that are part of the SautiLink Corporation brand. The orange checkmark confirms the account’s public identity; Marketplace merchant certification is a separate review.`
      : `This profile was verified as belonging to ${displayName}.`;
  }

  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function closeVerificationInfoDialog() {
  const dialog = byId('verification-info-dialog');
  if (typeof dialog?.close === 'function' && dialog.open) dialog.close();
  else dialog?.removeAttribute('open');
}

new MutationObserver(() => {
  syncVerificationBadgeAssets();
  syncThemeControls();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});

document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
  button.addEventListener('click', toggleTheme);
});
syncThemeControls();

function setBusy(button, busy, label) {
  if (!button) return;
  const text = button.querySelector('span');
  if (!button.dataset.defaultLabel) button.dataset.defaultLabel = text?.textContent || button.textContent.trim();
  if (text) text.textContent = busy ? label : button.dataset.defaultLabel;
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
}

function showAuthResult(action, { error = '' } = {}) {
  const surface = byId('auth-result');
  const label = byId('auth-result-label');
  const title = byId('auth-result-title');
  const message = byId('auth-result-message');
  const key = error ? `error:${error}` : `success:${action}`;

  if (key === authResultKey && !surface.hidden) return;
  authResultKey = key;

  surface.classList.toggle('error', Boolean(error));
  if (error) {
    label.textContent = 'Account security';
    title.textContent = 'Verification could not be completed';
    message.textContent = error;
  } else {
    const copy = AUTH_RESULT_COPY[action];
    if (!copy) return;
    label.textContent = copy.label;
    title.textContent = copy.title;
    message.textContent = copy.message;
  }
  surface.hidden = false;
}

function showEmailChangeResult(user) {
  if (!user) {
    showAuthResult('email_change');
    return;
  }
  const pending = normalizeEmail(user.new_email || '');
  showAuthResult(pending ? 'email_change' : 'email_change_complete');
}

function cleanAuthReturnLocation() {
  const url = cleanedAuthReturnUrl(window.location.href);
  if (/^\/app\/auth\/confirm\/?$/.test(url.pathname)) url.pathname = '/home';
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState({}, document.title, next);
}

function syncAccountSecurityEmail() {
  const node = byId('account-email-current');
  node.textContent = currentAccountEmail || 'Account email unavailable';
  node.title = currentAccountEmail || '';
}

function emailOtpError(error) {
  const code = String(error?.code || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  if (
    code.includes('otp') ||
    message.includes('token has expired') ||
    message.includes('token is invalid') ||
    message.includes('invalid token') ||
    message.includes('otp')
  ) {
    return 'That verification code is incorrect or has expired. Check the latest email and try again.';
  }
  return friendlyAuthError(error);
}

function configureEmailOtpInputs() {
  document.querySelectorAll('[data-email-otp]').forEach((input) => {
    input.minLength = EMAIL_OTP_MIN_LENGTH;
    input.maxLength = EMAIL_OTP_MAX_LENGTH;
    input.setAttribute('pattern', `[0-9]{${EMAIL_OTP_MIN_LENGTH},${EMAIL_OTP_MAX_LENGTH}}`);
    input.addEventListener('input', () => {
      input.value = normalizeEmailOtp(input.value);
    });
  });
  byId('verify-code-hint').textContent = `Enter the ${EMAIL_OTP_LENGTH}-digit code from your SautiLink email.`;
  byId('passwordless-code-hint').textContent = `Enter the ${EMAIL_OTP_LENGTH}-digit code from your SautiLink email.`;
  byId('reauth-code-hint').textContent = `Enter the ${EMAIL_OTP_LENGTH}-digit code sent to your account email.`;
}

async function resolveTokenHashReturn() {
  if (!INITIAL_AUTH_RETURN.tokenHash) return false;
  if (!TOKEN_HASH_EMAIL_TYPES.has(INITIAL_AUTH_RETURN.type)) {
    showAuthResult('', { error: 'This SautiLink verification link is not valid for a supported account action.' });
    cleanAuthReturnLocation();
    showSignedOut('login');
    return true;
  }

  resolvingAuthTokenHash = true;
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: INITIAL_AUTH_RETURN.tokenHash,
      type: INITIAL_AUTH_RETURN.type,
    });
    if (error) {
      showAuthResult('', { error: 'This verification link is invalid or has expired. Request a fresh SautiLink email and try again.' });
      cleanAuthReturnLocation();
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) await loadMember(session.user);
      else showSignedOut('login');
      return true;
    }

    const action = INITIAL_AUTH_RETURN.action || actionFromRedirect('', INITIAL_AUTH_RETURN.type);
    if (action === 'recovery') {
      recoverySession = true;
      showAuthResult('recovery');
      cleanAuthReturnLocation();
      showAuthPanel('password');
      return true;
    }

    if (action === 'email_change') showEmailChangeResult(data.user);
    else if (action) showAuthResult(action);
    cleanAuthReturnLocation();
    if (data.user) await loadMember(data.user);
    else await applyLocationRoute();
    return true;
  } finally {
    resolvingAuthTokenHash = false;
  }
}

function showAuthPanel(name) {
  document.body.classList.add('auth-entry');
  resetVerificationRemovalControl();
  document.body.dataset.authMode = name;
  loadingView.hidden = true;
  memberView.hidden = true;
  authView.hidden = false;
  authTabs.hidden = !['login', 'signup'].includes(name);

  Object.entries(panels).forEach(([panelName, panel]) => {
    panel.hidden = panelName !== name;
  });

  document.querySelectorAll('[data-auth-mode]').forEach((button) => {
    if (button.getAttribute('role') !== 'tab') return;
    button.setAttribute('aria-selected', String(button.dataset.authMode === name));
  });
  document.body.classList.remove('app-booting');
}

function showSignedOut(mode = 'login') {
  musicComposer?.clear();
  memberSurfaceRetention.invalidate();
  void stopDmRealtime();
  void stopDmPeerActivityPresence();
  void stopMemberActivityPresence();
  setSignupPhoneChange('');
  currentMember = null;
  currentMemberId = '';
  if(typeof CustomEvent==='function')window.dispatchEvent?.(new CustomEvent('sautilink:member-account',{detail:{id:''}}));
  resetVerificationRemovalControl();
  currentAccountEmail = '';
  currentDeletionRequest = null;
  currentSettingsPreferences = null;
  currentExportRequest = null;
  privacyDownloadEnabled = false;
  if (byId('settings-export-download')) byId('settings-export-download').hidden = true;
  settingsRequest += 1;
  currentModerationRole = '';
  byId('moderation-nav-button').hidden = true;
  syncDeletionRequestUI(null);
  syncAccountSecurityEmail();
  railAccount.hidden = true;
  mobileSignoutButton.hidden = true;
  document.querySelector('.share-sauti-button').disabled = true;
  byId('sauti-body').disabled = true;
  byId('sauti-camera-add').disabled = true;
  byId('sauti-body').value = '';
  composerMedia.forEach((item) => { if (item.localUrl) URL.revokeObjectURL(item.localUrl); });
  composerMedia = [];
  composerDrafts = [];
  renderComposerMedia();
  byId('composer-drafts').hidden = true;
  byId('sauti-drafts-toggle').setAttribute('aria-expanded', 'false');
  renderComposerDrafts();
  updateComposerState({ persist: false });
  resetStreamState();
  profileImageCache.clear();profileImageVersions.clear();profileMediaRenderKey='';profileMediaLoadedKey='';
  notificationsRequest += 1;
  syncNotificationBadges(0);
  byId('notifications-list').replaceChildren();
  messagesRequest += 1;
  dmThreadSyncRequest += 1;
  activeConversation = null;
  syncMessageBadges(0);
  byId('messages-inbox-list').replaceChildren();
  disposeDmTimeline(byId('message-thread-feed'));
  byId('message-thread-feed').replaceChildren();
  byId('message-thread').hidden = true;
  byId('messages-inbox').hidden = false;
  circlesRequest += 1;
  activeCircle = null;
  resetCircleStreamView({ hide: true });
  byId('circles-list').replaceChildren();
  byId('circle-detail').hidden = true;
  byId('circle-members').hidden = true;
  byId('circle-route-state').hidden = true;
  showAuthPanel(mode);
}

function avatarLetter(value) {
  return Array.from(String(value || 'S').trim())[0]?.toUpperCase() || 'S';
}

function profileAvatarUrl(profile) {
  const username = String(profile?.username || '').trim();
  const avatarKey = String(profile?.avatar_key || '').trim();
  if (!username || (!avatarKey&&!profile?.has_avatar)) return '';
  const url = new URL(`/api/profile-media/${encodeURIComponent(username)}/avatar`, window.location.origin);
  if(avatarKey)url.searchParams.set('v', avatarKey);
  return `${url.pathname}${url.search}`;
}

function renderProfileAvatar(node, profile, fallbackName = '') {
  if (!node) return;
  const displayName = fallbackName || profile?.display_name || profile?.username || 'SautiLink member';
  const avatarSource = profileAvatarUrl(profile);
  const avatarIdentity=String(profile?.id||profile?.username||'')+':'+String(avatarSource||'')+':'+displayName;
  if(node.dataset.avatarSource===avatarIdentity&&node.childElementCount)return;
  node.dataset.avatarSource=avatarIdentity;
  node.classList.add('profile-avatar-host');
  const fallback = document.createElement('span');
  fallback.className = 'profile-avatar-fallback';
  fallback.textContent = avatarLetter(displayName);
  node.replaceChildren(fallback);
  node.classList.remove('has-profile-photo');
  node.setAttribute('aria-hidden', 'true');

  const source = profileAvatarUrl(profile);
  if (!source) return;

  const image = document.createElement('img');
  image.className = 'profile-avatar-photo';
  image.alt = '';
  image.decoding = 'async';
  image.loading = 'lazy';
  image.addEventListener('load', () => {
    if(node.dataset.avatarSource!==avatarIdentity)return;
    fallback.hidden = true;
    node.classList.add('has-profile-photo');
  }, { once: true });
  image.addEventListener('error', () => image.remove(), { once: true });
  void profileImageCache.get(profile.username,'avatar',profile.avatar_key||'').then(url=>{if(!url||node.dataset.avatarSource!==avatarIdentity)return;image.src=url;node.append(image);}).catch(()=>{});
}

function formatSautiTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = Date.now();
  const age = Math.max(0, now - date.getTime());
  const minutes = Math.floor(age / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

async function currentAuthorizationHeader() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.access_token) return {};
  return { Authorization: `Bearer ${session.access_token}` };
}


function composerMediaStatusLabel(item) {
  if (item.status === 'ready') return 'Ready';
  if (item.status === 'uploading') return `Uploading ${Math.round(item.progress || 0)}%`;
  if (item.status === 'finalizing') return 'Finalizing…';
  if (item.status === 'waiting') return 'Waiting for connection';
  if (item.status === 'error') return item.error || 'Upload blocked';
  return 'Preparing…';
}

async function fetchSautiMediaBlobUrl(id) {
  const headers = await currentAuthorizationHeader();
  const response = await fetch(`/api/sauti-media/${encodeURIComponent(id)}`, { headers });
  if (!response.ok) throw new Error('MEDIA_PREVIEW_FAILED');
  return URL.createObjectURL(await response.blob());
}

const COMPOSER_MEDIA_CACHE = 'sautilink-composer-media-v1';

function composerMediaCacheRequest(localId) {
  const member = encodeURIComponent(currentMemberId || 'signed-out');
  const item = encodeURIComponent(String(localId || 'media'));
  return new Request(`${window.location.origin}/__sautilink-local-media/${member}/${item}`);
}

async function cacheComposerMediaFile(item) {
  if (!item?.file || !item.localId || !('caches' in window)) return false;
  try {
    const cache = await window.caches.open(COMPOSER_MEDIA_CACHE);
    await cache.put(composerMediaCacheRequest(item.localId), new Response(item.file, {
      headers: { 'Content-Type': item.contentType || item.file.type || 'application/octet-stream' },
    }));
    item.cacheReady = true;
    persistComposerCurrent();
    return true;
  } catch {
    item.cacheReady = false;
    return false;
  }
}

async function readCachedComposerMediaFile(localId) {
  if (!localId || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(COMPOSER_MEDIA_CACHE);
    const response = await cache.match(composerMediaCacheRequest(localId));
    return response ? response.blob() : null;
  } catch {
    return null;
  }
}

async function removeCachedComposerMediaFile(localId) {
  if (!localId || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(COMPOSER_MEDIA_CACHE);
    await cache.delete(composerMediaCacheRequest(localId));
  } catch {
    // Browser-managed draft storage is best effort.
  }
}

function serializeComposerMedia() {
  return composerMedia
    .slice(0, 4)
    .map((item) => ({
      localId: item.localId,
      id: item.id || '',
      name: item.name || 'Media',
      mediaKind: item.mediaKind,
      contentType: item.contentType,
      size: item.size,
      width: item.width || null,
      height: item.height || null,
      durationMs: item.durationMs ?? null,
      altText: String(item.altText || '').slice(0, 1000),
      status: item.status === 'ready' && item.id ? 'ready' : 'waiting',
      cacheReady: Boolean(item.cacheReady),
    }));
}

async function hydrateCachedComposerMedia(item) {
  if (!item || item.status === 'ready' || item.file) return;
  const blob = await readCachedComposerMediaFile(item.localId);
  if (!blob) {
    item.status = 'error';
    item.error = 'Offline draft media expired. Add this file again.';
    item.cacheReady = false;
    renderComposerMedia();
    updateComposerState();
    return;
  }

  item.file = blob;
  item.contentType = item.contentType || blob.type;
  item.size = item.size || blob.size;
  item.cacheReady = true;
  if (item.localUrl) URL.revokeObjectURL(item.localUrl);
  item.localUrl = URL.createObjectURL(blob);
  item.status = 'waiting';
  item.error = '';
  renderComposerMedia();
  updateComposerState();
  if (navigator.onLine) void uploadComposerMedia(item.localId);
}

function restoreComposerMedia(items) {
  composerMedia.forEach((item) => {
    if (item.localUrl) URL.revokeObjectURL(item.localUrl);
  });
  composerMedia = Array.isArray(items)
    ? items.slice(0, 4).filter((item) => item?.id || item?.localId).map((item) => {
        const ready = item.status === 'ready' && Boolean(item.id);
        return {
          localId: String(item.localId || crypto.randomUUID()),
          id: String(item.id || ''),
          name: String(item.name || 'Media'),
          mediaKind: item.mediaKind === 'video' ? 'video' : 'image',
          contentType: String(item.contentType || ''),
          size: Number(item.size || 0),
          width: Number(item.width || 0) || null,
          height: Number(item.height || 0) || null,
          durationMs: item.durationMs == null ? null : Number(item.durationMs),
          altText: String(item.altText || '').slice(0, 1000),
          status: ready ? 'ready' : 'waiting',
          progress: ready ? 100 : 0,
          localUrl: '',
          file: null,
          cacheReady: Boolean(item.cacheReady),
          restored: true,
          error: '',
        };
      })
    : [];
  renderComposerMedia();
  composerMedia
    .filter((item) => item.status !== 'ready')
    .forEach((item) => void hydrateCachedComposerMedia(item));
}

async function ensureComposerMediaPreview(item, host) {
  if (!item || !host || item.localUrl || !item.id || host.composerPreviewPending?.item === item) return;
  const request = { item };
  host.composerPreviewPending = request;
  try {
    const url = await fetchSautiMediaBlobUrl(item.id);
    if (!composerMedia.includes(item) || item.localUrl) {
      URL.revokeObjectURL(url);
      return;
    }
    item.localUrl = url;
    if (host.isConnected) syncComposerMediaPreview(item, host);
  } catch {
    if (composerMedia.includes(item) && host.isConnected) host.textContent = 'Preview unavailable';
  } finally {
    if (host.composerPreviewPending === request) delete host.composerPreviewPending;
  }
}

function createComposerMediaPreview(item) {
  const visual = document.createElement(item.mediaKind === 'video' ? 'video' : 'img');
  visual.src = item.localUrl;
  if (item.mediaKind === 'video') {
    visual.controls = true;
    visual.muted = true;
    visual.playsInline = true;
    visual.preload = 'metadata';
    visual.setAttribute('aria-label', `Preview ${item.name || 'video'}`);
  } else visual.alt = item.altText || '';
  return visual;
}

function syncComposerMediaPreview(item, host) {
  if (item.localUrl) {
    const kind = item.mediaKind === 'video' ? 'video' : 'img';
    const current = host.querySelector(kind);
    if (current && host.dataset.previewUrl === item.localUrl) {
      if (kind === 'img' && current.alt !== (item.altText || '')) current.alt = item.altText || '';
      return;
    }
    host.querySelector('video')?.pause();
    host.dataset.previewUrl = item.localUrl;
    host.replaceChildren(createComposerMediaPreview(item));
  } else if (item.status === 'ready' && item.id) {
    if (host.composerPreviewPending?.item !== item) {
      host.textContent = 'Loading…';
      void ensureComposerMediaPreview(item, host);
    }
  } else {
    const text = item.mediaKind === 'video' ? 'Video' : 'Image';
    if (host.textContent !== text) host.textContent = text;
  }
}

function createComposerMediaRow(item) {
  const row = document.createElement('article');
  row.dataset.mediaLocalId = item.localId;
  const preview = document.createElement('div');
  preview.className = 'composer-media-preview';
  const copy = document.createElement('div');
  copy.className = 'composer-media-copy';
  const name = document.createElement('strong');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const alt = document.createElement('input');
  alt.type = 'text';
  alt.maxLength = 1000;
  alt.placeholder = 'Describe this media (alt text)';
  alt.hidden = true;
  alt.dataset.mediaAlt = item.localId;
  const progress = document.createElement('progress');
  progress.max = 100;
  copy.append(name, status, alt, progress);
  const actions = document.createElement('div');
  actions.className = 'composer-media-actions';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'text-action';
  retry.dataset.mediaRetry = item.localId;
  retry.textContent = 'Retry';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'text-action';
  remove.dataset.mediaRemove = item.localId;
  remove.textContent = 'Remove';
  actions.append(retry, remove);
  row.append(preview, copy, actions);
  return row;
}

function renderComposerMedia() {
  const panel = byId('sauti-media-queue');
  const list = byId('sauti-media-list');
  const count = byId('sauti-media-count');
  if (!panel || !list || !count) return;

  panel.hidden = composerMedia.length === 0;
  count.textContent = `${composerMedia.length} / 4`;
  const existing = new Map([...list.children].map((row) => [row.dataset.mediaLocalId, row]));
  composerMedia.forEach((item, index) => {
    const row = existing.get(item.localId) || createComposerMediaRow(item);
    existing.delete(item.localId);
    const className = `composer-media-item ${item.status}`;
    if (row.className !== className) row.className = className;
    syncComposerMediaPreview(item, row.querySelector('.composer-media-preview'));
    const copy = row.querySelector('.composer-media-copy');
    const name = copy.querySelector('strong');
    const status = copy.querySelector('span');
    if (name.textContent !== (item.name || 'Media')) name.textContent = item.name || 'Media';
    const label = composerMediaStatusLabel(item);
    if (status.textContent !== label) status.textContent = label;
    const alt = copy.querySelector('input');
    if (document.activeElement !== alt && alt.value !== (item.altText || '')) alt.value = item.altText || '';
    alt.setAttribute('aria-label', `Alternative text for ${item.name || 'media'}`);
    const progress = copy.querySelector('progress');
    progress.hidden = item.status !== 'uploading';
    progress.value = Math.max(0, Math.min(100, item.progress || 0));
    progress.setAttribute('aria-label', `Upload progress for ${item.name || 'media'}`);
    row.querySelector('[data-media-retry]').hidden = !(item.status === 'error' || (item.status === 'waiting' && navigator.onLine));
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
  });
  for (const row of existing.values()) { row.querySelector('video')?.pause(); row.remove(); }

  const add = byId('sauti-media-add');
  if (add) add.disabled = !currentMember || composerMedia.length >= 4;
}

function uploadWithProgress(url, file, token, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Authorization', token);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.responseType = 'json';
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress((event.loaded / event.total) * 100);
    });
    xhr.addEventListener('load', () => {
      const payload = xhr.response || (() => {
        try { return JSON.parse(xhr.responseText || 'null'); } catch { return null; }
      })();
      if (xhr.status >= 200 && xhr.status < 300 && payload?.ok !== false) resolve(payload);
      else reject(new Error(payload?.error?.message || 'Media upload failed.'));
    });
    xhr.addEventListener('error', () => reject(new Error('Network error while uploading media.')));
    xhr.addEventListener('abort', () => reject(new Error('Media upload was cancelled.')));
    xhr.send(file);
  });
}

async function removeRemoteComposerMedia(id) {
  if (!id) return;
  try {
    const headers = await currentAuthorizationHeader();
    if (!headers.Authorization) return;
    await fetch(`/api/sauti-media/${encodeURIComponent(id)}`, { method: 'DELETE', headers });
  } catch {
    // Stale unattached objects are also bounded by the server cleanup contract.
  }
}

async function removeComposerMedia(localId, { remote = true } = {}) {
  const item = composerMedia.find((entry) => entry.localId === localId);
  if (!item) return;
  composerMedia = composerMedia.filter((entry) => entry.localId !== localId);
  if (item.localUrl) URL.revokeObjectURL(item.localUrl);
  await removeCachedComposerMediaFile(item.localId);
  renderComposerMedia();
  updateComposerState();
  if (remote && item.id) await removeRemoteComposerMedia(item.id);
}

async function uploadComposerMedia(localId) {
  const item = composerMedia.find((entry) => entry.localId === localId);
  if (!item || !item.file) return;
  const ownerId = currentMemberId;
  if (!navigator.onLine) {
    item.status = 'waiting';
    renderComposerMedia();
    updateComposerState();
    return;
  }

  item.status = 'preparing';
  item.error = '';
  item.progress = 0;
  renderComposerMedia();
  updateComposerState();

  try {
    const headers = await currentAuthorizationHeader();
    if (!headers.Authorization) throw new Error('Sign in again before uploading media.');

    if (item.id) await removeRemoteComposerMedia(item.id);
    item.id = '';

    const begin = await fetch('/api/sauti-media/begin', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content_type: item.contentType, size_bytes: item.size }),
    });
    const beginPayload = await begin.json().catch(() => null);
    if (!begin.ok || beginPayload?.ok === false) throw new Error(beginPayload?.error?.message || 'Media upload could not start.');

    item.id = beginPayload.data.id;
    item.status = 'uploading';
    renderComposerMedia();

    await uploadPostMedia(beginPayload.data, item.file, async () => (await currentAuthorizationHeader()).Authorization, (value) => {
      item.progress = value;
      const progress = document.querySelector(`[data-media-local-id="${item.localId}"] progress`);
      if (progress) progress.value = value;
      const status = document.querySelector(`[data-media-local-id="${item.localId}"] .composer-media-copy span`);
      if (status) status.textContent = composerMediaStatusLabel(item);
    }, uploadWithProgress, () => currentMemberId === ownerId && composerMedia.includes(item));

    item.status = 'finalizing';
    item.progress = 100;
    renderComposerMedia();

    const finalize = await fetch(beginPayload.data.finalize_url, { method: 'POST', headers });
    const finalPayload = await finalize.json().catch(() => null);
    if (!finalize.ok || finalPayload?.ok === false) throw new Error(finalPayload?.error?.message || 'Media could not be finalized.');

    item.mediaKind = finalPayload.data.media_kind || item.mediaKind;
    item.width = finalPayload.data.width || null;
    item.height = finalPayload.data.height || null;
    item.durationMs = finalPayload.data.duration_ms ?? null;
    item.status = 'ready';
    item.progress = 100;
    item.file = null;
    item.cacheReady = false;
    await removeCachedComposerMediaFile(item.localId);
    renderComposerMedia();
    updateComposerState();
  } catch (error) {
    item.status = navigator.onLine ? 'error' : 'waiting';
    item.error = error?.message || 'Upload blocked';
    renderComposerMedia();
    updateComposerState();
  }
}

async function addComposerFiles(files) {
  const preparingMemberId = currentMemberId;
  let selected;
  try { selected = await preparePostComposerFiles(Array.from(files || [])); }
  catch (error) { showToast(error?.message || 'The selected media could not be prepared.', 'error'); return; }
  if (!preparingMemberId || currentMemberId !== preparingMemberId) return;
  if (!selected.length) return;
  const openSlots = Math.max(0, 4 - composerMedia.length);
  if (!openSlots) {
    showToast('A post can include up to four media items.', 'error');
    return;
  }

  selected.slice(0, openSlots).forEach((file) => {
    const type = String(file.type || '').toLowerCase();
    const image = ['image/jpeg', 'image/png', 'image/webp'].includes(type);
    const video = type === 'video/mp4';
    const limit = image ? 5 * 1024 * 1024 : 250 * 1024 * 1024;
    if ((!image && !video) || file.size < 1 || file.size > limit) {
      showToast(image ? 'Images must be 5 MiB or smaller.' : video ? 'Videos must be 250 MiB or smaller.' : 'Use JPEG, PNG, WebP or MP4 media.', 'error');
      return;
    }

    const item = {
      localId: crypto.randomUUID(),
      id: '',
      file,
      name: file.name || (video ? 'Video' : 'Image'),
      mediaKind: video ? 'video' : 'image',
      contentType: type,
      size: file.size,
      width: null,
      height: null,
      durationMs: null,
      altText: '',
      status: navigator.onLine ? 'preparing' : 'waiting',
      progress: 0,
      localUrl: URL.createObjectURL(file),
      error: '',
    };
    item.cacheReady = false;
    composerMedia.push(item);
    void (async () => {
      const cached = await cacheComposerMediaFile(item);
      if (!cached && !navigator.onLine) {
        item.status = 'error';
        item.error = 'This browser could not retain the file for offline upload.';
        renderComposerMedia();
        updateComposerState();
        return;
      }
      if (navigator.onLine) void uploadComposerMedia(item.localId);
      else {
        item.status = 'waiting';
        renderComposerMedia();
        updateComposerState();
      }
    })();
  });

  renderComposerMedia();
  updateComposerState();
  if (selected.length > openSlots) showToast('Only the first available media slots were added.', 'error');
}

function resumeWaitingComposerMedia() {
  composerMedia
    .filter((item) => item.status === 'waiting' && item.file)
    .forEach((item) => void uploadComposerMedia(item.localId));
}

async function loadSautiMediaRows(postId) {
  try{return (await window.SautiLinkPostMedia.metadata([postId])).get(postId)||[];}catch{return [];}
}

function pauseHomeFeedVideos() {
  homeVideoVisibility.forEach((_ratio, video) => video.pause());
}

function canPlayHomeFeedVideos(video = null) {
  const post=readConversationRoute();
  const route=/^\/(?:home|app|discover|saved|u\/[a-z0-9._]+|rooms(?:\/[^/]+)?)\/?$/.test(window.location.pathname)
    || (post?.viewPost===true&&!post.invalid);
  const surface=!streamSurface.hidden||['profile-surface','discover-surface','saved-surface','circles-surface','post-surface'].some(id=>document.getElementById?.(id)?.hidden===false);
  return route&&surface&&document.visibilityState !== 'hidden' && !memberView.hidden
    && (!video||!video.closest?.('[hidden]'))
    && !document.body.classList.contains('profile-editor-open')
    && !document.querySelector('dialog[open]')
    && !document.documentElement.classList.contains('sauti-short-videos-open');
}

async function playHomeFeedVideo(video) {
  if (!canPlayHomeFeedVideos(video) || !getVideoAutoplayPreference() || video.dataset.sautiUserPaused === 'true'||video.closest?.('[hidden]')) return;
  applyHomeVideoAudio(video);
  try {
    await video.play();
    if (!canPlayHomeFeedVideos(video) || !getVideoAutoplayPreference()) video.pause();
  } catch {
    if (!canPlayHomeFeedVideos(video) || !getVideoAutoplayPreference()) return;
    if (video.muted || video.dataset.sautiAudioPreference === 'muted') return;
    video.muted = true;
    video.defaultMuted = true;
    video.dataset.autoplayMutedFallback = 'true';
    await video.play().catch(() => {
      // Playback can still be declined by browser or device preferences.
    });
    if (!canPlayHomeFeedVideos(video) || !getVideoAutoplayPreference()) video.pause();
  }
}

function syncHomeFeedVideoPlayback() {
  if (!canPlayHomeFeedVideos()) {
    pauseHomeFeedVideos();
    return;
  }
  if (!getVideoAutoplayPreference()) {
    homeVideoVisibility.forEach((ratio, video) => {
      if (!video.isConnected) {
        homeVideoObserver?.unobserve(video);
        homeVideoVisibility.delete(video);
      } else if (ratio < HOME_VIDEO_PAUSE_THRESHOLD||video.closest?.('[hidden]')) {
        video.pause();
      }
    });
    return;
  }

  let activeVideo = null;
  let activeRatio = HOME_VIDEO_VISIBILITY_THRESHOLD;
  homeVideoVisibility.forEach((ratio, video) => {
    if (!video.isConnected) {
      homeVideoObserver?.unobserve(video);
      homeVideoVisibility.delete(video);
      return;
    }
    if(video.closest?.('[hidden]')){video.pause();return;}
    if (ratio >= activeRatio) {
      activeVideo = video;
      activeRatio = ratio;
    }
  });

  homeVideoVisibility.forEach((_ratio, video) => {
    if (video !== activeVideo) video.pause();
  });
  if (activeVideo) void playHomeFeedVideo(activeVideo);
}

function ensureHomeVideoObserver() {
  if (homeVideoObserver || typeof IntersectionObserver !== 'function') return homeVideoObserver;
  homeVideoObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      homeVideoVisibility.set(entry.target, entry.isIntersecting ? entry.intersectionRatio : 0);
    });
    syncHomeFeedVideoPlayback();
  }, { threshold: [0, HOME_VIDEO_PAUSE_THRESHOLD, 0.35, HOME_VIDEO_VISIBILITY_THRESHOLD, 0.85] });
  return homeVideoObserver;
}

function observeHomeFeedVideo(video, gallery) {
  if (!gallery.closest('#member-view')) return;
  video.dataset.homeAutoplayVideo = '';
  applyHomeVideoAudio(video);
  video.playsInline = true;
  video.loop = true;
  video.addEventListener('play', () => {
    if (!canPlayHomeFeedVideos(video)) video.pause();
  });
  homeVideoVisibility.set(video, 0);
  const observer = ensureHomeVideoObserver();
  if (observer) observer.observe(video);
  else void playHomeFeedVideo(video);
}

function clearHomeFeedMediaState() {
  homeMediaOpenTimers.forEach((timer) => window.clearTimeout(timer));
  homeMediaOpenTimers.clear();
  homeDoubleTapState = { card: null, target: null, time: 0 };
  pauseHomeFeedVideos();
  homeVideoObserver?.disconnect();
  homeVideoObserver = null;
  homeVideoVisibility.clear();
  memberSurfaceRetention.invalidate('stream');
}

async function hydrateSautiMediaGallery(postId, gallery) {
  const rows = await loadSautiMediaRows(postId);
  if (!gallery.isConnected) return;

  const card = gallery.closest('.sauti-card');
  if (!rows.length) {
    card?.classList.remove('has-media');
    gallery.remove();
    return;
  }

  card?.classList.add('has-media');
  const caption = card?.querySelector('.sauti-caption');
  if (caption) caption.hidden = false;
  gallery.className = `sauti-media-gallery media-count-${rows.length}`;
  gallery.replaceChildren();
  rows.forEach((media) => window.SautiLinkVideoQuality?.registerMedia?.(media));

  if (rows.length === 1) {
    const width = Number(rows[0].width);
    const height = Number(rows[0].height);
    if (width > 0 && height > 0) {
      gallery.style.setProperty('--desktop-media-ratio', String(width / height));
      gallery.style.setProperty('--single-media-aspect-ratio', rows[0]?.media_kind === 'video'
        ? String(homeVideoAspect(width, height)) : `${width} / ${height}`);
    }
  }

  for (const media of rows) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sauti-media-tile';
    button.dataset.openMediaId = media.id;
    button.dataset.mediaKind = media.media_kind;
    button.dataset.mediaAlt = media.alt_text || '';
    button.setAttribute('aria-label', media.alt_text ? `Open media: ${media.alt_text}` : 'Open post media');

    let visual = null;
    try {
      const url = await fetchSautiMediaBlobUrl(media.id);
      button.dataset.mediaObjectUrl = url;
      visual = media.media_kind === 'video' ? document.createElement('video') : document.createElement('img');
      visual.src = url;
      if (visual instanceof HTMLVideoElement) {
        visual.muted = true;
        visual.defaultMuted = true;
        visual.dataset.sautiAudioPreference = 'muted';
        visual.volume = 1;
        visual.playsInline = true;
        visual.preload = 'metadata';
      } else {
        visual.alt = media.alt_text || '';
        visual.loading = 'lazy';
        visual.decoding = 'async';
      }
      button.append(visual);
    } catch {
      const unavailable = document.createElement('span');
      unavailable.textContent = 'Media unavailable';
      button.append(unavailable);
      button.disabled = true;
    }
    gallery.append(button);
    if (visual instanceof HTMLVideoElement) observeHomeFeedVideo(visual, gallery);
  }
}

function openSautiMediaViewer(button) {
  const dialog = byId('sauti-media-viewer');
  const content = byId('sauti-media-viewer-content');
  const url = button.dataset.mediaObjectUrl;
  if (!dialog || !content || !url) return;

  const visual = button.dataset.mediaKind === 'video' ? document.createElement('video') : document.createElement('img');
  visual.src = url;
  if (visual instanceof HTMLVideoElement) {
    visual.controls = true;
    visual.autoplay = false;
    visual.playsInline = true;
  } else {
    visual.alt = button.dataset.mediaAlt || '';
  }
  content.replaceChildren(visual);
  pauseHomeFeedVideos();
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function closeSautiMediaViewer() {
  const dialog = byId('sauti-media-viewer');
  byId('sauti-media-viewer-content')?.replaceChildren();
  if (typeof dialog?.close === 'function' && dialog.open) dialog.close();
  else dialog?.removeAttribute('open');
  syncHomeFeedVideoPlayback();
}

async function socialMutation(path, { method = 'POST', body } = {}) {
  const headers = await currentAuthorizationHeader();
  if (!headers.Authorization) throw new Error('Sign in again before using social interactions.');
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false) {
    throw new Error(payload?.error?.message || 'This social action could not be completed.');
  }
  return payload?.data || {};
}

async function safetyRequest(path, { method = 'GET', body } = {}) {
  const headers = await currentAuthorizationHeader();
  if (!headers.Authorization) throw new Error('Sign in again before using account safety controls.');
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false) {
    throw new Error(payload?.error?.message || 'This account safety action could not be completed.');
  }
  return payload?.data || {};
}

async function moderationRequest(path, { method = 'GET', body } = {}) {
  const headers = await currentAuthorizationHeader();
  if (!headers.Authorization) throw new Error('Sign in again before using moderation controls.');
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false) {
    throw new Error(payload?.error?.message || 'This moderation action could not be completed.');
  }
  return payload?.data || {};
}

async function settingsApiRequest(path, { method = 'GET', body } = {}) {
  const headers = await currentAuthorizationHeader();
  if (!headers.Authorization) {
    const error = new Error('Sign in again before using account controls.');
    error.code = 'AUTH_REQUIRED';
    throw error;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error?.message || 'This account control could not be completed.');
    error.code = String(payload?.error?.code || '');
    error.status = response.status;
    throw error;
  }
  return payload?.data || {};
}

function settingsMessage(message, type = 'success') {
  setMessage(byId('settings-message'), message, type);
}

function syncVerificationRequestStatus(profile, { loading = false } = {}) {
  syncVerificationRemovalControl(profile, { loading });
  const status = byId('settings-verification-status');
  const badge = byId('settings-verification-badge');
  const request = byId('settings-verification-request');
  const note = byId('settings-verification-note');
  if (!status || !badge || !request || !note) return;

  if (loading) {
    status.textContent = 'Checking…';
    badge.hidden = true;
    request.hidden = true;
    return;
  }

  const verified = profile?.is_verified === true;
  status.textContent = verified ? 'Verified' : 'Unverified';
  status.classList.toggle('verified', verified);
  badge.hidden = !verified;
  request.hidden = verified;
  note.textContent = verified
    ? 'Your account currently has an active SautiLink verification badge.'
    : 'You can request verification below. We respond within 14 calendar days.';
  if (verified) {currentVerificationCase=null;applyVerificationBadgeAsset(badge, profile?.verification_badge_type);}
  else if(!loading)void loadVerificationCaseStatus(profile);
}

function syncVerificationRemovalControl(profile = currentMember, { loading = false } = {}) {
  const control = byId('settings-verification-removal');
  const button = byId('settings-verification-remove');
  if (!control || !button) return;
  const eligible = !loading && Boolean(currentMemberId)
    && profile?.id === currentMemberId && profile?.is_verified === true
    && !memberView.hidden && !document.body.classList.contains('auth-entry');
  control.hidden = !eligible;
  button.disabled = !eligible || Boolean(verificationRemovalAction);
}

function resetVerificationRemovalControl() {
  verificationRemovalAction = null;
  verificationRemovalEpoch += 1;
  identityControlsRequest += 1;
  syncVerificationRemovalControl(null, { loading: true });
  byId('settings-verification-remove')?.removeAttribute('aria-busy');
}

async function refreshVerificationRemovalSurfaces(memberId) {
  if (currentMemberId !== memberId || currentMember?.id !== memberId) return;
  const refreshes = [];
  if (!streamSurface.hidden) refreshes.push(loadStream({ reset: true }));
  if (!notificationsSurface.hidden) refreshes.push(loadNotifications());
  if (!discoverSurface.hidden) refreshes.push(loadDiscover());
  if (!savedSurface.hidden) refreshes.push(loadSavedSauti());
  if (!conversationSurface.hidden && activeSautiConversation?.rootId) {
    refreshes.push(loadConversation(activeSautiConversation.rootId));
  }
  if (!circlesSurface.hidden && activeCircle?.circle?.id) {
    refreshes.push(loadCircleStream(activeCircle.circle.id));
  }
  await Promise.allSettled(refreshes);
}

async function removeOwnVerification() {
  const button = byId('settings-verification-remove');
  if (!button || verificationRemovalAction || !currentMemberId
    || currentMember?.id !== currentMemberId || currentMember?.is_verified !== true
    || memberView.hidden || settingsSurface.hidden || document.body.classList.contains('auth-entry')) return;
  const action = { memberId: currentMemberId };
  verificationRemovalAction = action;
  syncVerificationRemovalControl(currentMember);
  try {
    const accepted = await window.SautiMemberDialogs.confirm(
      'Your verification checkmark will be removed from your account. Your username will follow the normal change limits. To become verified again, you must submit a new application and complete every verification step again. Being verified before does not guarantee approval of a future application. This removal cannot be undone.',
      { title: 'Remove verification?', confirmLabel: 'Remove verification', cancelLabel: 'Keep verification', tone: 'destructive', icon: 'id-verified' },
    );
    if (!accepted || verificationRemovalAction !== action || currentMemberId !== action.memberId
      || currentMember?.id !== action.memberId || currentMember?.is_verified !== true
      || memberView.hidden || settingsSurface.hidden || document.body.classList.contains('auth-entry')) return;
    button.setAttribute('aria-busy', 'true');
    const data = await settingsApiRequest('/api/account/verification/remove', {
      method: 'POST',
      body: { request_id: crypto.randomUUID(), confirmation: 'remove-verification-v1' },
    });
    if (verificationRemovalAction !== action || currentMemberId !== action.memberId || currentMember?.id !== action.memberId) return;
    if (!['removed', 'already_removed'].includes(data.status) || data.user_id !== action.memberId
      || data.profile?.id !== action.memberId || data.profile?.is_verified !== false
      || data.profile?.verification_badge_type !== 'standard' || data.username_unlocked !== true) {
      throw new Error('Verification removal could not be confirmed. Refresh your settings before trying again.');
    }
    verificationRemovalEpoch += 1;
    identityControlsRequest += 1;
    currentMember = { ...currentMember, ...data.profile };
    document.dispatchEvent(new CustomEvent('sautilink:verification-removed', {
      detail: { userId: action.memberId, username: data.profile.username },
    }));
    syncVerificationRequestStatus(currentMember);
    syncMemberIdentityVisuals();
    settingsMessage('Verification removed. Normal username change limits apply. To get verified again, submit a new application and complete the full review process; approval is not guaranteed.', 'success');
    await loadIdentityControls();
    if (verificationRemovalAction !== action || currentMemberId !== action.memberId || currentMember?.id !== action.memberId) return;
    await refreshVerificationRemovalSurfaces(action.memberId);
  } catch (error) {
    if (error?.name !== 'AbortError' && verificationRemovalAction === action
      && currentMemberId === action.memberId && currentMember?.id === action.memberId) {
      settingsMessage(error?.message || 'Verification could not be removed. Please try again.', 'error');
    }
  } finally {
    if (verificationRemovalAction === action) {
      verificationRemovalAction = null;
      button.removeAttribute('aria-busy');
      syncVerificationRemovalControl(currentMember);
    }
  }
}

let currentVerificationCase = null;
let verificationCaseRequest = 0;

function normalizedVerificationCase(value) {
  if (!value || typeof value !== 'object') return null;
  const cooldownDays = Number(value.cooldown_days_remaining);
  return {
    ...value,
    status: String(value.status || value.case_status || '').trim().toLowerCase(),
    case_number: String(value.case_number || '').trim(),
    staff_message: String(value.staff_message || '').trim(),
    reapply_available_at: String(value.reapply_available_at || '').trim(),
    cooldown_days_remaining: Number.isFinite(cooldownDays) ? Math.max(0, Math.ceil(cooldownDays)) : 0,
    can_reapply: value.can_reapply === true,
  };
}

function verificationReapplyLocked(caseItem) {
  if (caseItem?.status !== 'rejected' || caseItem?.can_reapply === true) return false;
  const availableAt = Date.parse(caseItem?.reapply_available_at || '');
  if (Number.isFinite(availableAt)) return Date.now() < availableAt;
  return Number(caseItem?.cooldown_days_remaining || 0) > 0;
}

function verificationReapplyDate(caseItem) {
  const value = Date.parse(caseItem?.reapply_available_at || '');
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(value));
  } catch {
    return new Date(value).toISOString().slice(0, 10);
  }
}

function verificationCaseStatusCopy(caseItem) {
  const state = caseItem?.status || '';
  if (state === 'submitted') return 'Verification pending';
  if (state === 'reviewing') return 'Under review';
  if (state === 'action_required') return 'More information needed';
  if (state === 'rejected') return 'Not approved';
  if (state === 'approved') return 'Approved';
  return 'Unverified';
}

function verificationCaseNote(caseItem) {
  const state = caseItem?.status || '';
  const message = caseItem?.staff_message || '';
  const reference = caseItem?.case_number ? ' Reference: ' + caseItem.case_number + '.' : '';
  if (state === 'submitted') return "We've received your verification request." + reference + ' Due to request volume, reviews are usually completed within 14 days. Return to this Verification section to check your status, or watch your email for updates — including your spam folder.';
  if (state === 'reviewing') return 'Your verification request is being reviewed.' + reference + ' Most reviews are completed within 14 days. Return here for status updates and keep an eye on your email, including your spam folder.';
  if (state === 'action_required') return message
    ? 'More information is required: ' + message
    : 'More information is required before we can continue reviewing your request.';
  if (state === 'rejected') {
    const rejectedCopy = message
      ? 'Verification was not approved: ' + message
      : 'Your latest verification request was not approved.';
    if (verificationReapplyLocked(caseItem)) {
      const availableDate = verificationReapplyDate(caseItem);
      const days = Number(caseItem?.cooldown_days_remaining || 0);
      const remaining = days > 0 ? ' ' + days + ' day' + (days === 1 ? '' : 's') + ' remaining.' : '';
      return rejectedCopy + ' You can submit a new verification request after the 30-day reapplication period' + (availableDate ? ', on ' + availableDate : '') + '.' + remaining;
    }
    return rejectedCopy + ' The 30-day reapplication period has ended, so you can submit a new request with updated or stronger public evidence.';
  }
  if (state === 'approved') return message || 'Your verification request was approved. Your badge is being applied to your account.';
  return 'You can request verification below. Due to request volume, reviews are usually completed within 14 days.';
}

function renderVerificationCaseStatus(profile = currentMember, caseValue = currentVerificationCase) {
  syncVerificationRemovalControl(profile);
  const status = byId('settings-verification-status');
  const badge = byId('settings-verification-badge');
  const request = byId('settings-verification-request');
  const note = byId('settings-verification-note');
  if (!status || !badge || !request || !note) return;

  const verified = profile?.is_verified === true;
  const latestCase = normalizedVerificationCase(caseValue);
  // A past approval cannot restore a checkmark or prevent a new application.
  const caseItem = !verified && latestCase?.status === 'approved' ? null : latestCase;
  status.textContent = verified ? 'Verified' : verificationCaseStatusCopy(caseItem);
  status.classList.toggle('verified', verified);
  badge.hidden = !verified;
  if (verified) applyVerificationBadgeAsset(badge, profile?.verification_badge_type);

  request.disabled = false;
  request.removeAttribute('aria-disabled');
  request.removeAttribute('title');

  if (verified) {
    request.hidden = true;
    note.textContent = caseItem?.staff_message || 'Your account currently has an active SautiLink verification badge.';
    return;
  }

  request.hidden = false;
  request.textContent = 'Verification in the app';
  note.textContent = 'Since 28 December 2026, verification applications are available only in the official SautiLink app. ' + (caseItem ? verificationCaseNote(caseItem) : 'Download the app to apply.');
}

async function refreshVerifiedProfileFromCase(caseItem, { requestId = verificationCaseRequest, memberId = currentMemberId, removalEpoch = verificationRemovalEpoch } = {}) {
  if (caseItem?.status !== 'approved' || !memberId || currentMember?.id !== memberId) return null;
  const { data, error } = await supabase
    .from('social_profiles')
    .select('id, username, display_name, avatar_key, updated_at, is_verified, verification_badge_type')
    .eq('id', memberId)
    .maybeSingle();
  if (error || !data || data.id !== memberId || requestId !== verificationCaseRequest
    || currentMemberId !== memberId || currentMember?.id !== memberId || removalEpoch !== verificationRemovalEpoch) return null;
  currentMember = { ...currentMember, ...data };
  return currentMember;
}

async function loadVerificationCaseStatus(profile = currentMember) {
  if (!currentMemberId) return null;
  const memberId = currentMemberId;
  const removalEpoch = verificationRemovalEpoch;
  const requestId = ++verificationCaseRequest;
  if (profile?.is_verified === true) {
    currentVerificationCase = null;
    renderVerificationCaseStatus(profile, null);
    return null;
  }

  const { data, error } = await supabase.rpc('get_my_verification_case');
  if (requestId !== verificationCaseRequest || currentMemberId !== memberId
    || currentMember?.id !== memberId || removalEpoch !== verificationRemovalEpoch) return null;
  if (error) {
    renderVerificationCaseStatus(currentMember, currentVerificationCase);
    return null;
  }

  currentVerificationCase = normalizedVerificationCase(data);
  const refreshedProfile = await refreshVerifiedProfileFromCase(currentVerificationCase, { requestId, memberId, removalEpoch });
  if (requestId !== verificationCaseRequest || currentMemberId !== memberId
    || currentMember?.id !== memberId || removalEpoch !== verificationRemovalEpoch) return null;
  renderVerificationCaseStatus(refreshedProfile || currentMember, currentVerificationCase);
  return currentVerificationCase;
}



function openVerificationRequestDialog(){openAppOnlyFeature('Verification');}

function settingsPanel(section) {
  const panels=[...document.querySelectorAll('[data-settings-panel]')];
  panels.forEach(panel=>{panel.hidden=false;});
  const target=panels.find(panel=>panel.dataset.settingsPanel===section);
  if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
}

function messageBadgesEnabled() {
  return currentSettingsPreferences?.notify_messages !== false;
}

function activityStatusEnabled() {
  return currentSettingsPreferences?.activity_status === true;
}

function durableDmRealtimeActive() {
  return byId('messages-surface')?.dataset.realtimeTransport === 'durable-object';
}

function memberActivityTopic(memberId) {
  return `member-activity:${memberId}`;
}

function globalDmPresenceActive() {
  return Boolean(
    dmPeerActivityChannel
    && dmPeerActivityId
    && dmPeerActivityId === String(activeConversation?.peerId || '')
    && byId('messages-surface')?.dataset.globalPresenceTransport === 'supabase'
  );
}

function renderGlobalDmPeerActivity() {
  if (!activeConversation?.peerId) return false;
  if (!globalDmPresenceActive() && activityStatusEnabled() && dmPeerVisibility === 'unknown') return false;
  const activity = byId('message-thread-activity');
  const typing = byId('message-typing-status');
  if (!activity) return true;

  if (!activityStatusEnabled() || dmPeerVisibility !== 'visible') {
    const hidden = !activityStatusEnabled() || dmPeerVisibility === 'hidden';
    activity.textContent = hidden ? '🔒 Privacy Mode' : '';
    activity.hidden = !hidden; activity.dataset.state = 'privacy'; return true;
  }
  if (typing && !typing.hidden) {
    activity.textContent = 'Typing…';
    activity.hidden = false;
    activity.dataset.state = 'typing';
    return true;
  }

  if (dmPeerActivityOnline) {
    activity.textContent = 'Online';
    activity.hidden = false;
    activity.dataset.state = 'online';
  } else if (dmPeerActivityRecent) {
    activity.textContent = dmPeerLastSeen ? `Last seen ${new Date(dmPeerLastSeen).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}` : 'Offline';
    activity.hidden = false;
    activity.dataset.state = 'recent';
  } else {
    activity.textContent = 'Online';
    activity.hidden = true;
    delete activity.dataset.state;
  }
  return true;
}

window.__sautilinkRenderDmPeerActivity = renderGlobalDmPeerActivity;

async function touchMemberActivity() {
  if (!currentMemberId) return false;
  const { data, error } = await supabase.rpc('touch_member_activity_phase37');
  if (error) throw error;
  return data === true;
}

function scheduleMemberActivityHeartbeat() {
  window.clearTimeout(memberActivityHeartbeatTimer);
  memberActivityHeartbeatTimer = 0;
  if (
    !memberActivityRealtimeChannel
    || !currentMemberId
    || memberActivityMemberId !== currentMemberId
    || !activityStatusEnabled()
    || document.hidden
  ) return;

  memberActivityHeartbeatTimer = window.setTimeout(async () => {
    try {
      await touchMemberActivity();
    } catch {
      // The live Presence socket remains authoritative for Online state.
    }
    scheduleMemberActivityHeartbeat();
  }, MEMBER_ACTIVITY_HEARTBEAT_MS);
}

async function syncMemberActivityVisibility() {
  const channel = memberActivityRealtimeChannel;
  const memberId = memberActivityMemberId;
  if (!channel || !memberId || memberId !== currentMemberId || !activityStatusEnabled()) return;

  window.clearTimeout(memberActivityHeartbeatTimer);
  memberActivityHeartbeatTimer = 0;

  try {
    if (document.hidden) {
      await channel.untrack();
      return;
    }
    await channel.track({ member_id: memberId });
    await touchMemberActivity();
  } catch {
    // Presence/heartbeat is optional and must not interrupt normal app use.
  }
  scheduleMemberActivityHeartbeat();
}

async function stopMemberActivityPresence({ clearRecent = false } = {}) {
  window.clearTimeout(memberActivityHeartbeatTimer);
  memberActivityHeartbeatTimer = 0;
  const channel = memberActivityRealtimeChannel;
  memberActivityRealtimeChannel = null;
  memberActivityMemberId = '';

  if (channel) {
    try { await channel.untrack(); } catch {}
    try { await supabase.removeChannel(channel); } catch {}
  }

  if (clearRecent && currentMemberId) {
    try { await touchMemberActivity(); } catch {}
  }
}

async function syncMemberActivityPresence() {
  if (!currentMemberId || !currentSettingsPreferences) return;

  if (!activityStatusEnabled()) {
    await stopMemberActivityPresence({ clearRecent: true });
    return;
  }

  if (memberActivityRealtimeChannel && memberActivityMemberId === currentMemberId) {
    await syncMemberActivityVisibility();
    return;
  }

  await stopMemberActivityPresence();
  try {
    await supabase.realtime.setAuth();
    if (!currentMemberId || !activityStatusEnabled()) return;

    const memberId = currentMemberId;
    const channel = supabase.channel(memberActivityTopic(memberId), {
      config: {
        private: true,
        presence: { key: memberId },
      },
    });

    memberActivityRealtimeChannel = channel;
    memberActivityMemberId = memberId;

    channel.subscribe((status) => {
      if (channel !== memberActivityRealtimeChannel || memberId !== currentMemberId) return;
      if (status === 'SUBSCRIBED') {
        void syncMemberActivityVisibility();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        window.clearTimeout(memberActivityHeartbeatTimer);
        memberActivityHeartbeatTimer = 0;
      }
    });
  } catch {
    await stopMemberActivityPresence();
  }
}

async function refreshDmPeerRecentActivity(peerId = dmPeerActivityId) {
  if (!peerId || peerId !== String(activeConversation?.peerId || '') || !activityStatusEnabled()) return;
  const requestId = ++dmPeerActivityRequest;
  const { data, error } = await supabase.rpc('dm_peer_activity_native_v2', {
    p_peer_id: peerId,
  });
  if (
    requestId !== dmPeerActivityRequest
    || peerId !== dmPeerActivityId
    || peerId !== String(activeConversation?.peerId || '')
  ) return;

  dmPeerVisibility = !error && data?.visibility === 'visible' ? 'visible' : !error && data?.visibility === 'hidden' ? 'hidden' : 'unknown';
  dmPeerLastSeen = dmPeerVisibility === 'visible' && Number.isFinite(Date.parse(data.last_seen_at)) ? data.last_seen_at : null;
  dmPeerActivityRecent = Boolean(dmPeerLastSeen);
  renderGlobalDmPeerActivity();
}

function syncDmPeerGlobalPresence(channel = dmPeerActivityChannel) {
  if (!channel || channel !== dmPeerActivityChannel || dmPeerActivityId !== String(activeConversation?.peerId || '')) return;

  const state = channel.presenceState?.() || {};
  const peerId = dmPeerActivityId;
  const peerOnline = Object.values(state)
    .flatMap((entries) => Array.isArray(entries) ? entries : [])
    .some((entry) => String(entry?.member_id || '') === peerId);

  dmPeerActivityOnline = peerOnline;
  if (peerOnline) dmPeerActivityRecent = true;
  renderGlobalDmPeerActivity();
  if (!peerOnline) void refreshDmPeerRecentActivity(peerId);
}

async function stopDmPeerActivityPresence() {
  dmPeerActivityRequest += 1;
  const channel = dmPeerActivityChannel;
  dmPeerActivityChannel = null;
  dmPeerActivityId = '';
  dmPeerActivityOnline = false;
  dmPeerActivityRecent = false;
  dmPeerVisibility = 'unknown'; dmPeerLastSeen = null;
  const surface = byId('messages-surface');
  if (surface) delete surface.dataset.globalPresenceTransport;

  if (channel) {
    try { await supabase.removeChannel(channel); } catch {}
  }
}

async function startDmPeerActivityPresence(peerId = String(activeConversation?.peerId || '')) {
  const normalizedPeerId = String(peerId || '');
  if (
    !normalizedPeerId
    || normalizedPeerId !== String(activeConversation?.peerId || '')
    || !activityStatusEnabled()
    || activeConversation?.blockedByYou
  ) {
    await stopDmPeerActivityPresence();
    if (normalizedPeerId === String(activeConversation?.peerId || '') && !activityStatusEnabled()) {
      dmPeerVisibility = 'hidden'; renderGlobalDmPeerActivity();
    }
    return;
  }

  if (dmPeerActivityChannel && dmPeerActivityId === normalizedPeerId) {
    syncDmPeerGlobalPresence(dmPeerActivityChannel);
    return;
  }

  await stopDmPeerActivityPresence();
  try {
    await supabase.realtime.setAuth();
    if (
      normalizedPeerId !== String(activeConversation?.peerId || '')
      || !activityStatusEnabled()
      || activeConversation?.blockedByYou
    ) return;

    const channel = supabase.channel(memberActivityTopic(normalizedPeerId), {
      config: {
        private: true,
        presence: { key: currentMemberId },
      },
    });

    dmPeerActivityChannel = channel;
    dmPeerActivityId = normalizedPeerId;
    void refreshDmPeerRecentActivity(normalizedPeerId);

    channel
      .on('presence', { event: 'sync' }, () => syncDmPeerGlobalPresence(channel))
      .on('presence', { event: 'join' }, () => syncDmPeerGlobalPresence(channel))
      .on('presence', { event: 'leave' }, () => syncDmPeerGlobalPresence(channel))
      .subscribe((status) => {
        if (channel !== dmPeerActivityChannel || normalizedPeerId !== dmPeerActivityId) return;
        const surface = byId('messages-surface');
        if (status === 'SUBSCRIBED') {
          if (surface) surface.dataset.globalPresenceTransport = 'supabase';
          syncDmPeerGlobalPresence(channel);
          void refreshDmPeerRecentActivity(normalizedPeerId);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (surface) delete surface.dataset.globalPresenceTransport;
          dmPeerActivityOnline = false;
          dmPeerActivityRecent = false;
          dmPeerVisibility = 'unknown'; dmPeerLastSeen = null;
          void refreshDmPeerRecentActivity(normalizedPeerId);
          syncDmPresenceState();
        }
      });
  } catch {
    await stopDmPeerActivityPresence();
  }
}

function resetDmActivityUI() {
  if (renderGlobalDmPeerActivity()) return;
  const activity = byId('message-thread-activity');
  const typing = byId('message-typing-status');
  if (activity) {
    activity.hidden = true;
    activity.textContent = 'Online';
    delete activity.dataset.state;
  }
  if (typing) typing.hidden = true;
}

async function stopDmConversationRealtime() {
  window.clearTimeout(dmTypingStopTimer);
  dmTypingStopTimer = 0;

  const channel = dmConversationRealtimeChannel;
  const wasTyping = dmTypingSent;
  dmTypingSent = false;
  dmConversationRealtimeChannel = null;
  dmConversationRealtimeId = '';
  resetDmActivityUI();

  if (channel && wasTyping) {
    try {
      await channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { member_id: currentMemberId, typing: false },
      });
    } catch {
      // Transient typing state expires naturally when the channel closes.
    }
  }

  if (channel) {
    try {
      await supabase.removeChannel(channel);
    } catch {
      // Realtime cleanup is best effort; the client also tears channels down on disconnect.
    }
  }
}

async function stopDmRealtime() {
  dmThreadSyncRequest += 1;
  disposeDmTimeline(byId('message-thread-feed'));
  window.clearTimeout(dmRealtimeSyncTimer);
  dmRealtimeSyncTimer = 0;
  await stopDmConversationRealtime();

  const inboxChannel = dmInboxRealtimeChannel;
  dmInboxRealtimeChannel = null;
  if (inboxChannel) {
    try {
      await supabase.removeChannel(inboxChannel);
    } catch {
      // Signed-out cleanup is best effort.
    }
  }
}

async function fetchActiveConversationMessages(conversationId) {
  const { data, error } = await supabase
    .from('dm_messages')
    .select('id, conversation_id, sender_id, body, sent_at, deleted_at')
    .eq('conversation_id', conversationId)
    .order('sent_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data || []).reverse();
}

function dmCalendarKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dmDayLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dmCalendarKey(value) === dmCalendarKey(today)) return 'Today';
  if (dmCalendarKey(value) === dmCalendarKey(yesterday)) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function renderDmTimeline(feed, messages) {
  reconcileDmTimeline(feed, messages, {
    renderMessage: renderDirectMessage,
    dayKey: dmCalendarKey,
    dayLabel: dmDayLabel,
    formatTime: (value) => Number.isNaN(new Date(value).getTime()) ? null
      : new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)),
    contextKey: `${currentMemberId}:${activeConversation?.peer?.display_name || activeConversation?.peer?.username || ''}`,
  });
}

function scrollToDmMessage(feed, messageId = '') {
  const conversationId = activeConversation?.id;
  const requestId = messagesRequest;
  const move = () => {
    if (activeConversation?.id !== conversationId || requestId !== messagesRequest
      || messagesSurface.hidden || byId('message-thread').hidden || !feed.isConnected) return;
    const target = messageId
      ? [...feed.querySelectorAll('.dm-message[data-message-id]')]
        .find((card) => card.dataset.messageId === String(messageId))
      : null;
    if (target) {
      target.scrollIntoView({ block: 'center' });
      target.classList.add('dm-notification-target');
      window.setTimeout(() => target.classList.remove('dm-notification-target'), 4200);
    } else if (!messageId) {
      feed.scrollTop = feed.scrollHeight;
    }
  };
  requestAnimationFrame(() => requestAnimationFrame(move));
}

async function fetchDmNotificationWindow(conversationId, messageId) {
  const fields = 'id, conversation_id, sender_id, body, sent_at, deleted_at';
  const { data: target, error } = await supabase.from('dm_messages')
    .select(fields).eq('conversation_id', conversationId).eq('id', messageId).maybeSingle();
  if (error || !target) return null;
  const [before, after] = await Promise.all([
    supabase.from('dm_messages').select(fields).eq('conversation_id', conversationId)
      .lte('id', messageId).order('id', { ascending: false }).limit(50),
    supabase.from('dm_messages').select(fields).eq('conversation_id', conversationId)
      .gt('id', messageId).order('id', { ascending: true }).limit(50),
  ]);
  if (before.error || after.error) return [target];
  const unique = new Map([...(before.data || []), ...(after.data || [])]
    .map((message) => [String(message.id), message]));
  return [...unique.values()].sort((a, b) =>
    new Date(a.sent_at) - new Date(b.sent_at) || Number(BigInt(a.id) - BigInt(b.id)));
}

async function syncActiveMessageThreadRealtime({ markRead = true } = {}) {
  const conversationId = activeConversation?.id;
  if (!conversationId || !currentMemberId || messagesSurface.hidden
    || byId('message-thread').hidden || !byId('message-thread-loading').hidden) return;

  const requestId = ++dmThreadSyncRequest;
  const presentationRequest = messagesRequest;
  const memberId = currentMemberId;
  const feed = byId('message-thread-feed');
  const empty = byId('message-thread-empty');
  const messages = await fetchActiveConversationMessages(conversationId).catch(() => null);
  if (!messages || requestId !== dmThreadSyncRequest || presentationRequest !== messagesRequest
    || currentMemberId !== memberId || activeConversation?.id !== conversationId
    || messagesSurface.hidden || byId('message-thread').hidden || !byId('message-thread-loading').hidden) return;

  renderDmTimeline(feed, messages);
  empty.hidden = messages.length > 0;

  const canMarkRead = markRead
    && document.visibilityState !== 'hidden'
    && !messagesSurface.hidden
    && !byId('message-thread').hidden;
  if (canMarkRead) await markActiveConversationRead();
  if (requestId !== dmThreadSyncRequest || presentationRequest !== messagesRequest
    || currentMemberId !== memberId || activeConversation?.id !== conversationId) return;
  await renderPeerReadReceipt(conversationId, messages);
}

function queueDmRealtimeSync(conversationId, event = 'message_changed') {
  if (!currentMemberId || !conversationId) return;
  window.clearTimeout(dmRealtimeSyncTimer);
  dmRealtimeSyncTimer = window.setTimeout(async () => {
    dmRealtimeSyncTimer = 0;
    void refreshMessageBadge();

    if (activeConversation?.id === conversationId && !byId('message-thread').hidden) {
      await syncActiveMessageThreadRealtime({ markRead: event === 'message_changed' });
      return;
    }

    if (!messagesSurface.hidden && byId('messages-inbox').hidden === false) {
      await loadMessagesInbox();
    }
  }, 90);
}

async function ensureDmInboxRealtime() {
  if (!currentMemberId || dmInboxRealtimeChannel) return;
  try {
    await supabase.realtime.setAuth();
    if (!currentMemberId || dmInboxRealtimeChannel) return;

    const memberId = currentMemberId;
    const channel = supabase
      .channel(`dm-user:${memberId}`, { config: { private: true } })
      .on('broadcast', { event: 'message_changed' }, ({ payload }) => {
        if (currentMemberId !== memberId) return;
        queueDmRealtimeSync(String(payload?.conversation_id || ''), 'message_changed');
      })
      .on('broadcast', { event: 'conversation_state_changed' }, ({ payload }) => {
        if (currentMemberId !== memberId) return;
        queueDmRealtimeSync(String(payload?.conversation_id || ''), 'conversation_state_changed');
      })
      .on('broadcast', { event: 'read_state_changed' }, ({ payload }) => {
        if (currentMemberId !== memberId) return;
        queueDmRealtimeSync(String(payload?.conversation_id || ''), 'read_state_changed');
      })
      .subscribe((status) => {
        if (currentMemberId !== memberId) return;
        if (status === 'SUBSCRIBED') {
          void refreshMessageBadge();
          if (activeConversation?.id) {
            void syncActiveMessageThreadRealtime({ markRead: false });
          }
        }
      });

    dmInboxRealtimeChannel = channel;
  } catch {
    // Initial reads remain canonical when Realtime is temporarily unavailable.
  }
}

function syncDmPresenceState(channel = dmConversationRealtimeChannel) {
  if (globalDmPresenceActive()) {
    renderGlobalDmPeerActivity();
    return;
  }
  if (durableDmRealtimeActive()) return;
  const activity = byId('message-thread-activity');
  if (!activity || !channel || !activityStatusEnabled() || !activeConversation?.peerId) {
    resetDmActivityUI();
    return;
  }

  const peerId = activeConversation.peerId;
  const state = channel.presenceState?.() || {};
  const peerOnline = Object.values(state)
    .flatMap((entries) => Array.isArray(entries) ? entries : [])
    .some((entry) => String(entry?.member_id || '') === peerId);

  activity.textContent = 'Online';
  activity.hidden = !peerOnline;
}

async function broadcastDmTyping(typing = true) {
  const channel = dmConversationRealtimeChannel;
  if (!channel || !activeConversation?.id || !activityStatusEnabled() || activeConversation.blockedByYou) return;

  const next = Boolean(typing);
  if (next === dmTypingSent) {
    if (next) {
      window.clearTimeout(dmTypingStopTimer);
      dmTypingStopTimer = window.setTimeout(() => void broadcastDmTyping(false), 1400);
    }
    return;
  }

  dmTypingSent = next;
  try {
    await channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: {
        member_id: currentMemberId,
        typing: next,
      },
    });
  } catch {
    dmTypingSent = false;
  }

  window.clearTimeout(dmTypingStopTimer);
  dmTypingStopTimer = next
    ? window.setTimeout(() => void broadcastDmTyping(false), 1400)
    : 0;
}

async function startDmConversationRealtime(conversationId) {
  if (!conversationId || !currentMemberId || activeConversation?.id !== conversationId) return;

  if (!currentSettingsPreferences) {
    try {
      currentSettingsPreferences = await ensureSettingsPreferences();
    } catch {
      resetDmActivityUI();
      return;
    }
  }

  if (!activityStatusEnabled() || activeConversation?.blockedByYou) {
    await stopDmConversationRealtime();
    return;
  }

  if (dmConversationRealtimeChannel && dmConversationRealtimeId === conversationId) return;
  await stopDmConversationRealtime();
  if (!activeConversation || activeConversation.id !== conversationId || !activityStatusEnabled()) return;

  try {
    await supabase.realtime.setAuth();
    if (!activeConversation || activeConversation.id !== conversationId || !activityStatusEnabled()) return;

    const memberId = currentMemberId;
    const channel = supabase
      .channel(`dm:${conversationId}`, {
        config: {
          private: true,
          broadcast: { self: false },
          presence: { key: memberId },
        },
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (activeConversation?.id !== conversationId || !activityStatusEnabled() || durableDmRealtimeActive()) return;
        if (String(payload?.member_id || '') !== String(activeConversation.peerId || '')) return;
        const typing = byId('message-typing-status');
        const activity = byId('message-thread-activity');
        const peerTyping = payload?.typing === true;
        if (typing) typing.hidden = !peerTyping;
        if (activity && peerTyping) {
          activity.textContent = 'Typing…';
          activity.hidden = false;
          activity.dataset.state = 'typing';
        } else if (!peerTyping) {
          syncDmPresenceState(channel);
        }
      })
      .on('presence', { event: 'sync' }, () => syncDmPresenceState(channel))
      .on('presence', { event: 'join' }, () => syncDmPresenceState(channel))
      .on('presence', { event: 'leave' }, () => syncDmPresenceState(channel))
      .subscribe(async (status) => {
        if (activeConversation?.id !== conversationId || currentMemberId !== memberId) return;
        if (status === 'SUBSCRIBED') {
          try {
            await channel.track({
              member_id: memberId,
              online_at: new Date().toISOString(),
            });
          } catch {
            // Presence is optional and does not affect durable message delivery.
          }
          syncDmPresenceState(channel);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (!durableDmRealtimeActive()) resetDmActivityUI();
        }
      });

    dmConversationRealtimeChannel = channel;
    dmConversationRealtimeId = conversationId;
  } catch {
    resetDmActivityUI();
  }
}

function renderSettingsSafetyRows(kind, rows, profiles) {
  const list = byId(kind === 'block' ? 'settings-blocked-list' : 'settings-muted-list');
  const empty = byId(kind === 'block' ? 'settings-blocked-empty' : 'settings-muted-empty');
  list.replaceChildren();
  const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));

  (rows || []).forEach((row) => {
    const targetId = kind === 'block' ? row.blocked_id : row.muted_id;
    const profile = profileMap.get(targetId);
    const display = profile?.display_name || profile?.username || 'Unavailable account';
    const username = profile?.username ? `@${profile.username}` : `ID ${String(targetId || '').slice(0, 8)}…`;

    const item = document.createElement('article');
    item.className = 'settings-account-row';

    const avatar = document.createElement('span');
    renderProfileAvatar(avatar, profile, display);

    const copy = document.createElement('div');
    const strong = document.createElement('strong');
    setInlineVerifiedName(strong, display, profile);
    const small = document.createElement('small');
    small.textContent = username;
    copy.append(strong, small);

    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.settingsSafetyAction = kind === 'block' ? 'unblock' : 'unmute';
    button.dataset.targetId = targetId;
    button.textContent = kind === 'block' ? 'Unblock' : 'Unmute';

    item.append(avatar, copy, button);
    list.append(item);
  });

  empty.hidden = list.childElementCount > 0;
}

function renderSettingsExport(request, downloadEnabled = privacyDownloadEnabled) {
  privacyDownloadEnabled = downloadEnabled === true;
  currentExportRequest = request || null;
  const copy = byId('settings-export-copy');
  const requestButton = byId('settings-export-request');
  const cancelButton = byId('settings-export-cancel');
  const active = request && ['pending', 'processing', 'ready'].includes(request.status);

  requestButton.hidden = Boolean(active);
  cancelButton.hidden = !active;
  const downloadButton = byId('settings-export-download');
  if (downloadButton) downloadButton.hidden = !(privacyDownloadEnabled && request?.status === 'ready' && Date.parse(request.expires_at) > Date.now());

  if (!request) {
    copy.textContent = 'Request a private export of your SautiLink information.';
  } else if (request.status === 'pending') {
    copy.textContent = `Export requested ${formatSautiTime(request.requested_at)} ago. It is waiting for private processing.`;
  } else if (request.status === 'processing') {
    copy.textContent = 'Your private export is being prepared.';
  } else if (request.status === 'ready') {
    copy.textContent = request.expires_at
      ? `Your export is ready until ${new Date(request.expires_at).toLocaleString()}.`
      : 'Your export is ready. Secure download delivery will appear when the export processor is enabled.';
  } else if (request.status === 'cancelled') {
    copy.textContent = 'Your previous export request was cancelled.';
  } else {
    copy.textContent = 'Your previous export is no longer active.';
  }
}

function renderSettingsDeletion(request) {
  currentDeletionRequest = request || null;
  const copy = byId('settings-deletion-copy');
  const start = byId('settings-deletion-start');
  const cancel = byId('settings-deletion-cancel');
  const pending = request?.status === 'pending';

  start.hidden = pending || request?.status === 'completed';
  cancel.hidden = !pending;

  if (pending) {
    const deadline = request.scheduled_for ? new Date(request.scheduled_for).toLocaleString() : 'the end of the recovery window';
    copy.textContent = `Deletion requested. Your profile is hidden now; you can cancel until ${deadline} before final privileged processing.`;
  } else if (request?.status === 'cancelled') {
    copy.textContent = 'Your previous deletion request was cancelled. Your prior discoverability preference was restored.';
  } else if (request?.status === 'completed') {
    copy.textContent = 'This account deletion has completed.';
  } else {
    copy.textContent = 'A deletion request hides your profile immediately and enters a 14-day recovery window before final privileged processing.';
  }
}

async function ensureSettingsPreferences() {
  // The initializer only fills NULL; an explicit opt-out is never overwritten.
  if (currentMemberId) await supabase.rpc('social_initialize_following_post_alerts');
  let { data, error } = await supabase
    .from('social_member_preferences')
    .select('user_id,read_receipts,activity_status,notify_post_activity,notify_messages,notify_followers,notify_sautify,notify_following_posts,email_digest,updated_at')
    .eq('user_id', currentMemberId)
    .maybeSingle();

  if (!error && data) return data;
  if (error && String(error.code || '') !== 'PGRST116') throw error;

  const inserted = await supabase
    .from('social_member_preferences')
    .insert({ user_id: currentMemberId })
    .select('user_id,read_receipts,activity_status,notify_post_activity,notify_messages,notify_followers,notify_sautify,notify_following_posts,email_digest,updated_at')
    .single();
  if (inserted.error) throw inserted.error;
  return inserted.data;
}

async function loadSettings() {
  if (!currentMemberId) return;
  renderSettingsIdentity(currentMember,{avatar:renderProfileAvatar,
    badge:p=>createVerificationBadge(verificationBadgeLabel(p.verification_badge_type),p.verification_badge_type),
    email:currentAccountEmail,onOpen:()=>{showMemberSurface('profile');openProfileEditor();},onTheme:toggleTheme});
  const requestId = ++settingsRequest;
  settingsSurface.dataset.loading = 'true';
  byId('settings-loading').hidden = false;
  settingsMessage('', '');
  byId('settings-username').textContent = `@${currentMember?.username || 'username'}`;
  byId('settings-email').textContent = currentAccountEmail || 'Unavailable';
  byId('settings-email-verified').hidden = !currentAccountEmail;
  syncVerificationRequestStatus(null, { loading: true });

  try {
    const [
      profileResult,
      preferences,
      blockResult,
      muteResult,
      exportResult,
      deletionResult,
      authResult,
    ] = await Promise.all([
      supabase
        .from('social_profiles')
        .select('id,username,display_name,is_verified,verification_badge_type,is_discoverable,allow_external_indexing,dm_access')
        .eq('id', currentMemberId)
        .single(),
      ensureSettingsPreferences(),
      supabase.from('social_blocks').select('blocked_id,created_at').eq('blocker_id', currentMemberId).order('created_at', { ascending: false }),
      supabase.from('social_mutes').select('muted_id,created_at').eq('muter_id', currentMemberId).order('created_at', { ascending: false }),
      settingsApiRequest('/api/account/export'),
      settingsApiRequest('/api/safety/deletion-request'),
      supabase.auth.getUser(),
    ]);

    if (requestId !== settingsRequest) return;
    if (profileResult.error) throw profileResult.error;
    if (blockResult.error) throw blockResult.error;
    if (muteResult.error) throw muteResult.error;

    currentSettingsPreferences = preferences;
    void syncMemberActivityPresence();
    if (activeConversation?.peerId) void startDmPeerActivityPresence(activeConversation.peerId);
    currentMember = { ...currentMember, ...profileResult.data };
    syncVerificationRequestStatus(profileResult.data);

    byId('settings-discoverable').checked = Boolean(profileResult.data.is_discoverable);
    byId('settings-external-indexing').checked = Boolean(profileResult.data.allow_external_indexing);
    byId('settings-external-indexing').disabled = !profileResult.data.is_discoverable;
    byId('settings-read-receipts').checked = Boolean(preferences.read_receipts);
    byId('settings-activity-status').checked = Boolean(preferences.activity_status);
    byId('settings-dm-access').value = profileResult.data.dm_access || 'following';
    byId('settings-notify-post').checked = Boolean(preferences.notify_post_activity);
    byId('settings-notify-messages').checked = Boolean(preferences.notify_messages);
    byId('settings-notify-followers').checked = Boolean(preferences.notify_followers);
    byId('settings-notify-sautify').checked = Boolean(preferences.notify_sautify);
    byId('settings-notify-following-posts').checked = preferences.notify_following_posts === true;
    byId('settings-email-digest').value = preferences.email_digest || 'off';

    const user = authResult?.data?.user || null;
    byId('settings-current-session').textContent = user?.last_sign_in_at
      ? `Current sign-in: ${new Date(user.last_sign_in_at).toLocaleString()}.`
      : 'Current session active.';

    const blockedRows = blockResult.data || [];
    const mutedRows = muteResult.data || [];
    const targetIds = [...new Set([
      ...blockedRows.map((row) => row.blocked_id),
      ...mutedRows.map((row) => row.muted_id),
    ].filter(Boolean))];

    let profiles = [];
    if (targetIds.length) {
      const profileLookup = await supabase
        .from('social_profiles')
        .select('id,username,display_name,avatar_key,updated_at,is_verified,verification_badge_type')
        .in('id', targetIds);
      if (!profileLookup.error) profiles = profileLookup.data || [];
    }

    if (requestId !== settingsRequest) return;
    renderSettingsSafetyRows('block', blockedRows, profiles);
    renderSettingsSafetyRows('mute', mutedRows, profiles);
    renderSettingsExport(exportResult.request || null, exportResult.download_enabled === true);
    renderSettingsDeletion(deletionResult.request || null);
    syncMessageBadges(messageBadgesEnabled() ? messageUnreadCount : 0);
  } catch (error) {
    if (requestId !== settingsRequest) return;
    syncVerificationRequestStatus(currentMember);
    settingsMessage(error?.message || 'Settings could not be loaded.', 'error');
  } finally {
    if (requestId === settingsRequest) {
      delete settingsSurface.dataset.loading;
      byId('settings-loading').hidden = true;
    }
  }
}

async function saveProfileSetting(column, value) {
  const allowed = new Set(['is_discoverable', 'allow_external_indexing', 'dm_access']);
  if (!allowed.has(column) || !currentMemberId) return false;

  const { data, error } = await supabase
    .from('social_profiles')
    .update({ [column]: value })
    .eq('id', currentMemberId)
    .select('id,is_discoverable,allow_external_indexing,dm_access')
    .single();
  if (error) throw error;

  if (currentMember && column === 'is_discoverable') currentMember.is_discoverable = Boolean(value);
  return data;
}

async function savePreferenceSetting(column, value) {
  const allowed = new Set([
    'read_receipts',
    'activity_status',
    'notify_post_activity',
    'notify_messages',
    'notify_followers',
    'notify_sautify',
    'notify_following_posts',
    'email_digest',
  ]);
  if (!allowed.has(column) || !currentMemberId) return null;

  const { data, error } = await supabase
    .from('social_member_preferences')
    .update({ [column]: value })
    .eq('user_id', currentMemberId)
    .select('user_id,read_receipts,activity_status,notify_post_activity,notify_messages,notify_followers,notify_sautify,notify_following_posts,email_digest,updated_at')
    .single();
  if (error) throw error;
  currentSettingsPreferences = data;
  return data;
}

async function removeSettingsSafetyTarget(action, targetId, button) {
  if (!targetId || !currentMemberId) return;
  button.disabled = true;
  try {
    const table = action === 'unblock' ? 'social_blocks' : 'social_mutes';
    const ownerColumn = action === 'unblock' ? 'blocker_id' : 'muter_id';
    const targetColumn = action === 'unblock' ? 'blocked_id' : 'muted_id';
    const { error } = await supabase
      .from(table)
      .delete()
      .eq(ownerColumn, currentMemberId)
      .eq(targetColumn, targetId);
    if (error) throw error;
    showToast(action === 'unblock' ? 'Account unblocked.' : 'Account unmuted.');
    await loadSettings();
  } catch {
    button.disabled = false;
    showToast(action === 'unblock' ? 'This account could not be unblocked.' : 'This account could not be unmuted.', 'error');
  }
}

function closeSettingsDeleteDialog() {
  const dialog = byId('settings-delete-dialog');
  byId('settings-delete-form').reset();
  byId('settings-delete-confirm').disabled = true;
  setMessage(byId('settings-delete-message'), '', '');
  if (typeof dialog.close === 'function' && dialog.open) dialog.close();
  else dialog.removeAttribute('open');
}

function openSettingsDeleteDialog() {
  const dialog = byId('settings-delete-dialog');
  byId('settings-delete-confirmation').value = '';
  byId('settings-delete-confirm').disabled = true;
  setMessage(byId('settings-delete-message'), '', '');
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  byId('settings-delete-confirmation').focus();
}

function moderationRoleLabel(role = currentModerationRole) {
  if (role === 'senior_reviewer') return 'Senior reviewer';
  if (role === 'reviewer') return 'Reviewer';
  if (role === 'auditor') return 'Auditor';
  return 'No staff access';
}

async function syncModerationAccess() {
  const nav = byId('moderation-nav-button');
  currentModerationRole = '';
  nav.hidden = true;
  if (!currentMemberId) return '';

  try {
    const data = await moderationRequest('/api/moderation/session');
    currentModerationRole = data.role || '';
    nav.hidden = !currentModerationRole;
    byId('moderation-role').textContent = moderationRoleLabel();
    return currentModerationRole;
  } catch {
    byId('moderation-role').textContent = 'Access unavailable';
    return '';
  }
}

function moderationActionLabel(action) {
  const labels = {
    visibility_limited: 'Visibility limited',
    content_removed: 'Content removed',
    dismissed: 'Report dismissed',
    escalated: 'Escalated',
    appeal_upheld: 'Appeal upheld',
    appeal_reversed: 'Decision reversed',
  };
  return labels[action] || String(action || 'Moderation decision').replaceAll('_', ' ');
}

function appealStatusLabel(status) {
  const labels = {
    open: 'Awaiting review',
    reviewing: 'Under review',
    upheld: 'Upheld',
    reversed: 'Reversed',
  };
  return labels[status] || status || 'Unknown';
}

function openAppealDialog(action) {
  const dialog = byId('appeal-dialog');
  byId('appeal-action-id').value = String(action.id);
  byId('appeal-dialog-context').textContent =
    `${moderationActionLabel(action.action_type)} · ${action.target_type} · policy ${action.policy_version || 'safety-v1'}`;
  byId('appeal-reason').value = '';
  setMessage(byId('appeal-message'), '', '');
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  byId('appeal-reason').focus();
}

function closeAppealDialog() {
  const dialog = byId('appeal-dialog');
  byId('appeal-form').reset();
  setMessage(byId('appeal-message'), '', '');
  if (typeof dialog.close === 'function' && dialog.open) dialog.close();
  else dialog.removeAttribute('open');
}

function renderMemberAppeals(actions, appeals) {
  const list = byId('appeals-list');
  const empty = byId('appeals-empty');
  list.replaceChildren();
  const appealMap = new Map((appeals || []).map((appeal) => [String(appeal.action_id), appeal]));

  (actions || []).forEach((action) => {
    const appeal = appealMap.get(String(action.id));
    const card = document.createElement('article');
    card.className = 'appeal-card-live';

    const head = document.createElement('div');
    head.className = 'appeal-card-live-head';
    const title = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = moderationActionLabel(action.action_type);
    const meta = document.createElement('small');
    meta.textContent = `${action.target_type} · ${formatSautiTime(action.created_at)}`;
    title.append(label, meta);
    const state = document.createElement('span');
    state.className = `appeal-state ${appeal?.appeal_status || 'available'}`;
    state.textContent = appeal ? appealStatusLabel(appeal.appeal_status) : 'Appealable';
    head.append(title, state);

    const reason = document.createElement('p');
    reason.textContent = action.reason || 'SautiLink moderation decision.';

    const policy = document.createElement('small');
    policy.className = 'appeal-policy';
    policy.textContent = `Policy: ${action.policy_version || 'safety-v1'}`;

    card.append(head, reason, policy);

    if (appeal) {
      const appealCopy = document.createElement('div');
      appealCopy.className = 'appeal-existing';
      const ownReason = document.createElement('p');
      ownReason.textContent = `Your appeal: ${appeal.reason}`;
      appealCopy.append(ownReason);
      if (appeal.decision_reason) {
        const decision = document.createElement('p');
        decision.textContent = `Review decision: ${appeal.decision_reason}`;
        appealCopy.append(decision);
      }
      card.append(appealCopy);
    } else {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary-action';
      button.dataset.appealActionId = String(action.id);
      button.textContent = 'Appeal decision';
      card.append(button);
    }

    list.append(card);
  });

  empty.hidden = list.childElementCount > 0;
}

async function loadAppeals() {
  if (!currentMemberId) return;
  const requestId = ++appealsRequest;
  const loading = byId('appeals-loading');
  const errorState = byId('appeals-error');
  loading.hidden = false;
  errorState.hidden = true;
  byId('appeals-empty').hidden = true;
  byId('appeals-list').replaceChildren();

  try {
    const data = await moderationRequest('/api/appeals');
    if (requestId !== appealsRequest) return;
    renderMemberAppeals(data.actions || [], data.appeals || []);
  } catch {
    if (requestId !== appealsRequest) return;
    errorState.hidden = false;
  } finally {
    if (requestId === appealsRequest) loading.hidden = true;
  }
}

function moderationSnapshotText(snapshot = {}) {
  if (!snapshot || typeof snapshot !== 'object') return 'No captured context.';
  const main = snapshot.body || snapshot.bio || snapshot.display_name || snapshot.username || '';
  return String(main || 'Captured context is available for this target.');
}

function renderModerationReportDetail(report) {
  const detail = byId('moderation-report-detail');
  detail.replaceChildren();
  if (!report) {
    const label = document.createElement('p');
    label.className = 'section-label';
    label.textContent = 'Select a report';
    const title = document.createElement('h3');
    title.textContent = 'No case selected';
    detail.append(label, title);
    return;
  }

  const label = document.createElement('p');
  label.className = 'section-label';
  label.textContent = `Case #${report.id} · ${report.priority} priority`;
  const title = document.createElement('h3');
  title.textContent = `${report.reason} · ${report.target_type}`;
  const state = document.createElement('span');
  state.className = `moderation-case-state ${report.report_status}`;
  state.textContent = report.report_status;
  const context = document.createElement('p');
  context.className = 'moderation-context';
  context.textContent = moderationSnapshotText(report.context_snapshot);
  const details = document.createElement('p');
  details.className = 'moderation-reporter-context';
  details.textContent = report.details ? `Reporter context: ${report.details}` : 'No additional reporter context.';
  const meta = document.createElement('small');
  meta.textContent = `Opened ${formatSautiTime(report.created_at)} · policy ${report.policy_version || 'safety-v1'}`;

  detail.append(label, title, state, context, details, meta);

  if (!['reviewer', 'senior_reviewer'].includes(currentModerationRole) || ['resolved', 'dismissed'].includes(report.report_status)) return;

  const actions = document.createElement('div');
  actions.className = 'moderation-detail-actions';
  const claim = document.createElement('button');
  claim.type = 'button';
  claim.className = 'secondary-action';
  claim.dataset.claimReport = String(report.id);
  claim.textContent = report.assigned_to === currentMemberId ? 'Claimed by you' : 'Claim case';
  claim.disabled = report.assigned_to === currentMemberId;
  actions.append(claim);

  const reason = document.createElement('textarea');
  reason.className = 'moderation-decision-reason';
  reason.maxLength = 2000;
  reason.rows = 4;
  reason.placeholder = 'Decision reason required…';
  reason.dataset.reportDecisionReason = String(report.id);
  detail.append(actions, reason);

  const decisions = document.createElement('div');
  decisions.className = 'moderation-decision-buttons';
  const options = [
    ['dismissed', 'Dismiss'],
    ['visibility_limited', 'Limit visibility'],
    ['escalated', 'Escalate'],
  ];
  if (currentModerationRole === 'senior_reviewer') options.push(['content_removed', 'Remove content']);
  options.forEach(([action, copy]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = action === 'content_removed' ? 'secondary-action danger' : 'secondary-action';
    button.dataset.moderationDecision = action;
    button.dataset.reportId = String(report.id);
    button.textContent = copy;
    decisions.append(button);
  });
  detail.append(decisions);
}

function renderModerationReports() {
  const list = byId('moderation-report-list');
  list.replaceChildren();

  moderationReports.forEach((report) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `moderation-case-row${String(report.id) === String(selectedModerationReportId) ? ' selected' : ''}`;
    button.dataset.moderationReportId = String(report.id);
    const copy = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = `${report.reason} · ${report.target_type}`;
    const small = document.createElement('small');
    small.textContent = `#${report.id} · ${report.priority} · ${formatSautiTime(report.created_at)}`;
    copy.append(strong, small);
    const status = document.createElement('span');
    status.className = `moderation-case-state ${report.report_status}`;
    status.textContent = report.report_status;
    button.append(copy, status);
    list.append(button);
  });

  if (!moderationReports.length) {
    const empty = document.createElement('p');
    empty.className = 'moderation-list-empty';
    empty.textContent = 'No reports in this queue.';
    list.append(empty);
  }

  const selected = moderationReports.find((row) => String(row.id) === String(selectedModerationReportId)) || moderationReports[0] || null;
  selectedModerationReportId = selected ? String(selected.id) : '';
  renderModerationReportDetail(selected);
}

async function loadModerationReports() {
  if (!currentModerationRole) return;
  const status = byId('moderation-report-status').value || 'open';
  const data = await moderationRequest(`/api/moderation/reports?status=${encodeURIComponent(status)}&limit=50`);
  moderationReports = data.reports || [];
  renderModerationReports();
}

function renderModerationAppeals() {
  const list = byId('moderation-appeal-list');
  list.replaceChildren();
  const actionMap = new Map(moderationActions.map((action) => [String(action.id), action]));

  moderationAppeals.forEach((appeal) => {
    const action = actionMap.get(String(appeal.action_id));
    const card = document.createElement('article');
    card.className = 'moderation-appeal-row';
    const head = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `Appeal #${appeal.id} · ${moderationActionLabel(action?.action_type)}`;
    const state = document.createElement('span');
    state.className = `appeal-state ${appeal.appeal_status}`;
    state.textContent = appealStatusLabel(appeal.appeal_status);
    head.append(title, state);
    const reason = document.createElement('p');
    reason.textContent = appeal.reason;
    const meta = document.createElement('small');
    meta.textContent = `Member ${String(appeal.appellant_id).slice(0, 8)}… · ${formatSautiTime(appeal.created_at)}`;
    card.append(head, reason, meta);

    if (['reviewer', 'senior_reviewer'].includes(currentModerationRole) && ['open', 'reviewing'].includes(appeal.appeal_status)) {
      const actions = document.createElement('div');
      actions.className = 'moderation-appeal-actions';
      const claim = document.createElement('button');
      claim.type = 'button';
      claim.className = 'secondary-action';
      claim.dataset.claimAppeal = String(appeal.id);
      claim.textContent = appeal.assigned_to === currentMemberId ? 'Claimed by you' : 'Claim';
      claim.disabled = appeal.assigned_to === currentMemberId;
      actions.append(claim);

      if (currentModerationRole === 'senior_reviewer') {
        for (const [value, label] of [['appeal_upheld', 'Uphold'], ['appeal_reversed', 'Reverse']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'secondary-action';
          button.dataset.appealDecision = value;
          button.dataset.appealId = String(appeal.id);
          button.textContent = label;
          actions.append(button);
        }
      }
      card.append(actions);
    }
    list.append(card);
  });

  if (!moderationAppeals.length) {
    const empty = document.createElement('p');
    empty.className = 'moderation-list-empty';
    empty.textContent = 'No appeals in this queue.';
    list.append(empty);
  }
}

async function loadModerationAppeals() {
  if (!currentModerationRole) return;
  const status = byId('moderation-appeal-status').value || 'open';
  const data = await moderationRequest(`/api/moderation/appeals?status=${encodeURIComponent(status)}&limit=50`);
  moderationAppeals = data.appeals || [];
  moderationActions = data.actions || [];
  renderModerationAppeals();
}

async function loadModerationAudit() {
  const list = byId('moderation-audit-list');
  list.replaceChildren();
  if (!['senior_reviewer', 'auditor'].includes(currentModerationRole)) {
    const note = document.createElement('p');
    note.className = 'moderation-list-empty';
    note.textContent = 'Audit history requires Senior Reviewer or Auditor access.';
    list.append(note);
    return;
  }

  const data = await moderationRequest('/api/moderation/audit?limit=75');
  (data.audit || []).forEach((entry) => {
    const row = document.createElement('article');
    row.className = 'moderation-audit-row';
    const strong = document.createElement('strong');
    strong.textContent = String(entry.event_type || 'Moderation event').replaceAll('_', ' ');
    const meta = document.createElement('small');
    meta.textContent = `${entry.actor_role || 'system'} · ${formatSautiTime(entry.created_at)}`;
    const ref = document.createElement('span');
    ref.textContent = entry.report_id ? `Report #${entry.report_id}` : entry.appeal_id ? `Appeal #${entry.appeal_id}` : 'Moderation';
    row.append(strong, ref, meta);
    list.append(row);
  });
  if (!list.childElementCount) {
    const empty = document.createElement('p');
    empty.className = 'moderation-list-empty';
    empty.textContent = 'No audit events yet.';
    list.append(empty);
  }
}


function renderModerationIdentityRequests(rows) {
  const list = byId('moderation-identity-list');
  const empty = byId('moderation-identity-empty');
  list.replaceChildren();

  (rows || []).forEach((request) => {
    const card = document.createElement('article');
    card.className = 'moderation-identity-row';
    card.dataset.identityRequestId = request.id;

    const head = document.createElement('header');
    const title = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = `@${request.username || 'member'}`;
    const meta = document.createElement('small');
    meta.textContent = `${request.status} · requested ${formatSautiTime(request.requested_at)}`;
    title.append(strong, meta);

    const state = document.createElement('span');
    state.className = `moderation-case-state ${request.status}`;
    state.textContent = request.status;
    head.append(title, state);

    const change = document.createElement('p');
    change.className = 'moderation-identity-change';
    change.textContent = `${request.current_name} → ${request.requested_name}`;
    card.append(head, change);

    if (request.review_note) {
      const note = document.createElement('p');
      note.textContent = `Review note: ${request.review_note}`;
      card.append(note);
    }

    if (request.status === 'pending' && ['reviewer', 'senior_reviewer'].includes(currentModerationRole)) {
      const actions = document.createElement('div');
      actions.className = 'moderation-identity-actions';

      const approve = document.createElement('button');
      approve.type = 'button';
      approve.className = 'secondary-action';
      approve.dataset.identityDecision = 'approved';
      approve.dataset.identityRequestId = request.id;
      approve.textContent = 'Approve';

      const decline = document.createElement('button');
      decline.type = 'button';
      decline.className = 'secondary-action';
      decline.dataset.identityDecision = 'declined';
      decline.dataset.identityRequestId = request.id;
      decline.textContent = 'Decline';

      actions.append(approve, decline);
      card.append(actions);
    }

    list.append(card);
  });

  empty.hidden = list.childElementCount > 0;
}

async function loadModerationIdentityRequests() {
  if (!currentModerationRole) return;
  try {
    const data = await moderationRequest('/api/moderation/identity-requests');
    renderModerationIdentityRequests(data.requests || []);
  } catch (error) {
    byId('moderation-identity-list').replaceChildren();
    byId('moderation-identity-empty').hidden = false;
    byId('moderation-identity-empty').textContent = error?.message || 'Name change requests could not be loaded.';
  }
}

async function decideModerationIdentityRequest(requestId, decision) {
  const verb = decision === 'approved' ? 'approve' : 'decline';
  const note = window.prompt(`Optional review note to ${verb} this name change:`) ?? '';
  try {
    await moderationRequest(`/api/moderation/identity-requests/${encodeURIComponent(requestId)}/decision`, {
      method: 'POST',
      body: { decision, note: note.trim() },
    });
    showToast(decision === 'approved' ? 'Name change approved.' : 'Name change declined.');
    await loadModerationIdentityRequests();
  } catch (error) {
    showToast(error?.message || 'This name change request could not be decided.', 'error');
  }
}

async function loadModerationWorkspace() {
  if (!currentMemberId) return;
  const requestId = ++moderationRequestId;
  const loading = byId('moderation-loading');
  const errorState = byId('moderation-error');
  loading.hidden = false;
  errorState.hidden = true;

  try {
    if (!currentModerationRole) await syncModerationAccess();
    if (requestId !== moderationRequestId) return;
    if (!currentModerationRole) {
      byId('moderation-error-copy').textContent = 'This account does not have an active SautiLink moderation role.';
      errorState.hidden = false;
      return;
    }
    byId('moderation-role').textContent = moderationRoleLabel();
    const activeTab = byId('moderation-tabs').querySelector('[aria-selected="true"]')?.dataset.moderationTab || 'reports';
    if (activeTab === 'reports') await loadModerationReports();
    if (activeTab === 'appeals') await loadModerationAppeals();
    if (activeTab === 'identity') await loadModerationIdentityRequests();
    if (activeTab === 'audit') await loadModerationAudit();
  } catch (error) {
    if (requestId !== moderationRequestId) return;
    byId('moderation-error-copy').textContent = error?.message || 'Moderation data could not be loaded.';
    errorState.hidden = false;
  } finally {
    if (requestId === moderationRequestId) loading.hidden = true;
  }
}

async function claimModerationReport(reportId) {
  try {
    await moderationRequest(`/api/moderation/reports/${encodeURIComponent(reportId)}/claim`, { method: 'POST' });
    showToast(`Report #${reportId} claimed.`);
    await loadModerationReports();
  } catch (error) {
    showToast(error?.message || 'This report could not be claimed.', 'error');
  }
}

async function decideModerationReport(reportId, action) {
  const textarea = byId('moderation-report-detail').querySelector('[data-report-decision-reason]');
  const reason = String(textarea?.value || '').trim();
  if (!reason) return showToast('Add a decision reason first.', 'error');

  try {
    await moderationRequest(`/api/moderation/reports/${encodeURIComponent(reportId)}/decision`, {
      method: 'POST',
      body: {
        action,
        reason,
        policy_version: 'safety-v1',
        request_id: crypto.randomUUID(),
      },
    });
    showToast(`${moderationActionLabel(action)} saved.`);
    await Promise.all([loadModerationReports(), loadModerationAudit()]);
  } catch (error) {
    showToast(error?.message || 'This moderation decision could not be saved.', 'error');
  }
}

async function claimModerationAppeal(appealId) {
  try {
    await moderationRequest(`/api/moderation/appeals/${encodeURIComponent(appealId)}/claim`, { method: 'POST' });
    showToast(`Appeal #${appealId} claimed.`);
    await loadModerationAppeals();
  } catch (error) {
    showToast(error?.message || 'This appeal could not be claimed.', 'error');
  }
}

async function decideModerationAppeal(appealId, action) {
  const reason = window.prompt(action === 'appeal_reversed'
    ? 'Reason for reversing this moderation decision:'
    : 'Reason for upholding this moderation decision:');
  if (!reason?.trim()) return;

  try {
    await moderationRequest(`/api/moderation/appeals/${encodeURIComponent(appealId)}/decision`, {
      method: 'POST',
      body: {
        action,
        reason: reason.trim(),
        policy_version: 'safety-v1',
        request_id: crypto.randomUUID(),
      },
    });
    showToast(action === 'appeal_reversed' ? 'Appeal reversed; content restored where applicable.' : 'Appeal upheld.');
    await Promise.all([loadModerationAppeals(), loadModerationAudit()]);
  } catch (error) {
    showToast(error?.message || 'This appeal decision could not be saved.', 'error');
  }
}

function closeReportDialog() {
  const dialog = byId('report-dialog');
  reportTarget = null;
  byId('report-form').reset();
  byId('report-details-count').textContent = '0';
  setMessage(byId('report-message'), '', '');
  if (typeof dialog.close === 'function' && dialog.open) dialog.close();
  else dialog.removeAttribute('open');
}

function openReportDialog(targetType, targetId, label) {
  if (!currentMember || !targetId) return;
  reportTarget = { targetType, targetId };
  const dialog = byId('report-dialog');
  byId('report-target-label').textContent = label || 'Choose why you are reporting this item.';
  byId('report-form').reset();
  byId('report-details-count').textContent = '0';
  setMessage(byId('report-message'), '', '');
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  byId('report-reason').focus();
}

function syncDeletionRequestUI(request = currentDeletionRequest) {
  currentDeletionRequest = request || null;
  const statusNode = byId('account-deletion-status');
  const requestButton = byId('request-account-deletion');
  const cancelButton = byId('cancel-account-deletion');

  statusNode.className = 'deletion-status';

  if (!request) {
    statusNode.textContent = 'No deletion request';
    requestButton.hidden = false;
    requestButton.disabled = false;
    cancelButton.hidden = true;
    return;
  }

  statusNode.classList.add(request.status);
  if (request.status === 'pending') {
    statusNode.textContent = 'Deletion requested · profile hidden';
    requestButton.hidden = true;
    cancelButton.hidden = false;
    cancelButton.disabled = false;
    return;
  }

  if (request.status === 'cancelled') {
    statusNode.textContent = 'Deletion request cancelled';
    requestButton.hidden = false;
    requestButton.disabled = false;
    requestButton.textContent = 'Request account deletion';
    cancelButton.hidden = true;
    return;
  }

  statusNode.textContent = 'Account deletion completed';
  requestButton.hidden = false;
  requestButton.disabled = true;
  requestButton.textContent = 'Deletion completed';
  cancelButton.hidden = true;
}

async function loadDeletionRequestState() {
  if (!currentMember) return;
  try {
    const data = await safetyRequest('/api/safety/deletion-request');
    syncDeletionRequestUI(data.request || null);
  } catch {
    syncDeletionRequestUI(null);
  }
}

async function refreshCurrentSocialCounts() {
  if (!currentMemberId || !currentMember) return;
  const { data, error } = await supabase
    .from('social_profiles')
    .select('followers_count, following_count, is_discoverable')
    .eq('id', currentMemberId)
    .maybeSingle();
  if (!error && data) Object.assign(currentMember, data);
}

function composerStorageKey(prefix) {
  return currentMemberId ? `${prefix}${currentMemberId}` : '';
}

function stripComposerQuote(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !Object.hasOwn(snapshot, 'quote')) return snapshot;
  const postDraft = { ...snapshot };
  delete postDraft.quote;
  return postDraft;
}

function readComposerStorage(prefix, fallback) {
  const key = composerStorageKey(prefix);
  if (!key) return fallback;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || 'null');
    const stored = parsed ?? fallback;
    const restored = Array.isArray(stored) ? stored.map(stripComposerQuote) : stripComposerQuote(stored);
    const changed = Array.isArray(stored)
      ? restored.some((snapshot, index) => snapshot !== stored[index])
      : restored !== stored;
    if (changed) writeComposerStorage(prefix, restored);
    return restored;
  } catch {
    return fallback;
  }
}

function writeComposerStorage(prefix, value) {
  const key = composerStorageKey(prefix);
  if (!key) return;
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Device-local drafts remain optional if storage is unavailable.
  }
}

function composerHasMention(value) {
  return /(^|[^a-z0-9._])@[a-z0-9][a-z0-9._]{2,29}(?=$|[^a-z0-9._])/i.test(String(value || ''));
}

function replyAccessLabel(value) {
  if (value === 'following') return 'People you follow';
  if (value === 'mentioned') return 'Only people mentioned';
  return 'Everyone';
}

function mentionedUsernames(value) {
  return [...String(value || '').matchAll(/(^|[^a-z0-9._])@([a-z0-9][a-z0-9._]{2,29})(?=$|[^a-z0-9._])/gi)]
    .map((match) => String(match[2] || '').toLowerCase());
}

function canCurrentMemberComment(post, authorFollowsViewer = false) {
  if (!post || !currentMemberId) return false;
  if (post.author_id === currentMemberId || post.reply_access === 'everyone') return true;
  if (post.reply_access === 'following') return Boolean(authorFollowsViewer);
  if (post.reply_access === 'mentioned') {
    const username = String(currentMember?.username || '').toLowerCase();
    return Boolean(username && mentionedUsernames(post.body).includes(username));
  }
  return false;
}

function commentRestrictionNotice(post) {
  if (post?.reply_access === 'following') return 'Only accounts this author follows can comment.';
  if (post?.reply_access === 'mentioned') return 'Only people mentioned in this post can comment.';
  return 'Comments are limited on this post.';
}

function currentComposerSnapshot() {
  const audience = byId('sauti-audience')?.value || 'public';
  const replyAccess = byId('sauti-reply-access')?.value || 'everyone';
  return {
    body: byId('sauti-body')?.value || '',
    audience,
    replyAccess,
    media: serializeComposerMedia(),
    audio: musicComposer?.value || null,
  };
}

function persistComposerCurrent() {
  if (restoringComposerState || !currentMemberId) return;
  const snapshot = currentComposerSnapshot();
  if (!snapshot.body && !snapshot.media?.length && !snapshot.audio) {
    writeComposerStorage(COMPOSER_CURRENT_PREFIX, null);
    return;
  }
  writeComposerStorage(COMPOSER_CURRENT_PREFIX, snapshot);
}

function renderComposerDrafts() {
  const list = byId('sauti-drafts-list');
  const empty = byId('sauti-drafts-empty');
  const count = byId('sauti-draft-count');
  if (!list || !empty || !count) return;

  list.replaceChildren();
  count.textContent = String(composerDrafts.length);
  empty.hidden = composerDrafts.length > 0;

  composerDrafts.forEach((draft) => {
    const row = document.createElement('article');
    row.className = 'composer-draft-row';

    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'composer-draft-restore';
    restore.dataset.restoreDraft = String(draft.id);

    const text = document.createElement('strong');
    text.textContent = String(draft.body || '').trim() || (draft.media?.length ? 'Media post' : 'Draft post');
    const meta = document.createElement('span');
    const audience = String(draft.audience || 'public').startsWith('circle:')
      ? 'Room'
      : draft.audience === 'followers'
        ? 'Followers'
        : 'Public';
    meta.textContent = `${audience} · ${replyAccessLabel(draft.replyAccess)}`;
    restore.append(text, meta);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'composer-draft-delete';
    remove.dataset.deleteDraft = String(draft.id);
    remove.setAttribute('aria-label', 'Delete draft');
    remove.title = 'Delete draft';
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M5 7h14M9 7V4h6v3M8 10v8M12 10v8M16 10v8M7 7l1 14h8l1-14');
    icon.append(path);
    remove.append(icon);

    row.append(restore, remove);
    list.append(row);
  });
}

function loadComposerDraftsFromStorage() {
  const stored = readComposerStorage(COMPOSER_DRAFTS_PREFIX, []);
  composerDrafts = Array.isArray(stored)
    ? stored.filter((draft) => draft && draft.id).slice(0, COMPOSER_DRAFT_LIMIT)
    : [];
  renderComposerDrafts();
}

function clearComposerCurrent({ resetControls = false } = {}) {
  musicComposer?.clear();
  const textarea = byId('sauti-body');
  if (textarea) textarea.value = '';
  restoreComposerMedia([]);
  if (resetControls) {
    if (byId('sauti-audience')) byId('sauti-audience').value = 'public';
    if (byId('sauti-reply-access')) byId('sauti-reply-access').value = 'everyone';
  }
  writeComposerStorage(COMPOSER_CURRENT_PREFIX, null);
  updateComposerState({ persist: false });
}

function saveComposerDraft({ offline = false } = {}) {
  const snapshot = currentComposerSnapshot();
  if (!String(snapshot.body || '').trim() && !snapshot.media?.length && !snapshot.audio) return false;
  if (composerMedia.some((item) => item.status !== 'ready' && !item.cacheReady)) {
    showToast('Media is still being prepared for device storage. Try saving the draft again.', 'error');
    return false;
  }

  const id = Date.now();
  composerDrafts = [
    { ...snapshot, id, savedAt: new Date().toISOString() },
    ...composerDrafts,
  ].slice(0, COMPOSER_DRAFT_LIMIT);
  writeComposerStorage(COMPOSER_DRAFTS_PREFIX, composerDrafts);
  renderComposerDrafts();
  clearComposerCurrent();
  byId('composer-drafts').hidden = false;
  byId('sauti-drafts-toggle').setAttribute('aria-expanded', 'true');
  showToast(offline ? 'Offline post saved as a device draft.' : 'Draft saved on this device.');
  return true;
}

function applyComposerSnapshot(snapshot) {
  if (!snapshot) return;
  snapshot = stripComposerQuote(snapshot);
  restoringComposerState = true;
  const textarea = byId('sauti-body');
  const audience = byId('sauti-audience');
  const replies = byId('sauti-reply-access');
  if (textarea) textarea.value = String(snapshot.body || '').slice(0, POST_BODY_LIMIT);
  if (audience && [...audience.options].some((option) => option.value === snapshot.audience)) {
    audience.value = snapshot.audience;
  } else if (audience) {
    audience.value = 'public';
  }
  if (replies && ['everyone', 'following', 'mentioned'].includes(snapshot.replyAccess)) {
    replies.value = snapshot.replyAccess;
  } else if (replies) {
    replies.value = 'everyone';
  }
  musicComposer?.set(snapshot.audio || null);
  restoreComposerMedia(snapshot.media || []);
  restoringComposerState = false;
  updateComposerState({ persist: false });
  window.SautiLinkResizePostComposer?.();
}

function restoreComposerDraft(id) {
  const draft = composerDrafts.find((item) => String(item.id) === String(id));
  if (!draft) return;
  composerDrafts = composerDrafts.filter((item) => String(item.id) !== String(id));
  writeComposerStorage(COMPOSER_DRAFTS_PREFIX, composerDrafts);
  renderComposerDrafts();
  applyComposerSnapshot(draft);
  byId('composer-drafts').hidden = true;
  byId('sauti-drafts-toggle').setAttribute('aria-expanded', 'false');
  persistComposerCurrent();
  byId('sauti-body').focus();
}

function deleteComposerDraft(id) {
  const draft = composerDrafts.find((item) => String(item.id) === String(id));
  composerDrafts = composerDrafts.filter((item) => String(item.id) !== String(id));
  writeComposerStorage(COMPOSER_DRAFTS_PREFIX, composerDrafts);
  renderComposerDrafts();
  (draft?.media || []).forEach((item) => {
    if (item?.localId) void removeCachedComposerMediaFile(item.localId);
    if (item?.id) void removeRemoteComposerMedia(item.id);
  });
}

async function loadComposerAudiences() {
  if (!currentMemberId) return;
  const select = byId('sauti-audience');
  if (!select) return;
  const previous = select.value || 'public';
  select.querySelectorAll('optgroup[data-circle-audiences]').forEach((group) => group.remove());

  const { data: memberships, error: membershipError } = await supabase
    .from('social_circle_members')
    .select('circle_id')
    .eq('member_id', currentMemberId);

  if (membershipError || !memberships?.length) {
    if ([...select.options].some((option) => option.value === previous)) select.value = previous;
    return;
  }

  const circleIds = [...new Set(memberships.map((row) => row.circle_id).filter(Boolean))];
  const { data: circles, error: circleError } = await supabase
    .from('social_circles')
    .select('id, name')
    .in('id', circleIds)
    .order('name');

  if (!circleError && circles?.length) {
    const group = document.createElement('optgroup');
    group.label = 'Room';
    group.dataset.circleAudiences = 'true';
    circles.forEach((circle) => {
      const option = document.createElement('option');
      option.value = `circle:${circle.id}`;
      option.textContent = circle.name;
      group.append(option);
    });
    select.append(group);
  }

  if ([...select.options].some((option) => option.value === previous)) select.value = previous;
}

async function prepareComposer() {
  loadComposerDraftsFromStorage();
  await loadComposerAudiences();
  const current = readComposerStorage(COMPOSER_CURRENT_PREFIX, null);
  if (current) applyComposerSnapshot(current);
  else updateComposerState({ persist: false });
}

const PWA_SHARE_PENDING_KEY = 'sautilink.share.pending.v1';
let acceptingPwaShare = false;

function pendingPwaShareId() {
  const fromUrl = new URLSearchParams(window.location.search).get('shared');
  const id = fromUrl || (() => {
    try { return sessionStorage.getItem(PWA_SHARE_PENDING_KEY); } catch { return ''; }
  })();
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return '';
  if (fromUrl) {
    try { sessionStorage.setItem(PWA_SHARE_PENDING_KEY, id); } catch { /* The URL remains available. */ }
  }
  return id;
}
pendingPwaShareId();

async function readPwaShare(id) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('sautilink-share-inbox', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('shares');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('shares', 'readonly').objectStore('shares').get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function finishPwaShare(id) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('sautilink-share-inbox', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('shares', 'readwrite');
      transaction.objectStore('shares').delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
  try { sessionStorage.removeItem(PWA_SHARE_PENDING_KEY); } catch { /* The URL can still be cleared. */ }
  const url = new URL(window.location.href);
  if (url.searchParams.get('shared') === id) {
    url.searchParams.delete('shared');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }
}

async function receivePendingPwaShare() {
  const id = pendingPwaShareId();
  if (!id || !currentMember || acceptingPwaShare) return;
  acceptingPwaShare = true;
  try {
    const share = await readPwaShare(id);
    if (!share || Date.now() - share.createdAt > 24 * 60 * 60 * 1000) {
      await finishPwaShare(id);
      showToast('This shared item is no longer available. Share it again.', 'error');
      return;
    }
    openSautiComposer({ focus: false });
    const textarea = byId('sauti-body');
    const previous = textarea.value.trim();
    const body = [previous, String(share.body || '').trim()].filter(Boolean).join('\n');
    const files = Array.isArray(share.files) ? share.files : [];
    if (body.length > POST_BODY_LIMIT || composerMedia.length + files.length > 4) {
      showToast('Finish the current draft before importing this shared item.', 'error');
      return;
    }
    textarea.value = body;
    if (files.length) addComposerFiles(files);
    updateComposerState();
    await finishPwaShare(id);
    showToast('Shared content added to your draft. Review it before posting.');
  } catch {
    showToast('Could not import this share. Please try again.', 'error');
  } finally {
    acceptingPwaShare = false;
  }
}

function openSautiComposer({ focus = true } = {}) {
  const dialog = byId('sauti-composer-dialog');
  const composer = byId('sauti-composer');
  if (!dialog || !composer || !currentMember) return;

  const authorName = currentMember.display_name || currentMember.full_name || currentMember.username || 'SautiLink member';
  const authorLabel = byId('composer-author-name');
  if (authorLabel) authorLabel.textContent = authorName;
  composer.hidden = false;
  if (!dialog.open) {
    composerRestoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pauseHomeFeedVideos();
    if (!/^\/(?:app\/)?compose\/?$/.test(window.location.pathname)) {
      window.history.pushState({ sautilinkComposer: { pushed: true } }, '', '/compose');
      window.dispatchEvent(new Event('sautilink:routechange'));
    } else if (window.location.pathname !== '/compose') {
      window.history.replaceState(window.history.state, '', '/compose');
    }
    dialog.showModal();
  }
  document.body.classList.add('composer-open');
  document.querySelectorAll('video, audio').forEach((media) => {
    if (!media.closest('#sauti-composer-dialog')) media.pause();
  });
  if (focus) window.setTimeout(() => byId('sauti-body').focus(), 100);
}

function closeSautiComposer({ restoreFocus = true, syncUrl = true } = {}) {
  const dialog = byId('sauti-composer-dialog');
  if (!dialog) return;
  if (dialog.open) dialog.close();
  document.body.classList.remove('composer-open');
  byId('composer-drafts').hidden = true;
  byId('sauti-drafts-toggle').setAttribute('aria-expanded', 'false');

  const target = composerRestoreFocus;
  composerRestoreFocus = null;
  if (restoreFocus && target?.isConnected && !target.disabled) target.focus();
  if (syncUrl && window.location.pathname === '/compose') {
    if (window.history.state?.sautilinkComposer?.pushed) window.history.back();
    else window.history.replaceState({}, '', '/home');
  }
  syncHomeFeedVideoPlayback();
}

function syncComposerOnlineState() {
  const offline = byId('composer-offline');
  if (offline) offline.hidden = navigator.onLine;
  updateComposerState();
}

function updateComposerState({ persist = true } = {}) {
  const textarea = byId('sauti-body');
  const submit = byId('sauti-submit');
  const count = byId('sauti-count');
  const saveDraft = byId('sauti-save-draft');
  const audience = byId('sauti-audience');
  const replies = byId('sauti-reply-access');
  const body = textarea.value.trim();
  const hasMedia = composerMedia.length > 0;
  const hasContent = Boolean(body || hasMedia || musicComposer?.value);
  const mediaReady = composerMedia.every((item) => item.status === 'ready');
  const mediaDraftReady = composerMedia.every((item) => item.status === 'ready' || item.cacheReady);
  const mentionedReady = replies.value !== 'mentioned' || composerHasMention(textarea.value);

  count.textContent = `${textarea.value.length} / ${POST_BODY_LIMIT}`;
  submit.replaceChildren(memberIcon('send'), Object.assign(document.createElement('span'), {textContent: navigator.onLine ? 'Publish' : 'Save draft'}));
  submit.disabled = textarea.disabled || !hasContent || textarea.value.length > POST_BODY_LIMIT || !mentionedReady || (hasMedia && !mediaReady);
  saveDraft.disabled = textarea.disabled || !hasContent || (hasMedia && !mediaDraftReady);
  if (byId('sauti-media-add')) byId('sauti-media-add').disabled = textarea.disabled || composerMedia.length >= 4;
  if (byId('sauti-camera-add')) byId('sauti-camera-add').disabled = textarea.disabled || composerMedia.length >= 4;
  if (byId('composer-upload-photo')) byId('composer-upload-photo').disabled = textarea.disabled || composerMedia.length >= 4;
  if (byId('composer-upload-video')) byId('composer-upload-video').disabled = textarea.disabled || composerMedia.length >= 4;

  const audienceLabel = audience.selectedOptions[0]?.textContent || 'Public';
  byId('composer-audience-note').textContent =
    `${audienceLabel} · ${replyAccessLabel(replies.value)} can comment`;

  if (persist) persistComposerCurrent();
}

function resetStreamState() {
  streamCursor = null;
  streamOffset = 0;
  streamHasMore = false;
  streamLoading = false;
  streamRequest += 1;
  clearHomeFeedMediaState();
  byId('stream-feed').replaceChildren();
  byId('stream-loading').hidden = true;
  byId('stream-error').hidden = true;
  byId('stream-empty').hidden = true;
  byId('stream-more').hidden = true;
}

function syncHomeFeedModeUi() {
  const copy = HOME_FEED_COPY[activeHomeFeed] || HOME_FEED_COPY['for-you'];
  document.querySelectorAll('[data-home-feed-tab]').forEach((tab) => {
    const active = tab.dataset.homeFeedTab === activeHomeFeed;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  byId('stream-feed').setAttribute('aria-label', copy.ariaLabel);
  byId('stream-feed').setAttribute('aria-labelledby', `home-feed-tab-${activeHomeFeed}`);
  byId('stream-empty').setAttribute('aria-label', `Empty ${copy.ariaLabel}`);
  byId('stream-loading-copy').textContent = copy.loading;
  byId('stream-error-copy').textContent = copy.error;
  byId('stream-empty-title').textContent = copy.emptyTitle;
  byId('stream-empty-copy').textContent = copy.emptyCopy;
  byId('home-trending-copy').hidden = activeHomeFeed !== 'trending';
}

function requestShortVideosFromTab(postId = '', returnHomeFeed = 'for-you') {
  const tab = byId('home-feed-tab-short-videos');
  document.dispatchEvent(new CustomEvent('sautilink:open-short-videos', {
    detail: { trigger: document.querySelector('[data-mobile-shorts]') || tab, postId, returnHomeFeed },
  }));
}

async function selectHomeFeed(mode, { focus = false } = {}) {
  if (!HOME_FEED_COPY[mode] || !currentMember) return;
  const previousMode = activeHomeFeed;
  if (mode === 'short-videos' && byId('stream-feed').querySelector('[data-media-kind="video"]')) {
    requestShortVideosFromTab('', previousMode === 'short-videos' ? 'for-you' : previousMode);
    return;
  }
  const selectedTab = document.querySelector(`[data-home-feed-tab="${mode}"]`);
  if (focus) selectedTab?.focus();

  if (mode === activeHomeFeed && mode === 'short-videos' && byId('stream-feed').childElementCount) {
    requestShortVideosFromTab();
    return;
  }

  if (mode === activeHomeFeed && memberSurfaceRetention.isFresh('stream', currentMemberId, mode)) return;

  activeHomeFeed = mode;
  syncHomeFeedModeUi();
  resetStreamState();
  await loadStream({ reset: true });
  if (mode === 'short-videos' && activeHomeFeed === mode) {
    requestShortVideosFromTab('', previousMode === 'short-videos' ? 'for-you' : previousMode);
  }
}

function authorFromPost(post) {
  const value = post?.author;
  if (Array.isArray(value)) return value[0] || null;
  return value || null;
}

function profileValue(value) {
  return Array.isArray(value) ? value[0] || null : value || null;
}

function sautiActionIcon(action) {
  return createPostActionIcon(action);
}

function legacySautiActionIcon(action) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const paths = {
    comments: ['M21 12a8 8 0 0 1-8 8H7l-4 3v-6.5A8 8 0 1 1 21 12Z'],
    repost: ['M7 7h10l-2.5-2.5', 'M17 17H7l2.5 2.5', 'M17 7v4', 'M7 17v-4'],
    like: ['M20.8 8.2c0 5-8.8 10.3-8.8 10.3S3.2 13.2 3.2 8.2A4.3 4.3 0 0 1 12 6.8a4.3 4.3 0 0 1 8.8 1.4Z'],
    save: ['M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z'],
    share: ['M12 4v11', 'm8 8 4-4 4 4', 'M5 13v6h14v-6'],
  };
  (paths[action] || []).forEach((d) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  });
  return svg;
}

function interactionButton(action, label, count = null, active = false) {
  const button = document.createElement('button');
  button.className = `sauti-action${active ? ' active' : ''}`;
  button.type = 'button';
  button.dataset.sautiAction = action;
  button.dataset.active = String(active);
  button.title = label;
  button.setAttribute('aria-label', label);
  if (['like', 'repost', 'save'].includes(action)) {
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-busy', 'false');
  }

  const text = document.createElement('span');
  text.className = 'sauti-action-label';
  text.textContent = label;

  button.append(sautiActionIcon(action), text);

  if (count !== null && count !== undefined) {
    const number = document.createElement('span');
    number.className = 'sauti-action-count';
    number.dataset.countFor = action;
    setEngagementCount(number, count);
    button.append(number);
  }

  return button;
}

function captionPreview(value, limit = CAPTION_PREVIEW_LIMIT) {
  const text = String(value || '').trim();
  if (text.length <= limit) return { text, truncated: false };

  const candidate = text.slice(0, limit + 1);
  const wordBreak = candidate.lastIndexOf(' ');
  const cutoff = wordBreak >= Math.floor(limit * .65) ? wordBreak : limit;
  return { text: `${text.slice(0, cutoff).trimEnd()}…`, truncated: true };
}

function createSautiCaption(value) {
  const fullText = String(value || '').trim();
  if (!fullText) return null;

  const formatted = hasPostFormatting(fullText);
  const preview = formatted ? { text: fullText, truncated: fullText.length > CAPTION_PREVIEW_LIMIT } : captionPreview(fullText);
  const caption = document.createElement('p');
  caption.className = 'sauti-caption';
  if (formatted) caption.classList.add('has-post-formatting');
  caption.hidden = true;

  const text = document.createElement('span');
  text.className = 'sauti-caption-text';
  text.dataset.fullCaption = fullText;
  text.dataset.previewCaption = preview.text;
  text.textContent = preview.text;
  caption.append(text);

  if (preview.truncated) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'sauti-caption-toggle';
    toggle.dataset.captionToggle = '';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Show full caption');
    toggle.textContent = 'see more';
    caption.append(document.createTextNode(' '), toggle);
  }

  return caption;
}

function toggleSautiCaption(button) {
  const caption = button.closest('.sauti-caption');
  const text = caption?.querySelector('.sauti-caption-text');
  if (!text) return;

  const expanded = button.getAttribute('aria-expanded') === 'true';
  if (caption.classList.contains('has-post-formatting')) {
    caption.classList.toggle('expanded', !expanded);
  } else {
    text.textContent = expanded ? text.dataset.previewCaption : text.dataset.fullCaption;
  }
  button.setAttribute('aria-expanded', String(!expanded));
  button.setAttribute('aria-label', expanded ? 'Show full caption' : 'Collapse caption');
  button.textContent = expanded ? '...see more' : 'see less';
}

function homePostMoreIcon() { return memberIcon('more'); }

function homePostMenuItem(action, label, { danger = false, active = false } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sauti-head-menu-item';
  button.dataset.homePostAction = action;
  button.setAttribute('role', 'menuitem');
  button.classList.toggle('danger', danger);
  button.classList.toggle('active', active);

  const text = document.createElement('span');
  text.textContent = label;
  button.append(text);
  if (active) {
    const state = document.createElement('span');
    state.className = 'sauti-head-menu-state';
    state.textContent = '✓';
    state.setAttribute('aria-label', 'Selected');
    button.append(state);
  }
  return button;
}

function createHomePostHeadActions(item, post, username, {showFollow=true,showInterests=true}={}) {
  const controls = document.createElement('div');
  controls.className = 'sauti-card-head-actions';

  if (showFollow && post.author_id !== currentMemberId) {
    const following = Boolean(item.following);
    const follow = document.createElement('button');
    follow.type = 'button';
    follow.className = 'sauti-head-follow';
    follow.dataset.homeFollow = '';
    follow.dataset.following = String(following);
    follow.setAttribute('aria-pressed', String(following));
    follow.classList.toggle('following', following);
    follow.textContent = following ? 'Following' : 'Follow';
    controls.append(follow);
  }

  const menuShell = document.createElement('div');
  menuShell.className = 'sauti-head-menu-shell';
  menuShell.dataset.homePostMenu = '';

  const menuToggle = document.createElement('button');
  menuToggle.type = 'button';
  menuToggle.className = 'sauti-head-more';
  menuToggle.dataset.homePostMenuToggle = '';
  menuToggle.setAttribute('aria-label', `More options for post by @${username}`);
  menuToggle.setAttribute('aria-haspopup', 'menu');
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.append(homePostMoreIcon());

  const menu = document.createElement('div');
  menu.className = 'sauti-head-menu';
  menu.dataset.homePostMenuPanel = '';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  menu.append(homePostMenuItem('view-profile', 'View profile'));
  if (showInterests && post.author_id !== currentMemberId) {
    menu.append(
      homePostMenuItem('interested', 'Interested', { active: Boolean(item.interested) }),
      homePostMenuItem('not-interested', 'Not interested'),
    );
  }
  menu.append(homePostMenuItem('copy-link', 'Copy link'));
  if (post.author_id === currentMemberId && !post.parent_post_id && Number(post.edit_count || 0) < 1) {
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'sauti-head-menu-item';
    edit.dataset.postEdit = String(post.id);
    edit.setAttribute('role', 'menuitem');
    edit.disabled = !String(post.body || '').trim();
    if (edit.disabled) edit.title = 'This post has no caption to edit.';
    const label = document.createElement('span');
    label.textContent = 'Edit post';
    edit.append(label);
    menu.insertBefore(edit, menu.querySelector('[data-home-post-action="copy-link"]'));
  }
  if (post.author_id !== currentMemberId) {
    menu.append(homePostMenuItem('report', 'Report', { danger: true }));
  }

  if (post.author_id === currentMemberId) {
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'sauti-head-menu-item danger';
    remove.dataset.deleteSauti = post.id; remove.setAttribute('role', 'menuitem');
    remove.textContent = 'Delete post'; menu.append(remove);
  }
  menuShell.append(menuToggle, menu);
  controls.append(menuShell);
  return controls;
}

let postEditorPromise = null;
function loadPostEditor() {
  if (!currentMemberId) return Promise.resolve();
  postEditorPromise ||= import(new URL('/app/assets/post-edit.js?v=20261003-caption1', window.location.origin).href)
    .catch(() => { postEditorPromise = null; });
  return postEditorPromise;
}
window.__sautilinkLoadPostEditor = loadPostEditor;
window.__sautilinkPostEditUserId = () => currentMemberId;
document.addEventListener('click', async (event) => {
  const button = event.target.closest?.('[data-post-edit]');
  if (!button || button.disabled) return;
  event.preventDefault();
  event.stopPropagation();
  const editor = await loadPostEditor();
  if (editor) await editor.handlePostEditClick(button);
  else showToast('Post editor could not load. Please try again.', 'error');
}, true);

function commentActionIcon(action) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const paths = {
    like: 'M7 10v11H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3Zm0 0 4-7c.7-1.1 2.5-.6 2.4.8L13 8h5.3a2.7 2.7 0 0 1 2.6 3.4l-1.8 7A3.5 3.5 0 0 1 15.7 21H7V10Z',
    dislike: 'M7 14V3H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3Zm0 0 4 7c.7 1.1 2.5.6 2.4-.8L13 16h5.3a2.7 2.7 0 0 0 2.6-3.4l-1.8-7A3.5 3.5 0 0 0 15.7 3H7v11Z',
    reply: 'M20 15a3 3 0 0 1-3 3H9l-5 3v-6a3 3 0 0 1-1-2.2V7a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3v8Z',
  };
  path.setAttribute('d', paths[action] || paths.reply);
  svg.append(path);
  return svg;
}

function commentReactionButton(action, count, active) {
  const label = action === 'like' ? 'Like comment' : 'Dislike comment';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `comment-action${active ? ' active' : ''}`;
  button.dataset.commentReaction = action;
  button.dataset.active = String(Boolean(active));
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(Boolean(active)));
  button.setAttribute('aria-busy', 'false');
  button.title = label;
  button.append(commentActionIcon(action));

  const number = document.createElement('span');
  number.className = 'comment-reaction-count';
  number.dataset.commentReactionCount = action;
  setEngagementCount(number, count);
  number.hidden = Number(count) < 1;
  button.append(number);
  return button;
}

function commentMenuItem(label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'comment-menu-item';
  button.setAttribute('role', 'menuitem');
  const text = document.createElement('span');
  text.className = 'comment-menu-label';
  text.textContent = label;
  const icon = {Save:'save',Saved:'save',Edit:'edit',Delete:'delete-0-2',Report:'flag-0-1'}[label];
  if(icon) button.append(memberIcon(icon));
  button.append(text);
  return button;
}

function createCommentCard(item) {
  const post = item?.post;
  if (!post) return null;

  const author = authorFromPost(post) || {};
  const username = String(author.username || 'member');
  const displayName = String(author.display_name || username || 'SautiLink member');
  const article = document.createElement('article');
  article.className = 'sauti-card thread-sauti comment-card';
  article.dataset.postId = post.id;
  article.dataset.parentPostId = String(post.parent_post_id || '');
  article.dataset.rootPostId = String(post.root_post_id || '');
  article.dataset.threadDepth = String(post.thread_depth || 0);
  article.dataset.authorUsername = username;
  article.dataset.authorName = displayName;
  article.dataset.authorId = String(post.author_id || '');
  article.dataset.viewerReaction = item.disliked ? 'dislike' : item.liked ? 'like' : '';

  const avatar = document.createElement('a');
  avatar.className = 'comment-avatar';
  avatar.href = memberProfilePath(username);
  avatar.setAttribute('aria-label', `Open ${displayName}'s profile`);
  renderProfileAvatar(avatar, author, displayName);

  const main = document.createElement('div');
  main.className = 'comment-main';

  const head = document.createElement('div');
  head.className = 'comment-head';
  const identity = document.createElement('a');
  identity.className = 'comment-author';
  identity.href = memberProfilePath(username);
  identity.append(verifiedNameNode(
    displayName,
    Boolean(author.is_verified),
    author.verification_badge_type,
  ));
  const time = document.createElement('time');
  time.dateTime = String(post.created_at || '');
  time.textContent = formatSautiTime(post.created_at);
  time.title = post.created_at ? new Date(post.created_at).toLocaleString() : '';

  const menuShell = document.createElement('div');
  menuShell.className = 'comment-menu-shell';
  menuShell.dataset.commentMenu = '';
  const menuToggle = document.createElement('button');
  menuToggle.type = 'button';
  menuToggle.className = 'comment-menu-toggle';
  menuToggle.dataset.commentMenuToggle = '';
  menuToggle.setAttribute('aria-label', `More options for ${displayName}'s comment`);
  menuToggle.setAttribute('aria-haspopup', 'menu');
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.append(homePostMoreIcon());

  const menu = document.createElement('div');
  menu.className = 'comment-menu';
  menu.dataset.commentMenuPanel = '';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;

  const save = commentMenuItem(item.saved ? 'Saved' : 'Save');
  save.dataset.sautiAction = 'save';
  save.dataset.active = String(Boolean(item.saved));
  save.classList.toggle('active', Boolean(item.saved));
  save.setAttribute('aria-pressed', String(Boolean(item.saved)));
  menu.append(save);

  if (post.author_id === currentMemberId) {
    if(Number(post.edit_count||0)===0){const edit=commentMenuItem('Edit');edit.dataset.editComment=post.id;edit.onclick=()=>window.__sautilinkEditComment?.(post);menu.append(edit);}
    const remove = commentMenuItem('Delete');
    remove.classList.add('danger');
    remove.dataset.deleteSauti = post.id;
    menu.append(remove);
  } else {
    const report = commentMenuItem('Report');
    report.classList.add('danger');
    report.dataset.reportComment = post.id;
    report.dataset.reportLabel = `Report comment by ${displayName}`;
    menu.append(report);
  }
  menuShell.append(menuToggle, menu);
  head.append(identity, time, menuShell);

  const body = createCollapsibleText(post.body || '',{className:'comment-body'});

  const actions = document.createElement('div');
  actions.className = 'comment-actions';
  const reply = document.createElement('button');
  reply.type = 'button';
  reply.className = 'comment-action comment-reply-action';
  reply.dataset.commentReply = post.id;
  reply.setAttribute('aria-label', `Reply to ${displayName}`);
  reply.title = `Reply to ${displayName}`;
  reply.append(commentActionIcon('reply'));
  actions.append(
    commentReactionButton('like', post.like_count, item.liked),
    commentReactionButton('dislike', post.dislike_count, item.disliked),
  );
  if (canCurrentMemberComment(post, item.authorFollowsViewer)) actions.append(reply);

  main.append(head, body, actions);
  article.append(avatar, main);
  return article;
}

function createSautiCard(item, { home = false } = {}) {
  const post = item.post;
  const room = Boolean(item.roomChat);
  if (!post || (post.circle_id && !room)) return null;
  if (post.author_id === currentMemberId && !post.parent_post_id) void loadPostEditor();

  const author = authorFromPost(post) || {};
  const username = String(author.username || 'member');
  const displayName = String(author.display_name || username || 'SautiLink member');
  const article = document.createElement('article');
  article.className = 'sauti-card';
  article.dataset.postId = post.id;
  article.dataset.contentSignature = postCardContentKey(item);
  article.dataset.circleId = String(post.circle_id || '');
  article.dataset.visibility = String(post.visibility || 'public');
  article.dataset.parentPostId = String(post.parent_post_id || '');
  article.dataset.rootPostId = String(post.root_post_id || '');
  article.dataset.threadDepth = String(post.thread_depth || 0);
  article.dataset.authorUsername = username;
  article.dataset.authorName = displayName;
  article.dataset.authorId = String(post.author_id || '');
  article.dataset.interested = String(Boolean(item.interested));
  article.dataset.eventKey = item.event_key || post.id;
  const canComment = canCurrentMemberComment(post, item.authorFollowsViewer);
  article.dataset.canComment = String(canComment);

  const avatar = document.createElement('a');
  avatar.className = 'sauti-card-avatar';
  if (avatar.tagName === 'A') {
    avatar.href = memberProfilePath(username);
    avatar.setAttribute('aria-label', `Open ${displayName}’s profile`);
  }
  renderProfileAvatar(avatar, author, displayName);

  const main = document.createElement('div');
  main.className = 'sauti-card-main';

  if (item.event_type === 'repost' && item.actor) {
    const note = document.createElement('div');
    note.className = 'sauti-repost-note';
    const prefix = document.createElement('span');
    prefix.textContent = 'Reposted by';
    const actorLink = document.createElement('a');
    actorLink.href = memberProfilePath(item.actor.username);
    actorLink.append(inlineVerifiedNameNode(
      `@${item.actor.username}`,
      Boolean(item.actor.is_verified),
      item.actor.verification_badge_type,
    ));
    const eventTime = document.createElement('span');
    eventTime.textContent = `· ${formatSautiTime(item.event_at)}`;
    note.append(prefix, actorLink, eventTime);
    main.append(note);
  }

  const head = document.createElement('div');
  head.className = 'sauti-card-head';

  const name = document.createElement('a');
  name.className='sauti-card-name';name.href=memberProfilePath(username);
  name.append(verifiedNameNode(displayName, Boolean(author.is_verified), author.verification_badge_type));

  const profileLink = document.createElement('a');
  profileLink.href = memberProfilePath(username);
  profileLink.textContent = `@${username}`;

  const time = document.createElement('time');
  time.dateTime = String(post.created_at || '');
  time.textContent = formatSautiTime(post.created_at);
  time.title = post.created_at ? new Date(post.created_at).toLocaleString() : '';

  const identity = document.createElement('div');
  identity.className = 'sauti-card-identity';
  identity.append(name, profileLink);
  const coauthors=collaborationIdentityNode(post,{badge:creator=>createVerificationBadge(verificationBadgeLabel(creator.verification_badge_type),creator.verification_badge_type)});
  if(coauthors)identity.replaceChildren(coauthors);
  const collabControl=collaborationControl(post,{client:supabase,viewer:currentMemberId,onChanged:async()=>{
    const fresh=await supabase.from('social_posts').select(THREAD_POST_SELECT).eq('id',post.id).maybeSingle();
    if(fresh.error||!fresh.data)return;
    Object.assign(post,fresh.data);
    const updated=collaborationIdentityNode(post,{badge:creator=>createVerificationBadge(verificationBadgeLabel(creator.verification_badge_type),creator.verification_badge_type)});
    if(updated)identity.replaceChildren(updated);else identity.replaceChildren(name,profileLink);
    if(collabControl)identity.append(collabControl);
  }});
  if(collabControl)identity.append(collabControl);

  head.append(avatar, identity);
  if (!room) head.append(createHomePostHeadActions(item,post,username,{showFollow:home,showInterests:home}));
  head.append(time);
  if(coauthors)head.querySelectorAll('[data-home-follow]').forEach(button=>button.remove());
  if (Number(post.edit_count || 0) >= 1) {
    const edited = document.createElement('span');
    edited.className = 'sauti-edited-label';
    edited.textContent = 'Edited';
    edited.title = 'This post was edited once.';
    head.append(edited);
  }

  installPostAudio(article, post, { identity, profileLink, time });
  completePostIdentity({identity,profileLink,time,suggested:home&&activeHomeFeed==='for-you'&&!item.following&&post.author_id!==currentMemberId&&!coauthors});
  const body = document.createElement('p');
  body.className = 'sauti-card-body';
  body.textContent = String(post.body || '');

  const context = document.createElement('div');
  context.className = 'sauti-card-context';
  const audienceLabel = post.visibility === 'followers'
    ? 'Followers'
    : post.visibility === 'circle'
      ? 'Room members'
      : 'Public';
  context.textContent = post.reply_access === 'everyone'
    ? audienceLabel
    : `${audienceLabel} · Limited comments`;

  let quoteCard = null;
  if (post.quote_post_id) {
    quoteCard = document.createElement('button');
    quoteCard.type = 'button';
    quoteCard.className = 'sauti-quote-card';

    if (item.quotedPost) {
      quoteCard.dataset.openSauti = item.quotedPost.id;
      const quotedAuthor = authorFromPost(item.quotedPost) || {};
      const quotedHead = document.createElement('span');
      quotedHead.className = 'sauti-quote-head';
      const quotedName = verifiedNameNode(
        String(quotedAuthor.display_name || quotedAuthor.username || 'SautiLink member'),
        Boolean(quotedAuthor.is_verified),
        quotedAuthor.verification_badge_type,
      );
      const quotedHandle = document.createElement('span');
      quotedHandle.textContent = quotedAuthor.username ? `@${quotedAuthor.username}` : '@member';
      quotedHead.append(quotedName, quotedHandle);

      const quotedBody = document.createElement('span');
      quotedBody.className = 'sauti-quote-body';
      quotedBody.textContent = String(item.quotedPost.body || 'Quoted post');
      quoteCard.append(quotedHead, quotedBody);
      quoteCard.setAttribute('aria-label', `Open quoted post by ${quotedHandle.textContent}`);
    } else {
      quoteCard.classList.add('unavailable');
      quoteCard.disabled = true;
      const unavailable = document.createElement('span');
      unavailable.className = 'sauti-quote-body';
      unavailable.textContent = 'Quoted post unavailable.';
      quoteCard.append(unavailable);
    }
  }

  const footer = document.createElement('div');
  footer.className = 'sauti-card-footer';

  const actions = document.createElement('div');
  actions.className = 'sauti-actions';
  if (!room) actions.append(
    interactionButton('like', 'Like', post.like_count, item.liked),
    interactionButton('comments', canComment ? 'Comment' : 'View comments', post.comment_count, false),
    interactionButton('repost', item.reposted ? 'Undo repost' : 'Repost', post.repost_count, item.reposted),
    interactionButton('share', 'Share'),
    interactionButton('save', item.saved ? 'Saved' : 'Save', null, item.saved),
  );
  else {
    const reply = document.createElement('button');
    reply.type = 'button';
    reply.dataset.roomReply = post.id;
    reply.append(sautiActionIcon('comments'), document.createTextNode('Reply'));
    reply.setAttribute('aria-label', `Reply to ${displayName}`);
    actions.append(interactionButton('like', 'Like', post.like_count, item.liked), reply);
  }
  footer.append(actions);

  const caption = room ? null : createSautiCaption(post.body);
  if(caption){caption.hidden=false;body.hidden=true;}

  const meta = document.createElement('div');
  meta.className = 'sauti-card-meta';
  meta.append(context);

  if (post.author_id === currentMemberId) {
    if(room){
    const remove = document.createElement('button');
    remove.className = 'sauti-delete';
    remove.type = 'button';
    remove.dataset.deleteSauti = post.id;
    remove.textContent = 'Delete';
    meta.append(remove);
    }
    if (!home && !post.parent_post_id && Number(post.edit_count || 0) < 1) {
      const edit = document.createElement('button');
      edit.className = 'sauti-edit';
      edit.type = 'button';
      edit.dataset.postEdit = String(post.id);
      edit.disabled = !String(post.body || '').trim();
      if (edit.disabled) edit.title = 'This post has no caption to edit.';
      edit.textContent = 'Edit';
      meta.prepend(edit);
    }
  } else if (!home) {
    const report = document.createElement('button');
    report.className = 'sauti-report';
    report.type = 'button';
    report.dataset.reportPost = post.id;
    report.dataset.reportLabel = `Report post by @${username}`;
    report.textContent = 'Report';
    meta.append(report);
  }

  const comments = document.createElement('section');
  comments.className = 'sauti-comments';
  comments.hidden = true;
  comments.dataset.commentsFor = post.id;

  const list = document.createElement('div');
  list.className = 'sauti-comment-list';
  list.dataset.commentList = post.id;

  const form = document.createElement('form');
  form.className = 'sauti-comment-form';
  form.dataset.commentForm = post.id;

  const textarea = document.createElement('textarea');
  textarea.name = 'body';
  textarea.maxLength = 500;
  textarea.rows = 2;
  textarea.required = true;
  textarea.placeholder = 'Write a comment…';
  textarea.setAttribute('aria-label', 'Comment text');

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.textContent = 'Comment';

  form.append(textarea, submit);
  comments.append(list);
  if (canComment) {
    comments.append(form);
  } else {
    const restriction = document.createElement('p');
    restriction.className = 'sauti-comment-restriction';
    restriction.textContent = commentRestrictionNotice(post);
    comments.append(restriction);
  }

  main.append(head);
  if (body.textContent) main.append(body);
  if (caption) main.append(caption);
  const mediaGallery = document.createElement('div');
  mediaGallery.className = 'sauti-media-gallery loading';
  mediaGallery.setAttribute('aria-label', 'Post media');
  main.append(mediaGallery);
  void hydrateSautiMediaGallery(post.id, mediaGallery);
  if (quoteCard) main.append(quoteCard);
  main.append(footer);
  main.append(meta);
  if (!room) main.append(comments);
  article.append(main);
  return article;
}

function updateRetainedPostCard(card,item){
 if([...card.querySelectorAll('[data-sauti-action]')].some(button=>button.dataset.pending==='true'||button.getAttribute('aria-busy')==='true'))return;
 for(const [kind,active]of [['like',item.liked],['dislike',item.disliked],['repost',item.reposted],['save',item.saved]])setPostInteractionState(item.post.id,kind,!!active);
 for(const [kind,value]of [['like',item.post.like_count],['dislike',item.post.dislike_count],['comments',item.post.comment_count],['repost',item.post.repost_count]]){
  const count=card.querySelector(`[data-count-for="${kind}"]`);if(count)setEngagementCount(count,Number(value)||0);
 }
}

function renderStreamRows(rows, { reset = false } = {}) {
  const feed = byId('stream-feed');
  // A route return never destroys mounted media. Explicit refresh can re-order existing keys.
  if (reset && !feed.childElementCount) feed.replaceChildren();
  const renderedPosts = new Map();
  for (const card of [...feed.children]) {
    const id = card.dataset.postId;
    if (!id) continue;
    if (renderedPosts.has(id)) card.remove();
    else renderedPosts.set(id, card);
  }
  rows.forEach((item) => {
    const key = item.post?.id;
    if (!key) return;
    const existing = renderedPosts.get(key);
    if (existing?.dataset.contentSignature === postCardContentKey(item)) {
      updateRetainedPostCard(existing, item);
      existing.dataset.eventKey = item.event_key || key;
      return;
    }
    // A New Posts pointer and a ranked/repost pointer identify the same post.
    // Only an actual content change replaces its card, never a new event key.
    if (existing?.querySelector('[data-pending="true"],[aria-busy="true"]')) return;
    const card = createSautiCard(item, { home: true });
    if (!card) return;
    if (existing) { card.dataset.newPost = existing.dataset.newPost || ''; existing.replaceWith(card); }
    else feed.append(card);
    renderedPosts.set(key, card);
  });

  const order=rankedFeed.order(HOME_FEED_COPY[activeHomeFeed]?.rpcMode,currentMemberId);
  if(order){
    const ranks=new Map(order.map((id,index)=>[id,index]));
    for(const card of [...feed.children])if(!ranks.has(card.dataset.postId)&&card.dataset.newPost!=='true')card.remove();
    const sorted=[...feed.children].sort((a,b)=>(ranks.get(a.dataset.postId)??-1)-(ranks.get(b.dataset.postId)??-1));
    let anchor=feed.firstChild;for(const card of sorted){if(card===anchor){anchor=anchor.nextSibling;continue;}if(feed.moveBefore&&card.isConnected)feed.moveBefore(card,anchor);else feed.insertBefore(card,anchor);}
  }
  const hasRows = feed.childElementCount > 0;
  byId('stream-empty').hidden = hasRows;
  byId('stream-more').hidden = !streamHasMore;
  memberSurfaceRetention.completed('stream', currentMemberId, activeHomeFeed);
  window.dispatchEvent(new Event('sautilink:home-feed-ready'));
}

async function loadQuotedPostMap(posts) {
  const quoteIds = [...new Set(
    (posts || []).map((post) => post.quote_post_id).filter(Boolean)
  )];
  if (!quoteIds.length) return new Map();

  const { data, error } = await supabase
    .from('social_posts')
    .select('id, author_id, circle_id, visibility, reply_access, quote_post_id, parent_post_id, root_post_id, thread_depth, audience_owner_id, body, audio_selection, edit_count, edited_at, created_at, like_count, dislike_count, comment_count, repost_count, author:social_profiles!social_posts_author_id_fkey(username, display_name, avatar_key, updated_at, is_discoverable, is_verified, verification_badge_type), '+COLLABORATION_POST_SELECT)
    .in('id', quoteIds);

  if (error) throw error;
  return new Map((data || []).map((post) => [post.id, post]));
}

async function loadStreamAuthorState(posts, viewerId) {
  const authorIds = [...new Set((posts || [])
    .map((post) => post.author_id)
    .filter((authorId) => authorId && authorId !== viewerId))];
  let followedAuthors = new Set();
  let authorsFollowingViewer = new Set();
  let interestedAuthors = new Set();
  if (authorIds.length) {
    const [followResult, reverseFollowResult, interestResult] = await Promise.all([
      supabase
        .from('social_follows')
        .select('followed_id')
        .eq('follower_id', viewerId)
        .in('followed_id', authorIds),
      supabase
        .from('social_follows')
        .select('follower_id')
        .in('follower_id', authorIds)
        .eq('followed_id', viewerId),
      supabase
        .from('social_feed_author_interests')
        .select('author_id')
        .eq('user_id', viewerId)
        .in('author_id', authorIds),
    ]);
    if (followResult.error || reverseFollowResult.error || interestResult.error) {
      throw followResult.error || reverseFollowResult.error || interestResult.error;
    }
    followedAuthors = new Set((followResult.data || []).map((row) => row.followed_id));
    authorsFollowingViewer = new Set((reverseFollowResult.data || []).map((row) => row.follower_id));
    interestedAuthors = new Set((interestResult.data || []).map((row) => row.author_id));
  }
  return { followedAuthors, authorsFollowingViewer, interestedAuthors };
}

async function hydrateStreamEvents(events) {
  if (!events.length) return [];

  const viewerId = currentMemberId;
  const postIds = [...new Set(events.map((event) => event.post_id).filter(Boolean))];
  // Ordinary posts already contain their author identity in the post join.
  // A separate actor identity is needed only for the repost attribution row.
  const actorIds = [...new Set(events.filter((event) => event.event_type === 'repost')
    .map((event) => event.actor_id).filter(Boolean))];

  const postQuery = supabase
    .from('social_posts')
    .select('id, author_id, circle_id, visibility, reply_access, quote_post_id, parent_post_id, root_post_id, thread_depth, audience_owner_id, body, audio_selection, edit_count, edited_at, created_at, like_count, dislike_count, comment_count, repost_count, author:social_profiles!social_posts_author_id_fkey(username, display_name, avatar_key, updated_at, is_discoverable, is_verified, verification_badge_type), '+COLLABORATION_POST_SELECT)
    .in('id', postIds);

  const actorQuery = actorIds.length ? supabase
    .from('social_profiles')
    .select('id, username, display_name, is_discoverable, is_verified, verification_badge_type')
    .in('id', actorIds) : Promise.resolve({ data: [], error: null });

  const likeQuery = supabase
    .from('social_post_reactions')
    .select('post_id,reaction_type')
    .eq('user_id', viewerId)
    .in('post_id', postIds);

  const repostQuery = supabase
    .from('social_reposts')
    .select('post_id')
    .eq('user_id', viewerId)
    .in('post_id', postIds);

  const savedQuery = supabase
    .from('social_saved_posts')
    .select('post_id')
    .eq('user_id', viewerId)
    .in('post_id', postIds);

  // Supabase query builders are thenables: share one native promise so the post
  // HTTP read executes once. Its dependent reads can start before unrelated
  // reactions, actor identities or media metadata finish.
  const postsPromise = Promise.resolve(postQuery);
  const settled = (read) => Promise.resolve(read)
    .then((value) => ({ value }), (error) => ({ error }));
  const dependencies = settled(postsPromise.then(({ data: posts, error }) => {
    if (error) return null;
    return {
      quote: settled(loadQuotedPostMap(posts || [])),
      author: settled(loadStreamAuthorState(posts || [], viewerId)),
    };
  }));

  const [
    { data: posts, error: postsError },
    { data: actors, error: actorsError },
    { data: likes, error: likesError },
    { data: reposts, error: repostsError },
    { data: saves, error: savesError },
  ] = await Promise.all([postsPromise, actorQuery, likeQuery, repostQuery, savedQuery]);

  if (postsError || actorsError || likesError || repostsError || savesError) {
    throw postsError || actorsError || likesError || repostsError || savesError;
  }

  // Preserve the original observable error precedence: base reads, then quoted
  // posts, then author relationships. Every early rejection is captured above.
  const dependencyOutcome = await dependencies;
  if ('error' in dependencyOutcome) throw dependencyOutcome.error;
  const quoteOutcome = await dependencyOutcome.value.quote;
  if ('error' in quoteOutcome) throw quoteOutcome.error;
  const authorOutcome = await dependencyOutcome.value.author;
  if ('error' in authorOutcome) throw authorOutcome.error;
  const quoteMap = quoteOutcome.value;
  const { followedAuthors, authorsFollowingViewer, interestedAuthors } = authorOutcome.value;
  const postMap = new Map((posts || []).map((post) => [post.id, post]));
  const actorMap = new Map((actors || []).map((profile) => [profile.id, profile]));
  const liked = new Set((likes || []).filter((row) => row.reaction_type === 'like').map((row) => row.post_id));
  const disliked = new Set((likes || []).filter((row) => row.reaction_type === 'dislike').map((row) => row.post_id));
  const reposted = new Set((reposts || []).map((row) => row.post_id));
  const saved = new Set((saves || []).map((row) => row.post_id));

  return events
    .map((event) => ({
      ...event,
      post: postMap.get(event.post_id) || null,
      actor: actorMap.get(event.actor_id) || null,
      liked: liked.has(event.post_id),
      disliked: disliked.has(event.post_id),
      reposted: reposted.has(event.post_id),
      saved: saved.has(event.post_id),
      following: followedAuthors.has(postMap.get(event.post_id)?.author_id),
      authorFollowsViewer: authorsFollowingViewer.has(postMap.get(event.post_id)?.author_id),
      interested: interestedAuthors.has(postMap.get(event.post_id)?.author_id),
      quotedPost: quoteMap.get(postMap.get(event.post_id)?.quote_post_id) || null,
    }))
    .filter((event) => event.post && (event.event_type !== 'repost' || event.actor));
}

async function hydrateDirectPosts(posts) {
  const rows = Array.isArray(posts) ? posts : [];
  if (!rows.length) return [];

  const postIds = rows.map((post) => post.id).filter(Boolean);
  const authorIds = [...new Set(rows
    .map((post) => post.author_id)
    .filter((authorId) => authorId && authorId !== currentMemberId))];
  const authorFollowQuery = authorIds.length
    ? supabase
      .from('social_follows')
      .select('follower_id')
      .in('follower_id', authorIds)
      .eq('followed_id', currentMemberId)
    : Promise.resolve({ data: [], error: null });
  const [likeResult, repostResult, savedResult, authorFollowResult] = await Promise.all([
    supabase
      .from('social_post_reactions')
      .select('post_id,reaction_type')
      .eq('user_id', currentMemberId)
      .in('post_id', postIds),
    supabase
      .from('social_reposts')
      .select('post_id')
      .eq('user_id', currentMemberId)
      .in('post_id', postIds),
    supabase
      .from('social_saved_posts')
      .select('post_id')
      .eq('user_id', currentMemberId)
      .in('post_id', postIds),
    authorFollowQuery,
  ]);

  if (likeResult.error || repostResult.error || savedResult.error || authorFollowResult.error) {
    throw likeResult.error || repostResult.error || savedResult.error || authorFollowResult.error;
  }

  const liked = new Set((likeResult.data || []).filter((row) => row.reaction_type === 'like').map((row) => row.post_id));
  const disliked = new Set((likeResult.data || []).filter((row) => row.reaction_type === 'dislike').map((row) => row.post_id));
  const reposted = new Set((repostResult.data || []).map((row) => row.post_id));
  const saved = new Set((savedResult.data || []).map((row) => row.post_id));
  const authorsFollowingViewer = new Set((authorFollowResult.data || []).map((row) => row.follower_id));
  const quoteMap = await loadQuotedPostMap(rows);

  return rows.map((post) => ({
    event_type: 'post',
    event_key: post.id,
    event_at: post.created_at,
    post,
    liked: liked.has(post.id),
    disliked: disliked.has(post.id),
    reposted: reposted.has(post.id),
    saved: saved.has(post.id),
    authorFollowsViewer: authorsFollowingViewer.has(post.author_id),
    quotedPost: quoteMap.get(post.quote_post_id) || null,
  }));
}

async function loadStream({ reset = false } = {}) {
  if (!currentMember || streamLoading) return;
  syncHomeFeedModeUi();
  streamLoading = true;
  const requestId = ++streamRequest;
  const loading = byId('stream-loading');
  const error = byId('stream-error');
  const loadMore = byId('stream-load-more');
  const previousPage = { offset: streamOffset, cursor: streamCursor, hasMore: streamHasMore };

  if (reset) {
    streamCursor = null;
    streamOffset = 0;
    clearHomeFeedMediaState();
    byId('stream-feed').replaceChildren();
    byId('stream-empty').hidden = true;
  }

  error.hidden = true;
  loading.hidden = !reset;
  loadMore.disabled = true;

  try {
    const modeAtRequest = activeHomeFeed;
    const offsetAtRequest = streamOffset;
    const pageSize = offsetAtRequest === 0 ? STREAM_INITIAL_PAGE_SIZE : STREAM_PAGE_SIZE;
    const { data, error: queryError } = modeAtRequest === 'trending'
      ? await trendingFeedEvents(supabase, pageSize + 1, offsetAtRequest)
      : await supabase.rpc('social_home_feed', {
      p_mode: HOME_FEED_COPY[modeAtRequest].rpcMode,
      p_limit: pageSize + 1,
      p_offset: offsetAtRequest,
    });
    if (queryError) throw queryError;
    if (requestId !== streamRequest || modeAtRequest !== activeHomeFeed) return;

    const rows = Array.isArray(data) ? data : [];
    const page = rows.slice(0, pageSize);

    const hydrated = await hydrateStreamEvents(page);
    if (requestId !== streamRequest || modeAtRequest !== activeHomeFeed) return;
    streamHasMore = rows.length > pageSize;
    const last = page[page.length - 1];
    if (last) streamCursor = { createdAt: last.event_at, id: last.event_key };
    streamOffset = offsetAtRequest + page.length;
    renderStreamRows(hydrated, { reset });
  } catch {
    if (requestId !== streamRequest) return;
    streamOffset = previousPage.offset;
    streamCursor = previousPage.cursor;
    streamHasMore = previousPage.hasMore;
    if (reset) byId('stream-feed').replaceChildren();
    error.hidden = false;
    byId('stream-more').hidden = true;
  } finally {
    if (requestId === streamRequest) {
      streamLoading = false;
      loading.hidden = true;
      loadMore.disabled = false;
    }
  }
}

function sautiCardsForPost(postId) {
  return [...document.querySelectorAll('.sauti-card'), ...document.querySelectorAll('.profile-activity-card')]
    .filter((card) => card.dataset.postId === postId);
}

function syncCommentReactionCard(card, data) {
  if (!card?.classList.contains('comment-card')) return;
  const reaction = data?.reaction === 'like' || data?.reaction === 'dislike' ? data.reaction : '';
  card.dataset.viewerReaction = reaction;

  for (const action of ['like', 'dislike']) {
    const button = card.querySelector(`[data-comment-reaction="${action}"]`);
    const active = reaction === action;
    if (!button) continue;
    button.dataset.active = String(active);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-busy', 'false');
    const count = button.querySelector(`[data-comment-reaction-count="${action}"]`);
    const value = Math.max(0, Number(data?.[`${action}_count`]) || 0);
    if (count) {
      setEngagementCount(count, value);
      count.hidden = value < 1;
    }
  }
}

async function toggleCommentReaction(card, button) {
  if (!card?.dataset.postId || button?.getAttribute('aria-busy') === 'true') return;
  const action = button.dataset.commentReaction;
  const nextReaction = card.dataset.viewerReaction === action ? null : action;
  card.querySelectorAll('[data-comment-reaction]').forEach((control) => {
    control.setAttribute('aria-busy', 'true');
    control.disabled = true;
  });

  try {
    const data = await socialMutation(`/api/social/comments/${card.dataset.postId}/reaction`, {
      method: 'POST',
      body: { reaction: nextReaction },
    });
    sautiCardsForPost(card.dataset.postId).forEach((candidate) => syncCommentReactionCard(candidate, data));
  } catch (error) {
    showToast(error?.message || 'Your comment reaction could not be saved.', 'error');
  } finally {
    card.querySelectorAll('[data-comment-reaction]').forEach((control) => {
      control.setAttribute('aria-busy', 'false');
      control.disabled = false;
    });
  }
}

let openCommentMenuShell = null;

function closeCommentMenus(except = null) {
  document.querySelectorAll('[data-comment-menu]').forEach((shell) => {
    if (shell === except) return;
    const toggle = shell.querySelector('[data-comment-menu-toggle]');
    const panel = shell.querySelector('[data-comment-menu-panel]');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    if (panel) panel.hidden = true;
    shell.closest('.comment-card')?.classList.remove('comment-menu-open');
  });
  openCommentMenuShell = except?.isConnected ? except : null;
}

function toggleCommentMenu(card) {
  const shell = card?.querySelector('[data-comment-menu]');
  const toggle = shell?.querySelector('[data-comment-menu-toggle]');
  const panel = shell?.querySelector('[data-comment-menu-panel]');
  if (!shell || !toggle || !panel) return;
  const opening = toggle.getAttribute('aria-expanded') !== 'true';
  closeCommentMenus(opening ? shell : null);
  closeHomePostMenus();
  toggle.setAttribute('aria-expanded', String(opening));
  panel.hidden = !opening;
  card.classList.toggle('comment-menu-open', opening);
  openCommentMenuShell = opening ? shell : null;
}

function syncPostActionButton(button, action, active, { pending = false } = {}) {
  if (!button) return;
  const labels = {
    like: active ? 'Unlike' : 'Like',
    repost: active ? 'Undo repost' : 'Repost',
    save: active ? 'Remove from Saved' : 'Save',
  };
  const label = labels[action] || action;
  button.dataset.active = String(active);
  button.dataset.pending = String(pending);
  button.classList.toggle('active', active);
  button.setAttribute('aria-pressed', String(active));
  button.setAttribute('aria-busy', String(pending));
  button.setAttribute('aria-label', label);
  button.title = label;
  const labelNode = button.querySelector('.sauti-action-label');
  if (labelNode) labelNode.textContent = action === 'save' && active ? 'Saved' : label;
}

function setPostInteractionPending(postId, action, pending) {
  sautiCardsForPost(postId).forEach((card) => {
    const button = card.querySelector(`[data-sauti-action="${action}"]`);
    if (button) button.dataset.pending = String(pending);
    button?.setAttribute('aria-busy', String(pending));
  });
}

function setPostInteractionState(postId, action, active, countDelta = 0, { pending = false } = {}) {
  sautiCardsForPost(postId).forEach((card) => {
    const button = card.querySelector(`[data-sauti-action="${action}"]`);
    if (!button) return;
    syncPostActionButton(button, action, active, { pending });
    const count = button.querySelector('[data-count-for]');
    if (count && countDelta) {
      setEngagementCount(count, Math.max(0, Number(count.dataset.rawCount || 0) + countDelta));
    }
  });
}

async function refreshPostInteractionControls(postId) {
  const [
    { data: post, error: postError },
    { data: likeRows, error: likeError },
    { data: repostRows, error: repostError },
    { data: savedRows, error: savedError },
  ] = await Promise.all([
    supabase
      .from('social_posts')
      .select('like_count, dislike_count, comment_count, repost_count')
      .eq('id', postId)
      .maybeSingle(),
    supabase
      .from('social_post_reactions')
      .select('post_id,reaction_type')
      .eq('post_id', postId)
      .eq('user_id', currentMemberId),
    supabase
      .from('social_reposts')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', currentMemberId),
    supabase
      .from('social_saved_posts')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', currentMemberId),
  ]);

  if (postError || likeError || repostError || savedError || !post) return;
  const viewerReaction = likeRows?.[0]?.reaction_type || null;
  const liked = viewerReaction === 'like';
  const reposted = Boolean(repostRows?.length);
  const saved = Boolean(savedRows?.length);

  document.querySelectorAll('.sauti-card').forEach((card) => {
    if (card.dataset.postId !== postId) return;

    const values = {
      like: post.like_count,
      comments: post.comment_count,
      repost: post.repost_count,
    };
    Object.entries(values).forEach(([action, count]) => {
      const button = card.querySelector(`[data-sauti-action="${action}"]`);
      const countNode = button?.querySelector('[data-count-for]');
      if (countNode) setEngagementCount(countNode, count);
    });

    const likeButton = card.querySelector('[data-sauti-action="like"]');
    syncPostActionButton(likeButton, 'like', liked);

    const repostButton = card.querySelector('[data-sauti-action="repost"]');
    syncPostActionButton(repostButton, 'repost', reposted);

    const saveButton = card.querySelector('[data-sauti-action="save"]');
    syncPostActionButton(saveButton, 'save', saved);

    if (card.classList.contains('comment-card')) {
      syncCommentReactionCard(card, {
        reaction: viewerReaction,
        like_count: post.like_count,
        dislike_count: post.dislike_count,
      });
    }
  });
}

function createCommentNode(comment) {
  const author = profileValue(comment.author) || {};
  const username = String(author.username || 'member');
  const displayName = String(author.display_name || username || 'SautiLink member');

  const row = document.createElement('article');
  row.className = 'sauti-comment';
  row.dataset.commentId = comment.id;

  const avatar = document.createElement('a');
  avatar.href=memberProfilePath(username);
  avatar.className = 'sauti-comment-avatar';
  renderProfileAvatar(avatar, author, displayName);

  const main = document.createElement('div');
  main.className = 'sauti-comment-main';

  const head = document.createElement('div');
  head.className = 'sauti-comment-head';
  const name = document.createElement('a');
  name.className='sauti-card-name';name.href=memberProfilePath(username);
  name.append(verifiedNameNode(displayName, Boolean(author.is_verified), author.verification_badge_type));
  const link = document.createElement('a');
  link.href = memberProfilePath(username);
  link.textContent = `@${username}`;
  const time = document.createElement('time');
  time.dateTime = String(comment.created_at || '');
  time.textContent = formatSautiTime(comment.created_at);
  head.append(name, link, time);

  const body=createCollapsibleText(comment.body||'',{className:'sauti-comment-body'});

  if (comment.author_id === currentMemberId) {
    const remove = document.createElement('button');
    remove.className = 'sauti-comment-delete';
    remove.type = 'button';
    remove.dataset.deleteComment = comment.id;
    remove.dataset.postId = comment.post_id;
    remove.textContent = 'Delete';
    head.append(remove);
  } else {
    const report = document.createElement('button');
    report.className = 'sauti-comment-report';
    report.type = 'button';
    report.dataset.reportComment = comment.id;
    report.dataset.reportLabel = `Report comment by @${username}`;
    report.textContent = 'Report';
    head.append(report);
  }

  main.append(head, body);
  row.append(avatar, main);
  return row;
}

async function loadComments(postId, panel) {
  const list = panel.querySelector('[data-comment-list]');
  list.replaceChildren();
  const loading = document.createElement('p');
  loading.className = 'sauti-comment-empty';
  loading.textContent = 'Loading comments…';
  list.append(loading);

  const { data, error } = await supabase
    .from('social_post_comments')
    .select('id, post_id, author_id, body, created_at, author:social_profiles!social_post_comments_author_id_fkey(username, display_name, avatar_key, updated_at, is_discoverable, is_verified, verification_badge_type)')
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(50);

  list.replaceChildren();
  if (error) {
    const state = document.createElement('p');
    state.className = 'sauti-comment-empty';
    state.textContent = 'Comments could not load.';
    list.append(state);
    return;
  }

  if (!data?.length) {
    const state = document.createElement('p');
    state.className = 'sauti-comment-empty';
    state.textContent = 'No comments yet.';
    list.append(state);
    return;
  }

  data.forEach((comment) => list.append(createCommentNode(comment)));
}

async function toggleComments(card) {
  const panel = card.querySelector('.sauti-comments');
  panel.hidden = !panel.hidden;
  if (!panel.hidden) await loadComments(card.dataset.postId, panel);
}

async function toggleLike(card, button) {
  const postId = card.dataset.postId;
  if (!postId || button.dataset.pending === 'true') return;
  const active = button.dataset.active === 'true';
  const liked = !active;
  setPostInteractionState(postId, 'like', liked, liked ? 1 : -1, { pending: true });
  try {
    await socialMutation(`/api/social/posts/${postId}/like`, {
      method: active ? 'DELETE' : 'POST',
    });
    setPostInteractionPending(postId, 'like', false);
    void refreshPostInteractionControls(postId);
  } catch (error) {
    setPostInteractionState(postId, 'like', active, liked ? -1 : 1);
    showToast(error?.message || 'Like could not be updated.', 'error');
  }
}

async function toggleRepost(card, button) {
  const postId = card.dataset.postId;
  if (!postId || button.dataset.pending === 'true') return;
  const active = button.dataset.active === 'true';
  const reposted = !active;
  setPostInteractionState(postId, 'repost', reposted, reposted ? 1 : -1, { pending: true });
  try {
    await socialMutation(`/api/social/posts/${postId}/repost`, {
      method: active ? 'DELETE' : 'POST',
    });
    setPostInteractionPending(postId, 'repost', false);
    void refreshPostInteractionControls(postId);
    showToast(active ? 'Repost removed.' : 'Post reposted.');
  } catch (error) {
    setPostInteractionState(postId, 'repost', active, reposted ? -1 : 1);
    showToast(error?.message || 'Repost could not be updated.', 'error');
  }
}

async function toggleSave(card, button) {
  const postId = card.dataset.postId;
  if (!postId || !currentMemberId || button.dataset.pending === 'true') return;

  const active = button.dataset.active === 'true';
  const saved = !active;
  setPostInteractionState(postId, 'save', saved, 0, { pending: true });
  try {
    let error = null;
    if (active) {
      ({ error } = await supabase
        .from('social_saved_posts')
        .delete()
        .eq('user_id', currentMemberId)
        .eq('post_id', postId));
    } else {
      ({ error } = await supabase
        .from('social_saved_posts')
        .insert({ user_id: currentMemberId, post_id: postId }));
    }

    if (error && !(error.code === '23505' && !active)) throw error;
    setPostInteractionPending(postId, 'save', false);
    void refreshPostInteractionControls(postId);
    if (!savedSurface.hidden && active) {
      savedSurface.querySelectorAll(`.sauti-card[data-post-id="${postId}"]`).forEach((savedCard) => savedCard.remove());
      const hasSavedPosts = byId('saved-sauti-feed').childElementCount > 0;
      byId('saved-empty').hidden = hasSavedPosts;
    }
    showToast(active ? 'Removed from Saved.' : card.classList.contains('comment-card') ? 'Comment saved.' : 'Post saved.');
  } catch {
    setPostInteractionState(postId, 'save', active);
    showToast('Saved state could not be updated.', 'error');
  }
}

function conversationPath(postId) {
  return postId
    ? `/post/${encodeURIComponent(postId)}`
    : '/home';
}

function fullPostPath(postId) {
  return `${conversationPath(postId)}?view=post`;
}

function shortVideoPath(postId = '') {
  return postId
    ? `/videos/${encodeURIComponent(postId)}`
    : '/videos';
}

function readShortVideoRoute(pathname = window.location.pathname) {
  const match = pathname.match(/^(?:\/app)?\/videos(?:\/([^/]+))?\/?$/);
  if (!match) return null;
  if (!match[1]) return { invalid: false, postId: '' };
  try {
    const postId = decodeURIComponent(match[1]).toLowerCase();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(postId)
      ? { invalid: false, postId }
      : { invalid: true, postId: '' };
  } catch {
    return { invalid: true, postId: '' };
  }
}

function sautiShareUrl(postId) {
  return new URL(conversationPath(postId), window.location.origin).href;
}

async function copyShareText(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const helper = document.createElement('textarea');
  helper.value = value;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.opacity = '0';
  document.body.append(helper);
  helper.select();
  const copied = document.execCommand('copy');
  helper.remove();
  if (!copied) throw new Error('COPY_FAILED');
}

async function shareSautiLink(card, button) {
  const postId = card.dataset.postId;
  if (!postId) return;

  const url = sautiShareUrl(postId);
  button.disabled = true;
  try {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'SautiLink',
          text: 'View this post on SautiLink',
          url,
        });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }

    await copyShareText(url);
    showToast('Post link copied.');
  } catch {
    showToast('This post link could not be shared.', 'error');
  } finally {
    button.disabled = false;
  }
}

async function shareShortVideoLink(postId, button) {
  if (!postId || button?.disabled) return;
  const url = new URL(shortVideoPath(postId), window.location.origin).href;
  if (button) button.disabled = true;
  try {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'SautiLink Short Video',
          text: 'Watch this short video on SautiLink',
          url,
        });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    await copyShareText(url);
    showToast('Video link copied.');
  } catch {
    showToast('This video link could not be shared.', 'error');
  } finally {
    if (button) button.disabled = false;
  }
}

document.addEventListener('sautilink:share-short-video', (event) => {
  void shareShortVideoLink(event.detail?.postId || '', event.detail?.button || null);
});

function homeAuthorCards(authorId) {
  return [...byId('stream-feed').querySelectorAll('.sauti-card')]
    .filter((card) => card.dataset.authorId === authorId);
}

function setHomeAuthorFollowState(authorId, following, { pending = false } = {}) {
  homeAuthorCards(authorId).forEach((card) => {
    const slot = card.querySelector('.post-music-slot');
    if (following) slot?.querySelector('.post-suggested-label')?.remove();
    else if(slot?.dataset.suggestedEligible==='true'&&!slot.querySelector('.post-suggested-label')){const tag=document.createElement('span');tag.className='post-suggested-label';tag.textContent='Suggested for you';slot.append(tag);}
    if (slot) slot.classList.toggle('has-three-rows', slot.childElementCount === 3);
    const button = card.querySelector('[data-home-follow]');
    if (!button) return;
    button.dataset.following = String(following);
    button.setAttribute('aria-pressed', String(following));
    button.classList.toggle('following', following);
    button.textContent = following ? 'Following' : 'Follow';
    button.disabled = pending;
    button.setAttribute('aria-busy', String(pending));
  });
}

async function toggleHomeAuthorFollow(card) {
  const authorId = card?.dataset.authorId;
  const username = card?.dataset.authorUsername;
  const button = card?.querySelector('[data-home-follow]');
  if (!authorId || !username || !button || button.disabled) return;

  const wasFollowing = button.dataset.following === 'true';
  const following = !wasFollowing;
  setHomeAuthorFollowState(authorId, following, { pending: true });
  try {
    await socialMutation(`/api/social/follow/${encodeURIComponent(username)}`, {
      method: following ? 'POST' : 'DELETE',
    });
    if (currentMember) {
      currentMember.following_count = Math.max(
        0,
        Number(currentMember.following_count || 0) + (following ? 1 : -1),
      );
    }
    setHomeAuthorFollowState(authorId, following);
    void refreshCurrentSocialCounts();
    showToast(following ? `You’re now following @${username}.` : `You unfollowed @${username}.`);
  } catch (error) {
    setHomeAuthorFollowState(authorId, wasFollowing);
    showToast(error?.message || 'Follow state could not be changed.', 'error');
  }
}

function closeHomePostMenus(except = null) {
  document.querySelectorAll('[data-home-post-menu-panel]').forEach((menu) => {
    if (menu === except) return;
    menu.hidden = true;
    menu.closest('[data-home-post-menu]')
      ?.querySelector('[data-home-post-menu-toggle]')
      ?.setAttribute('aria-expanded', 'false');
  });
}

function toggleHomePostMenu(card) {
  const menu = card?.querySelector('[data-home-post-menu-panel]');
  const toggle = card?.querySelector('[data-home-post-menu-toggle]');
  if (!menu || !toggle) return;
  const willOpen = menu.hidden;
  closeHomePostMenus(menu);
  menu.hidden = !willOpen;
  toggle.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) menu.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
}

function dismissTransientMenusOnScroll() {
  if (document.querySelector('[data-home-post-menu-toggle][aria-expanded="true"]')) closeHomePostMenus();
  if (openCommentMenuShell) closeCommentMenus();

  const profilePopover = byId('profile-more-popover');
  if (profilePopover && !profilePopover.hidden) {
    profilePopover.hidden = true;
    byId('profile-more-button')?.setAttribute('aria-expanded', 'false');
  }

  document.querySelectorAll('.messages-wa-thread-menu[open]').forEach((menu) => {
    menu.open = false;
  });
  document.querySelectorAll('.sauti-video-quality-menu:not([hidden])').forEach((menu) => {
    menu.hidden = true;
    menu.closest('.sauti-video-quality')?.setAttribute('aria-expanded', 'false');
  });

  const categoryOptions = byId('professional-category-options');
  if (categoryOptions && !categoryOptions.hidden) {
    categoryOptions.hidden = true;
    byId('professional-category-search')?.setAttribute('aria-expanded', 'false');
  }
}

function setHomeAuthorInterestState(authorId, interested) {
  homeAuthorCards(authorId).forEach((card) => {
    card.dataset.interested = String(interested);
    const action = card.querySelector('[data-home-post-action="interested"]');
    if (!action) return;
    action.classList.toggle('active', interested);
    action.querySelector('.sauti-head-menu-state')?.remove();
    if (interested) {
      const state = document.createElement('span');
      state.className = 'sauti-head-menu-state';
      state.textContent = '✓';
      state.setAttribute('aria-label', 'Selected');
      action.append(state);
    }
  });
}

function prioritizeHomeAuthorCards(authorId) {
  const feed = byId('stream-feed');
  const authorCards = homeAuthorCards(authorId);
  const firstRegularCard = [...feed.querySelectorAll('.sauti-card')]
    .find((card) => card.dataset.interested !== 'true' && card.dataset.authorId !== authorId);
  authorCards.forEach((card) => feed.insertBefore(card, firstRegularCard || null));
  syncHomeFeedVideoPlayback();
}

async function toggleHomeAuthorInterest(card, button) {
  const authorId = card?.dataset.authorId;
  const username = card?.dataset.authorUsername;
  if (!authorId || !username || !currentMemberId || !button || button.disabled) return;

  const wasInterested = card.dataset.interested === 'true';
  const interested = !wasInterested;
  button.disabled = true;
  setHomeAuthorInterestState(authorId, interested);
  try {
    const query = interested
      ? supabase.from('social_feed_author_interests').upsert(
        { user_id: currentMemberId, author_id: authorId },
        { onConflict: 'user_id,author_id' },
      )
      : supabase.from('social_feed_author_interests').delete()
        .eq('user_id', currentMemberId)
        .eq('author_id', authorId);
    const { error } = await query;
    if (error) throw error;
    if (interested) prioritizeHomeAuthorCards(authorId);
    showToast(interested
      ? `You’ll see more posts from @${username} in Home.`
      : `@${username} is back to standard Home ranking.`);
  } catch {
    setHomeAuthorInterestState(authorId, wasInterested);
    showToast('This Home preference could not be saved.', 'error');
  } finally {
    homeAuthorCards(authorId).forEach((authorCard) => {
      const action = authorCard.querySelector('[data-home-post-action="interested"]');
      if (action) action.disabled = false;
    });
  }
}

async function hideHomeAuthorPosts(card, button) {
  const authorId = card?.dataset.authorId;
  const username = card?.dataset.authorUsername;
  if (!authorId || !username || !button || button.disabled) return;
  button.disabled = true;
  try {
    await safetyRequest(`/api/safety/mute/${encodeURIComponent(username)}`, { method: 'POST' });
    await supabase
      .from('social_feed_author_interests')
      .delete()
      .eq('user_id', currentMemberId)
      .eq('author_id', authorId);
    homeAuthorCards(authorId).forEach((authorCard) => authorCard.remove());
    const hasRows = byId('stream-feed').childElementCount > 0;
    byId('stream-empty').hidden = hasRows;
    syncHomeFeedVideoPlayback();
    showToast(`Posts from @${username} won’t appear in Home. You can undo this in Settings.`);
  } catch (error) {
    button.disabled = false;
    showToast(error?.message || 'This Home preference could not be saved.', 'error');
  }
}

async function handleHomePostMenuAction(card, button) {
  const action = button.dataset.homePostAction;
  const username = card?.dataset.authorUsername;
  closeHomePostMenus();
  if (!card || !action) return;

  if (action === 'view-profile' && username) {
    window.history.pushState({}, '', memberProfilePath(username));
    void applyLocationRoute();
    return;
  }
  if (action === 'interested') {
    await toggleHomeAuthorInterest(card, button);
    return;
  }
  if (action === 'not-interested') {
    await hideHomeAuthorPosts(card, button);
    return;
  }
  if (action === 'copy-link') {
    try {
      await copyShareText(sautiShareUrl(card.dataset.postId));
      showToast('Post link copied.');
    } catch {
      showToast('This post link could not be copied.', 'error');
    }
    return;
  }
  if (action === 'report') {
    openReportDialog('post', card.dataset.postId, `Report post by @${username}`);
  }
}

function openSautiTarget(postId) {
  if (!postId) return;
  window.history.pushState({}, '', conversationPath(postId));
  void applyLocationRoute();
}

async function submitComment(form) {
  const postId = form.dataset.commentForm;
  const textarea = form.elements.body;
  const submit = form.querySelector('[type="submit"]');
  const body = textarea.value.trim();
  if (!body) return;
  if (body.length > 500) return showToast('Comments must be 500 characters or fewer.', 'error');

  submit.disabled = true;
  try {
    await socialMutation(`/api/social/posts/${postId}/comments`, {
      method: 'POST',
      body: { body },
    });
    textarea.value = '';
    const panel = form.closest('.sauti-comments');
    await loadComments(postId, panel);
    await refreshPostInteractionControls(postId);
  } catch (error) {
    showToast(error?.message || 'Comment could not be shared.', 'error');
  } finally {
    submit.disabled = false;
  }
}

async function deleteComment(commentId, postId, button) {
  button.disabled = true;
  try {
    await socialMutation(`/api/social/comments/${commentId}`, { method: 'DELETE' });
    const panel = button.closest('.sauti-comments');
    await loadComments(postId, panel);
    await refreshPostInteractionControls(postId);
  } catch (error) {
    showToast(error?.message || 'Comment could not be deleted.', 'error');
    button.disabled = false;
  }
}

async function returnHomeAfterPost(postId, memberId) {
  if (currentMemberId !== memberId) return;
  closeSautiComposer({ restoreFocus: false, syncUrl: false });
  activeHomeFeed = 'for-you';
  streamRequest += 1;
  streamLoading = false;
  window.history.replaceState({}, '', '/home');
  showMemberSurface('stream', { syncUrl: false });
  window.dispatchEvent(new Event('sautilink:routechange'));
  window.scrollTo({ top: 0, behavior: 'auto' });
  await loadStream({ reset: true });
  if (currentMemberId !== memberId || !postId || streamSurface.hidden || activeHomeFeed !== 'for-you') return;
  const feed = byId('stream-feed');
  if ([...feed.querySelectorAll('.sauti-card')].some((card) => card.dataset.postId === postId)) return;
  // Read the published row through the viewer's normal RLS before placing their
  // fresh post above the feed. A ranked feed may otherwise omit a new own post.
  const result = await supabase.from('social_posts').select(THREAD_POST_SELECT).eq('id', postId).eq('author_id', memberId).maybeSingle();
  if (result.error || !result.data || currentMemberId !== memberId || streamSurface.hidden || activeHomeFeed !== 'for-you') return;
  const rows = await hydrateDirectPosts([result.data]);
  if (currentMemberId !== memberId || streamSurface.hidden || activeHomeFeed !== 'for-you') return;
  const card = rows[0] && createSautiCard(rows[0]);
  if (card) { feed.prepend(card); byId('stream-empty').hidden = true; }
}

async function shareSauti() {
  if (!currentMember) return;
  const publishingMemberId = currentMemberId;
  const textarea = byId('sauti-body');
  const submit = byId('sauti-submit');
  const message = byId('sauti-message');
  const audienceValue = byId('sauti-audience').value || 'public';
  const replyAccess = byId('sauti-reply-access').value || 'everyone';
  const body = textarea.value.trim();
  const circleId = audienceValue.startsWith('circle:') ? audienceValue.slice(7) : '';
  if (circleId && musicComposer?.value) return setMessage(message, 'Remove audio or select a Home post audience.');
  const visibility = circleId ? 'circle' : audienceValue === 'followers' ? 'followers' : 'public';
  setMessage(message, '', '');

  if (!body && !composerMedia.length && !musicComposer?.value) return setMessage(message, 'Write something or add media before sharing.');
  if (composerMedia.length > 4) return setMessage(message, 'A post can include up to four media items.');
  if (composerMedia.some((item) => item.status !== 'ready' || !item.id)) {
    return setMessage(message, navigator.onLine ? 'Wait for media uploads to finish or retry the failed item.' : 'Media is waiting for connection.');
  }
  if (textarea.value.length > POST_BODY_LIMIT) return setMessage(message, `Post text must be ${POST_BODY_LIMIT} characters or fewer.`);
  if (replyAccess === 'mentioned' && !composerHasMention(textarea.value)) {
    return setMessage(message, 'Mention at least one SautiLink username or change who can comment.');
  }

  if (!navigator.onLine) {
    if (saveComposerDraft({ offline: true })) {
      setMessage(message, 'Saved as a device draft until you are online.', 'success');
    }
    return;
  }

  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  const previous = submit.textContent;
  const previousNodes = submit.childNodes ? [...submit.childNodes] : null;
  submit.textContent = 'Posting…';

  try {
    const headers = await currentAuthorizationHeader();
    if (!headers.Authorization) throw new Error('Sign in again before publishing a post.');
    if (currentMemberId !== publishingMemberId) return;
    const roomSnapshot = circleId ? { owner_id: publishingMemberId, body, visibility, circle_id: circleId, reply_access: replyAccess,
      media: composerMedia.map((item) => ({ id: item.id, alt_text: String(item.altText || '').trim() })) } : null;

    const publishSnapshot=roomSnapshot||{owner_id:publishingMemberId,body,visibility,reply_access:replyAccess,
      collaborator_id:collaborationComposer?.value||null,audio:musicComposer?.value||null,media:composerMedia.map(item=>({id:item.id,alt_text:String(item.altText||'').trim()}))};
    const response = await fetch('/api/sauti', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json',...(!circleId&&!collaborationComposer?.value&&composerMedia.length?{'X-SautiLink-Publish-Protocol':'atomic-media-v1'}:{}) },
      body: JSON.stringify({
        body,
        visibility,
        circle_id: circleId || null,
        reply_access: replyAccess,
        ...(musicComposer?.value && !circleId ? { audio: musicComposer.value } : {}),
        media: composerMedia.map((item) => ({
          id: item.id,
          alt_text: String(item.altText || '').trim(),
        })),
        client_request_id:roomPublishRequestId(publishSnapshot),
        ...(!circleId&&collaborationComposer?.value?{collaborator_id:collaborationComposer.value}:{}),
      }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) {
      throw new Error(payload?.error?.message || 'Your post could not be published.');
    }
    if (currentMemberId !== publishingMemberId) return;
    const roomOutcome = circleId ? roomPublishOutcome(response, payload) : null;
    confirmRoomPublishRequest(publishSnapshot);
    collaborationComposer?.clear();

    const audienceLabel = byId('sauti-audience').selectedOptions[0]?.textContent || 'SautiLink';
    clearComposerCurrent({ resetControls: true });
    if (roomOutcome?.pending) {
      setMessage(message, 'Submitted to Room admins for approval.', 'success');
      closeSautiComposer({ restoreFocus: false });
      showToast('Room post is awaiting approval.');
      return;
    }
    setMessage(message, circleId ? `Post published in ${audienceLabel}.` : 'Post published.', 'success');
    await returnHomeAfterPost(payload?.data?.post?.id, publishingMemberId).catch(() => {
      showToast('Your post was published. Home could not refresh; try refreshing the feed.', 'error');
    });
    showToast(circleId ? `Shared in ${audienceLabel}.` : visibility === 'followers' ? 'Followers-only post is live.' : 'Your post is live.');
  } catch (error) {
    setMessage(message, error?.message || 'Your post could not be published. Try again.');
  } finally {
    if(previousNodes)submit.replaceChildren(...previousNodes);else submit.textContent = previous;
    submit.removeAttribute('aria-busy');
    updateComposerState();
  }
}

async function deleteThreadComment(commentId, button) {
  if (!currentMember || !commentId) return;
  const conversation = activeSautiConversation;
  const memberId = currentMemberId;
  const viewRequestId = sautiConversationRequest;
  const ownsView = () => currentMemberId === memberId
    && activeSautiConversation === conversation
    && sautiConversationRequest === viewRequestId
    && !conversationSurface.hidden;
  if (!window.confirm('Delete this comment? This cannot be undone.')) return;

  const rootId = button.closest('.comment-card')?.dataset.rootPostId || activeSautiConversation?.rootId || '';
  button.disabled = true;
  try {
    await socialMutation(`/api/social/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
    if (ownsView()) {
      showToast('Comment deleted.');
      if (rootId) await loadConversation(rootId);
    }
  } catch (error) {
    if (ownsView()) {
      button.disabled = false;
      showToast(error?.message || 'This comment could not be deleted.', 'error');
    }
  }
}

async function deleteSauti(postId, button) {
  if (!currentMember || !postId) return;
  if (!window.confirm('Delete this post? This cannot be undone.')) return;

  const circleId = button.closest('.sauti-card')?.dataset.circleId || '';
  const previous = button.textContent;
  button.disabled = true;
  button.textContent = 'Deleting…';

  try {
    const headers = await currentAuthorizationHeader();
    if (!headers.Authorization) throw new Error('Sign in again before deleting a post.');

    const response = await fetch(`/api/sauti/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
      headers,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) {
      throw new Error(payload?.error?.message || 'This post could not be deleted.');
    }

    if (!conversationSurface.hidden && activeSautiConversation) {
      const rootId = activeSautiConversation.rootId;
      if (postId === rootId) {
        activeSautiConversation = null;
        showMemberSurface('stream');
      } else {
        window.history.replaceState({}, '', conversationPath(rootId));
        await loadConversation(rootId);
      }
    } else if (circleId && activeCircle?.circle?.id === circleId) {
      await loadCircleStream(circleId);
    } else if (!savedSurface.hidden) {
      await loadSavedSauti();
    } else if (!discoverSurface.hidden) {
      await loadDiscover();
    } else if (readSharedSautiTarget() === postId) {
      window.history.replaceState({}, '', conversationPath(postId));
      await loadConversation(postId);
    } else {
      await loadStream({ reset: true });
    }
    showToast('Post deleted.');
  } catch (error) {
    showToast(error?.message || 'This post could not be deleted.', 'error');
    button.disabled = false;
    button.textContent = previous;
  }
}

function safeWebsite(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (raw.length > 2048) throw new Error('Website must be 2,048 characters or fewer.');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Enter a complete website beginning with http:// or https://.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Enter a safe http:// or https:// website without embedded credentials.');
  }
  return url.href;
}

function profileValues(form) {
  const bio = form.bio.value.trim();
  const location = form.location.value.trim();
  if (bio.length > 500) throw new Error('Bio must be 500 characters or fewer.');
  if (location.length > 100) throw new Error('Location must be 100 characters or fewer.');
  return {
    bio,
    location: location || null,
    website_url: safeWebsite(form.website.value),
    is_discoverable: form.discoverable.checked,
  };
}

function clearProfileMediaUrl(slot) {
  const value = profileMediaObjectUrls[slot];
  profileMediaObjectUrls[slot] = '';
}

function updateProfileMediaControls() {
  const ownerActive = Boolean(
    renderedProfileOwner &&
    currentMember &&
    renderedProfileUsername === currentMember.username
  );

  const ready = profileMediaReady && ownerActive;
  byId('profile-avatar-upload-button').disabled = !ready;
  byId('profile-header-upload-button').disabled = !ready;
  byId('profile-avatar-remove-button').disabled = !ready || !profileMediaPresence.avatar;
  byId('profile-header-remove-button').disabled = !ready || !profileMediaPresence.header;

  const state = byId('profile-media-state');
  const status = byId('profile-media-status');
  state.textContent = profileMediaReady ? 'Ready' : 'Waiting';
  state.classList.toggle('ready', profileMediaReady);
  status.textContent = profileMediaReady
    ? 'Choose a photo, adjust the crop, and preview it before saving.'
    : 'Cloudflare R2 must be enabled before profile uploads can start.';
}

function resetProfileMediaVisuals(displayName) {
  profileMediaRenderRequest += 1;
  const letter = avatarLetter(displayName);
  for (const slot of ['avatar', 'header']) {
    clearProfileMediaUrl(slot);
    profileMediaPresence[slot] = false;
  }

  const avatarImage = byId('profile-avatar-image');
  avatarImage.hidden = true;
  avatarImage.removeAttribute('src');
  byId('profile-avatar').textContent = letter;

  const headerImage = byId('profile-header-image');
  headerImage.hidden = true;
  headerImage.removeAttribute('src');

  const avatarPreview = byId('profile-media-avatar-preview');
  avatarPreview.textContent = letter;
  avatarPreview.style.backgroundImage = '';

  const headerPreview = byId('profile-media-header-preview');
  headerPreview.style.backgroundImage = '';

  updateProfileMediaControls();
}

async function profileMediaHeaders() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  return session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};
}

async function loadProfileMedia(username,displayName) {
 const versions=profileImageVersions.get(username)||{},key=currentMemberId+':'+username+':'+(versions.avatar||'')+':'+(versions.header||'');
 if(profileMediaLoadedKey===key&&profileMediaReady&&['avatar','header'].every(slot=>profileImageCache.peek(username,slot,versions[slot]||'')!==undefined)){updateProfileMediaControls();return;}
 const sameProfile=profileMediaRenderKey.startsWith(currentMemberId+':'+username+':');const requestId=++profileMediaRenderRequest;profileMediaRenderKey=key;
 if(!sameProfile){for(const slot of ['avatar','header']){clearProfileMediaUrl(slot);profileMediaPresence[slot]=false;byId(slot==='avatar'?'profile-avatar-image':'profile-header-image').hidden=true;}
  byId('profile-avatar').textContent=avatarLetter(displayName);byId('profile-media-avatar-preview').textContent=avatarLetter(displayName);byId('profile-media-avatar-preview').style.backgroundImage='';byId('profile-media-header-preview').style.backgroundImage='';}
 updateProfileMediaControls();if(!profileMediaReady)return;
 let failed=false;
 await Promise.all(['avatar','header'].map(async slot=>{try{
  const objectUrl=await profileImageCache.get(username,slot,versions[slot]||'');if(requestId!==profileMediaRenderRequest||key!==profileMediaRenderKey)return;
  profileMediaObjectUrls[slot]=objectUrl||'';profileMediaPresence[slot]=!!objectUrl;const image=byId(slot==='avatar'?'profile-avatar-image':'profile-header-image'),preview=byId(slot==='avatar'?'profile-media-avatar-preview':'profile-media-header-preview');
  if(objectUrl){if(image.getAttribute('src')!==objectUrl)image.src=objectUrl;image.hidden=false;preview.textContent='';preview.style.backgroundImage=`url("${objectUrl}")`;}else{image.hidden=true;image.removeAttribute('src');preview.style.backgroundImage='';}
  updateProfileMediaControls();
 }catch{failed=true;}}));
 if(!failed&&requestId===profileMediaRenderRequest)profileMediaLoadedKey=key;
}

async function refreshProfileMediaCapability() {
  try {
    const response = await fetch('/api/profile-media/status', { cache: 'no-store' });
    const payload = await response.json().catch(() => null);
    profileMediaReady = Boolean(response.ok && payload?.data?.ready);
  } catch {
    profileMediaReady = false;
  }

  updateProfileMediaControls();
  if (profileMediaReady && renderedProfileUsername) {
    const displayName = byId('profile-display-name').textContent || renderedProfileUsername;
    await loadProfileMedia(renderedProfileUsername, displayName);
  }
}

function setProfileMediaBusy(slot, busy, label = '') {
  const button = byId(`profile-${slot}-upload-button`);
  const remove = byId(`profile-${slot}-remove-button`);
  if (!button.dataset.defaultLabel) button.dataset.defaultLabel = button.textContent;
  button.textContent = busy ? label : button.dataset.defaultLabel;
  button.disabled = busy || !profileMediaReady;
  remove.disabled = busy || !profileMediaReady || !profileMediaPresence[slot];
}

function validateProfileMediaFile(slot, file) {
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const limit = slot === 'avatar' ? 5 * 1024 * 1024 : 8 * 1024 * 1024;
  if (!file || !allowed.has(file.type)) return 'Use a JPEG, PNG or WebP image.';
  if (file.size < 1 || file.size > limit) {
    return slot === 'avatar' ? 'Profile photos must be 5 MB or smaller.' : 'Header images must be 8 MB or smaller.';
  }
  return '';
}

async function refreshCurrentMemberAvatar() {
  if (!currentMemberId) return;
  const { data, error } = await supabase
    .from('social_profiles')
    .select('id,username,display_name,avatar_key,updated_at')
    .eq('id', currentMemberId)
    .maybeSingle();
  if (error || !data) return;
  currentMember = { ...currentMember, ...data };
  const displayName = currentMember.display_name || currentMember.full_name || currentMember.username;
  renderProfileAvatar(byId('member-avatar'), currentMember, displayName);
  if (byId('composer-author-name')) byId('composer-author-name').textContent = displayName;
  renderProfileAvatar(byId('rail-avatar'), currentMember, displayName);
}

async function uploadProfileMedia(slot, file) {
  const message = byId('profile-media-message');
  setMessage(message, '', '');

  if (!profileMediaReady) return setMessage(message, 'Profile media is waiting for Cloudflare R2 to be enabled.');
  if (!renderedProfileOwner || !currentMember || renderedProfileUsername !== currentMember.username) {
    return setMessage(message, 'Only the profile owner can change profile media.');
  }

  const issue = validateProfileMediaFile(slot, file);
  if (issue) return setMessage(message, issue);

  setProfileMediaBusy(slot, true, 'Uploading…');
  try {
    const headers = await profileMediaHeaders();
    if (!headers.Authorization) throw new Error('AUTH_REQUIRED');

    const body = new FormData();
    body.append('slot', slot);
    body.append('file', file);

    const response = await fetch('/api/profile-media/upload', {
      method: 'POST',
      headers,
      body,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) {
      throw new Error(payload?.error?.message || 'The image could not be uploaded.');
    }

    setMessage(message, slot === 'avatar' ? 'Profile photo updated.' : 'Header image updated.', 'success');
    profileImageCache.invalidate(currentMember.username);profileMediaRenderKey='';
    await loadProfileMedia(currentMember.username, currentMember.display_name || currentMember.full_name || currentMember.username);
    if (slot === 'avatar') await refreshCurrentMemberAvatar();
  } catch (error) {
    setMessage(message, error?.message === 'AUTH_REQUIRED'
      ? 'Sign in again before changing profile media.'
      : (error?.message || 'The image could not be uploaded. Try again.'));
  } finally {
    setProfileMediaBusy(slot, false);
  }
}

async function removeProfileMedia(slot) {
  const message = byId('profile-media-message');
  setMessage(message, '', '');

  if (!profileMediaReady || !renderedProfileOwner || !currentMember) return;

  const button = byId(`profile-${slot}-remove-button`);
  button.disabled = true;
  const previous = button.textContent;
  button.textContent = 'Removing…';

  try {
    const headers = await profileMediaHeaders();
    if (!headers.Authorization) throw new Error('AUTH_REQUIRED');

    const response = await fetch('/api/profile-media/remove', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) {
      throw new Error(payload?.error?.message || 'The image could not be removed.');
    }

    setMessage(message, slot === 'avatar' ? 'Profile photo removed.' : 'Header image removed.', 'success');
    profileImageCache.invalidate(currentMember.username);profileMediaRenderKey='';
    await loadProfileMedia(currentMember.username, currentMember.display_name || currentMember.full_name || currentMember.username);
    if (slot === 'avatar') await refreshCurrentMemberAvatar();
  } catch (error) {
    setMessage(message, error?.message === 'AUTH_REQUIRED'
      ? 'Sign in again before changing profile media.'
      : (error?.message || 'The image could not be removed. Try again.'));
  } finally {
    button.textContent = previous;
    updateProfileMediaControls();
  }
}

function setProfileSafetyButtonLabel(button, label) {
  const labelNode = button?.querySelector('[data-profile-safety-label]');
  if (labelNode) labelNode.textContent = label;
  else if (button) button.textContent = label;
}

function syncProfileMoreMenuVisibility() {
  const menu = byId('profile-more-menu');
  const popover = byId('profile-more-popover');
  const trigger = byId('profile-more-button');
  if (!menu || !popover || !trigger) return;
  const hasVisibleAction = [...menu.querySelectorAll('.profile-safety-button')].some((button) => !button.hidden);
  menu.hidden = !hasVisibleAction;
  if (!hasVisibleAction) {
    popover.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }
}

async function loadProfileSafetyState(profile, owner) {
  const reportButton = byId('profile-report-button');
  const muteButton = byId('profile-mute-button');
  const blockButton = byId('profile-block-button');
  const messageButton = byId('profile-message-button');

  const hidden = owner || !currentMember || !profile?.id;
  reportButton.hidden = hidden;
  muteButton.hidden = hidden;
  blockButton.hidden = hidden;
  messageButton.hidden = hidden;
  syncProfileMoreMenuVisibility();
  messageButton.disabled = false;
  messageButton.dataset.peerId = profile?.id || '';
  messageButton.dataset.username = profile?.username || '';
  reportButton.disabled = false;
  muteButton.disabled = false;
  blockButton.disabled = false;
  muteButton.classList.remove('muted');
  muteButton.dataset.muted = 'false';
  muteButton.dataset.username = profile?.username || '';
  setProfileSafetyButtonLabel(muteButton, 'Mute');
  blockButton.classList.remove('blocked');
  blockButton.dataset.blocked = 'false';
  blockButton.dataset.username = profile?.username || '';
  setProfileSafetyButtonLabel(blockButton, 'Block');

  if (hidden) return;

  reportButton.dataset.targetId = profile.id;
  reportButton.dataset.username = profile.username || '';

  const [blockResult, muteResult] = await Promise.allSettled([
    safetyRequest(`/api/safety/block/${encodeURIComponent(profile.username)}`),
    safetyRequest(`/api/safety/mute/${encodeURIComponent(profile.username)}`),
  ]);

  if (blockResult.status === 'fulfilled') {
    const blocked = Boolean(blockResult.value.blocked_by_you);
    blockButton.dataset.blocked = String(blocked);
    blockButton.classList.toggle('blocked', blocked);
    setProfileSafetyButtonLabel(blockButton, blocked ? 'Unblock' : 'Block');

    if (blocked) {
      const followButton = byId('profile-follow-button');
      followButton.hidden = true;
      followButton.disabled = true;
      messageButton.hidden = true;
      messageButton.disabled = true;
      muteButton.hidden = true;
      muteButton.disabled = true;
    }
  } else {
    blockButton.hidden = true;
  }

  if (muteResult.status === 'fulfilled' && !muteButton.hidden) {
    const muted = Boolean(muteResult.value.muted_by_you);
    muteButton.dataset.muted = String(muted);
    muteButton.classList.toggle('muted', muted);
    setProfileSafetyButtonLabel(muteButton, muted ? 'Unmute' : 'Mute');
  } else if (muteResult.status === 'rejected') {
    muteButton.hidden = true;
  }
  syncProfileMoreMenuVisibility();
}

async function toggleProfileMute() {
  const button = byId('profile-mute-button');
  const username = button.dataset.username;
  if (!username || button.hidden) return;

  const muted = button.dataset.muted === 'true';
  if (!muted && !window.confirm(`Mute @${username}? Their posts, reposts and notifications will be hidden from you. Following and direct messages stay available.`)) {
    return;
  }

  button.disabled = true;
  try {
    await safetyRequest(`/api/safety/mute/${encodeURIComponent(username)}`, {
      method: muted ? 'DELETE' : 'POST',
    });
    await Promise.all([
      loadStream({ reset: true }),
      loadDiscover(),
      loadNotifications(),
      refreshMessageBadge(),
    ]);
    await loadDiscoverableProfile(username);
    showToast(muted ? `@${username} unmuted.` : `@${username} muted.`);
  } catch (error) {
    showToast(error?.message || 'Mute state could not be changed.', 'error');
    button.disabled = false;
  }
}

async function toggleProfileBlock() {
  const button = byId('profile-block-button');
  const username = button.dataset.username;
  if (!username || button.hidden) return;

  const blocked = button.dataset.blocked === 'true';
  if (!blocked && !window.confirm(`Block @${username}? You will no longer see each other's posts or interactions, new direct messages will stop, and existing follows between you will be removed.`)) {
    return;
  }

  button.disabled = true;
  try {
    await safetyRequest(`/api/safety/block/${encodeURIComponent(username)}`, {
      method: blocked ? 'DELETE' : 'POST',
    });
    await refreshCurrentSocialCounts();
    await Promise.all([
      loadStream({ reset: true }),
      loadDiscover(),
      loadNotifications(),
      refreshMessageBadge(),
    ]);
    await loadDiscoverableProfile(username);
    showToast(blocked ? `@${username} unblocked.` : `@${username} blocked.`);
  } catch (error) {
    showToast(error?.message || 'Block state could not be changed.', 'error');
    button.disabled = false;
  }
}

async function loadProfileFollowState(profile, owner) {
  const requestId = ++profileFollowStateRequest;
  const button = byId('profile-follow-button');
  const unavailable = owner || !currentMember || !profile?.id;
  button.hidden = true;
  button.disabled = false;
  button.dataset.pending = 'false';
  button.classList.remove('following');
  button.dataset.following = 'false';
  button.dataset.username = profile?.username || '';
  button.dataset.profileId = profile?.id || '';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-busy', 'false');
  button.textContent = 'Follow';

  if (unavailable) return;

  const { data, error } = await supabase
    .from('social_follows')
    .select('follower_id')
    .eq('follower_id', currentMemberId)
    .eq('followed_id', profile.id)
    .maybeSingle();

  if (requestId !== profileFollowStateRequest || error) return;

  const following = Boolean(data);
  button.hidden = false;
  button.dataset.following = String(following);
  button.setAttribute('aria-pressed', String(following));
  button.classList.toggle('following', following);
  button.textContent = following ? 'Following' : 'Follow';
}

function setProfileFollowState(profileId, following, { followerCount = null, pending = false } = {}) {
  if (renderedProfileId === profileId) {
    const button = byId('profile-follow-button');
    button.dataset.following = String(following);
    button.dataset.pending = String(pending);
    button.setAttribute('aria-pressed', String(following));
    button.setAttribute('aria-busy', String(pending));
    button.classList.toggle('following', following);
    button.textContent = following ? 'Following' : 'Follow';
    if (followerCount !== null) {
      byId('profile-followers-count').textContent = String(Math.max(0, Number(followerCount) || 0));
    }
  }
  setHomeAuthorFollowState(profileId, following);
}

async function reconcileVisibleProfileFollowerCount(profileId, mutationVersion) {
  const { data, error } = await supabase
    .from('social_profiles')
    .select('followers_count')
    .eq('id', profileId)
    .maybeSingle();
  if (!error && data && renderedProfileId === profileId && mutationVersion === profileFollowMutationVersion) {
    byId('profile-followers-count').textContent = String(Number(data.followers_count || 0));
  }
}

async function toggleProfileFollow() {
  const button = byId('profile-follow-button');
  const username = button.dataset.username;
  const profileId = button.dataset.profileId || renderedProfileId;
  if (!username || !profileId || button.hidden || button.dataset.pending === 'true') return;
  const wasFollowing = button.dataset.following === 'true';
  const following = !wasFollowing;
  profileFollowStateRequest += 1;
  const mutationVersion = ++profileFollowMutationVersion;
  const previousFollowerCount = Number(byId('profile-followers-count').textContent || 0);
  const nextFollowerCount = Math.max(0, previousFollowerCount + (following ? 1 : -1));

  setProfileFollowState(profileId, following, {
    followerCount: nextFollowerCount,
    pending: true,
  });
  if (currentMember) {
    currentMember.following_count = Math.max(
      0,
      Number(currentMember.following_count || 0) + (following ? 1 : -1),
    );
  }

  try {
    await socialMutation(`/api/social/follow/${encodeURIComponent(username)}`, {
      method: following ? 'POST' : 'DELETE',
    });
    setProfileFollowState(profileId, following, { followerCount: nextFollowerCount });
    void reconcileVisibleProfileFollowerCount(profileId, mutationVersion);
    showToast(following ? 'Following.' : 'Unfollowed.');
  } catch (error) {
    if (currentMember) {
      currentMember.following_count = Math.max(
        0,
        Number(currentMember.following_count || 0) + (following ? -1 : 1),
      );
    }
    setProfileFollowState(profileId, wasFollowing, { followerCount: previousFollowerCount });
    showToast(error?.message || 'Follow state could not be changed.', 'error');
  }
}

function renderProfile(profile, { owner = true } = {}) {
  visibleProfileSummary={username:profile.username,display_name:profile.display_name,created_at:profile.created_at,is_verified:profile.is_verified,verification_badge_type:profile.verification_badge_type,is_discoverable:profile.is_discoverable,professional_category_slug:profile.professional_category_slug};
  const displayName = profile.display_name || profile.full_name || profile.username;
  const username = profile.username;
  const bio = String(profile.bio || '').trim();
  const location = String(profile.location || '').trim();
  const website = String(profile.website_url || '').trim();

  renderedProfileOwner = owner;
  profileImageVersions.set(username,{avatar:profile.avatar_key||'',header:profile.header_key||''});
  renderedProfileUsername = username;
  renderedProfileId = profile.id || '';
  if (!profileSurface.hidden) viewTitle.textContent = '';
  profileSurface.dataset.profileOwner = String(owner);
  byId('profile-card').hidden = false;
  byId('profile-route-state').hidden = true;
  byId('profile-edit-button').hidden = !owner;
  byId('profile-settings-button').hidden = !owner;
  byId('profile-avatar').textContent = avatarLetter(displayName);
  byId('profile-display-name').textContent = displayName;
  byId('profile-username').textContent = `@${username}`;
  configureProfileVerificationBadge(profile, { owner });
  byId('profile-followers-count').textContent = String(Number(profile.followers_count || 0));
  byId('profile-following-count').textContent = String(Number(profile.following_count || 0));
  const profileVisibility = byId('profile-visibility');
  const profileVisibilityLabel = profileVisibility.querySelector('b') || profileVisibility;
  profileVisibilityLabel.textContent = owner
    ? (profile.is_discoverable ? 'Discoverable' : 'Visible only by direct access')
    : 'Public profile';
  profileVisibility.classList.toggle('private', owner && !profile.is_discoverable);
  byId('profile-bio').textContent = bio || (owner
    ? 'Add a short bio so people understand what your voice is about.'
    : 'This member has not added a bio yet.');
  byId('profile-bio').classList.toggle('empty', !bio);

  const locationNode = byId('profile-location');
  locationNode.hidden = !location;
  locationNode.querySelector('b').textContent = location;

  const websiteNode = byId('profile-website');
  let normalizedWebsite = '';
  if (website) {
    try {
      normalizedWebsite = safeWebsite(website);
    } catch {
      normalizedWebsite = '';
    }
  }
  websiteNode.hidden = !normalizedWebsite;
  websiteNode.href = normalizedWebsite || '#';
  websiteNode.querySelector('b').textContent = normalizedWebsite ? new URL(normalizedWebsite).hostname : '';

  void loadProfileMedia(username, displayName);
  void loadProfileFollowState(profile, owner)
    .then(() => loadProfileSafetyState(profile, owner))
    .catch(() => {
      byId('profile-follow-button').hidden = true;
      byId('profile-message-button').hidden = true;
      byId('profile-report-button').hidden = true;
      byId('profile-mute-button').hidden = true;
      byId('profile-block-button').hidden = true;
      syncProfileMoreMenuVisibility();
    });
}

function syncNotificationBadges(count = 0) {
  notificationSocialUnreadCount = Math.max(0, Number(count) || 0);
  notificationUnreadCount = notificationSocialUnreadCount + (currentMemberId ? announcementEngine.inboxItems('unread').length : 0);
  document.querySelectorAll('[data-notification-badge]').forEach((badge) => {
    badge.textContent = notificationUnreadCount > 50 ? '50+' : String(notificationUnreadCount);
    badge.hidden = notificationUnreadCount < 1;
  });
  globalThis.__sautilinkSetAppBadge?.(notificationUnreadCount);
}

async function refreshNotificationBadge() {
  if (!currentMemberId) {
    syncNotificationBadges(0);
    return;
  }

  const { count, error } = await supabase
    .from('social_notifications')
    .select('id', { count: 'exact', head: true })
    .not('notification_type', 'in', '(story_like,story_dislike)')
    .is('read_at', null);

  if (!error) syncNotificationBadges(count || 0);
}

function notificationCopy(notification, actorName, circleName = '', post) {
  if (notification.notification_type === 'safety' && notification.event_data?.privacy_event === 'export_ready') return ['SautiLink', ' Your private data export is ready. Open Settings → Your data to download it.'];
  if(notification.notification_type==='collaboration'){
    const actions={collaboration_invited:'invited you to collaborate on a post.',collaboration_accepted:'accepted your collaboration invitation.',collaboration_declined:'declined your collaboration invitation.',collaboration_left:'left your collaboration.',collaboration_removed:'ended this collaboration.'};
    return [actorName, ' '+(actions[notification.event_data?.event||notification.notification_event]||'updated a collaboration.')];
  }

  const actor = actorName || 'Someone';
  const circleLabel = circleName ? ` in ${circleName}` : ' in a Room';

  if (notification.notification_type === 'circle') {
    const circleCopy = {
      join_request: [actor, circleName ? ` requested to join ${circleName}.` : ' requested to join your Room.'],
      request_approved: [actor, circleName ? ` approved your request to join ${circleName}.` : ' approved your Room join request.'],
      request_declined: [actor, circleName ? ` declined your request to join ${circleName}.` : ' declined your Room join request.'],
      member_removed: [actor, circleName ? ` removed you from ${circleName}.` : ' removed you from a Room.'],
    };
    return circleCopy[notification.circle_event] || [actorName ? actor : 'SautiLink', ' sent you a Room update.'];
  }

  if (notification.notification_type === 'trending') {
    const count = Math.max(1, Number(notification.event_data?.post_count) || 1);
    const rank = Number(notification.event_data?.best_rank) || 0;
    return ['Congratulations! 🎉', ` ${count === 1 ? 'Your post' : `${count} of your posts`} made the Trending Charts${rank >= 1 && rank <= 20 ? ` · #${rank}` : ''}. Your voice is connecting people. Keep sharing!`];
  }
  const location = notification.circle_id ? circleLabel : '';
  const likedContent = notification.circle_id ? 'your message' : post?.parent_post_id ? 'your comment' : 'your post';
  const replyAction = post?.thread_depth === 1 || (!post?.thread_depth && !notification.circle_id) ? 'commented on your post'
    : post?.thread_depth > 1 ? 'replied to your comment' : 'replied in a conversation';
  const copy = {
    follow: [actor, ' followed you.'],
    following_post: [actor, ' shared a new post. Take a look and join the conversation.'],
    like: [actor, ` liked ${likedContent}${location}.`],
    reply: [actor, ` ${replyAction}${location}.`],
    mention: [actor, post?.id ? (post.parent_post_id ? ' tagged you in a comment.' : ' tagged you in a post.') : ' tagged you in a bio.'],
    save: [actor, ' saved your post.'],
    share: [actor, ' shared your post.'],
    reshare: [actor, notification.circle_id ? ` reposted your post${circleLabel}.` : ' reposted your post.'],
    safety: ['SautiLink', ' updated a moderation decision affecting your content.'],
  };
  return copy[notification.notification_type] || [actorName ? actor : 'SautiLink', ' sent you an update.'];
}

function renderNotificationItem(notification, actor, circle, post) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = `notification-item${notification.read_at ? '' : ' unread'}`;
  item.dataset.notificationId = String(notification.id);
  item.dataset.notificationType = String(notification.notification_type || '');
  if (post?.id && !notification.circle_id && !post.circle_id) item.dataset.notificationRoute = notificationPostDestination(notification, post);
  if (circle?.slug) item.dataset.circleSlug = circle.slug;

  const avatar = document.createElement('span');
  avatar.className = 'notification-avatar';
  renderProfileAvatar(avatar, actor, actor?.display_name || actor?.username || 'S');

  const copy = document.createElement('span');
  copy.className = 'notification-copy';

  const message = document.createElement('p');
  const [actorText, actionText] = notificationCopy(
    notification,
    notification.grouped_actor_label || (actor ? `@${actor.username}` : ''),
    circle?.name || '',
    post,
  );
  if (actor) {
    message.append(
      verifiedNameNode(actorText, Boolean(actor.is_verified), actor.verification_badge_type),
      document.createTextNode(actionText),
    );
  } else {
    const strong = document.createElement('strong');
    strong.textContent = actorText;
    message.append(strong, document.createTextNode(actionText));
  }

  const meta = document.createElement('span');
  meta.className = 'notification-meta';
  if (!notification.read_at) {
    const dot = document.createElement('i');
    dot.className = 'notification-unread-dot';
    dot.setAttribute('aria-hidden', 'true');
    meta.append(dot);
  }
  const time = document.createElement('time');
  time.dateTime = notification.created_at || '';
  time.textContent = formatSautiTime(notification.created_at);
  meta.append(time);

  copy.append(message, meta);
  item.append(avatar, copy);
  return item;
}

let memberStories=null;
let groupedNotificationInbox=null;
async function loadNotifications() {
  if(!groupedNotificationInbox)groupedNotificationInbox=installNotificationInbox({client:supabase,owner:()=>currentMemberId,
    renderItem:renderNotificationItem,badges:syncNotificationBadges,announcements:announcementEngine,
    completed:()=>memberSurfaceRetention.completed('notifications',currentMemberId)});
  await groupedNotificationInbox.load();
}

async function markNotificationRead(id,item) {
 if(!id||item?.classList.contains('unread')===false)return;
 const {error}=await supabase.rpc('social_notification_mark_group_read_v2',{p_head:String(id)});
 if(error){showToast('Notification could not be marked as read.','error');return;}
 const count=Number(item?.dataset.unreadCount)||1;
 item?.classList.remove('unread');item?.querySelector('.notification-unread-dot')?.remove();
 syncNotificationBadges(Math.max(0,notificationSocialUnreadCount-count));
 byId('notifications-mark-all').disabled=notificationUnreadCount<1;
}

async function markAllNotificationsRead() {
  const button = byId('notifications-mark-all');
  if (notificationUnreadCount < 1&&!announcementEngine.inboxItems('unread').length) return;
  button.disabled = true;
  const { error } = await supabase
    .from('social_notifications')
    .update({ read_at: new Date().toISOString() })
    .not('notification_type', 'in', '(story_like,story_dislike)')
    .is('read_at', null);

  if (error) {
    button.disabled = false;
    showToast('Notifications could not be marked as read.', 'error');
    return;
  }

  await announcementEngine.markInboxRead().catch(()=>showToast('Some notices could not be marked as read. Try again.','error'));
  syncNotificationBadges(0);
  byId('notifications-list').querySelectorAll('.notification-item.unread:not([data-announcement-id])').forEach((item) => {
    item.classList.remove('unread');
    item.querySelector('.notification-unread-dot')?.remove();
  });
}



function normalizeDiscoverQuery(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[%_]/g, '')
    .slice(0, 80);
}

function renderDiscoverProfile(profile) {
  const row = document.createElement('article');
  row.className = 'discover-profile-card';

  const displayName = profile.display_name || profile.username || 'SautiLink member';
  const avatar = document.createElement('span');
  avatar.className = 'avatar discover-profile-avatar';
  renderProfileAvatar(avatar, profile, displayName);

  const copy = document.createElement('div');
  copy.className = 'discover-profile-copy';

  const heading = document.createElement('div');
  heading.className = 'discover-profile-heading';
  const name = verifiedNameNode(displayName, Boolean(profile.is_verified), profile.verification_badge_type);
  const handle = document.createElement('span');
  handle.textContent = `@${profile.username}`;
  heading.append(name, handle);

  const bio = document.createElement('p');
  bio.textContent = String(profile.bio || '').trim() || 'Public SautiLink profile.';

  const meta = document.createElement('small');
  const followers = Number(profile.followers_count || 0);
  meta.textContent = profile.muted_by_you
    ? `Muted · ${followers} follower${followers === 1 ? '' : 's'}`
    : `${followers} follower${followers === 1 ? '' : 's'}`;

  copy.append(heading, bio, meta);

  const open = document.createElement('a');
  open.className = 'secondary-action discover-profile-open';
  open.href = memberProfilePath(profile.username);
  open.textContent = 'View profile';

  const actions=document.createElement('div');actions.className='discover-profile-actions';
  const follow=document.createElement('button');follow.type='button';follow.textContent='Follow';follow.setAttribute('aria-pressed','false');
  const viewer=currentMemberId;let following=false,busy=false;
  const sync=()=>{follow.textContent=following?'Following':'Follow';follow.setAttribute('aria-pressed',String(following));};
  void supabase.from('social_follows').select('followed_id').eq('follower_id',viewer).eq('followed_id',profile.id).maybeSingle().then(result=>{if(currentMemberId===viewer&&!busy&&!result.error){following=!!result.data;sync();}});
  follow.onclick=async()=>{if(busy||currentMemberId!==viewer)return;busy=true;const previous=following;following=!following;sync();follow.disabled=true;
   try{await socialMutation('/api/social/follow/'+encodeURIComponent(profile.username),{method:following?'POST':'DELETE'});}catch(error){if(currentMemberId===viewer){following=previous;sync();showToast(error.message||'Could not update follow.','error');}}finally{busy=false;follow.disabled=false;}};
  actions.append(open,follow);copy.append(actions);row.append(avatar,copy);
  return row;
}

async function loadDiscover(queryValue = byId('discover-query').value) {
  if (!currentMemberId) return;
  const memberId = currentMemberId;
  const requestId = ++discoverRequest;
  const query = normalizeDiscoverQuery(queryValue);
  const loading = byId('discover-loading');
  const errorState = byId('discover-error');
  const profileList = byId('discover-profile-list');
  const profileEmpty = byId('discover-profile-empty');
  const postFeed = byId('discover-sauti-feed');
  const postEmpty = byId('discover-sauti-empty');
  const retainRows = memberSurfaceRetention.owns('discover', memberId, query)
    && (profileList.childElementCount > 0 || postFeed.childElementCount > 0);

  byId('discover-query').value = query;
  loading.hidden = retainRows;
  errorState.hidden = true;
  profileEmpty.hidden = true;
  postEmpty.hidden = true;
  if (!retainRows) {
    profileList.replaceChildren();
    postFeed.replaceChildren();
  }

  try {
    const blockedPromise = supabase
      .from('social_blocks')
      .select('blocked_id')
      .eq('blocker_id', currentMemberId);

    const mutedPromise = supabase
      .from('social_mutes')
      .select('muted_id')
      .eq('muter_id', currentMemberId);

    const profileSelect = 'id, username, display_name, bio, avatar_key, updated_at, is_verified, verification_badge_type, followers_count, following_count';
    let profilePromise;

    if (query) {
      profilePromise = Promise.all([supabase.rpc('social_user_suggestions', { query_text: query, max_results: 24 })]);
    } else {
      profilePromise = Promise.all([
        supabase
          .from('social_profiles')
          .select(profileSelect)
          .eq('is_discoverable', true)
          .neq('id', currentMemberId)
          .order('followers_count', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(12),
        supabase.from('social_profiles').select(profileSelect).eq('is_discoverable',true).neq('id',currentMemberId).in('username',DISCOVERY_PRIORITY),
      ]);
    }

    let postQuery = supabase.from('social_posts').select(THREAD_POST_SELECT)
      .eq('visibility', 'public').is('circle_id', null).is('reply_to_post_id', null)
      .eq('post_status', 'published').is('deleted_at', null)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(30);
    if (query) postQuery = postQuery.ilike('body', `%${query}%`);

    const [blockedResult, mutedResult, profileResults, postResult] = await Promise.all([
      blockedPromise,
      mutedPromise,
      profilePromise,
      postQuery,
    ]);

    if (requestId !== discoverRequest || currentMemberId !== memberId) return;
    if (blockedResult.error || mutedResult.error || postResult.error || profileResults.some((result) => result.error)) {
      throw blockedResult.error || mutedResult.error || postResult.error || profileResults.find((result) => result.error)?.error;
    }

    const blockedIds = new Set((blockedResult.data || []).map((row) => row.blocked_id));
    const mutedIds = new Set((mutedResult.data || []).map((row) => row.muted_id));
    const profileMap = new Map();
    profileResults.forEach((result) => {
      (result.data || []).forEach((profile) => {
        if (blockedIds.has(profile.id) || profileMap.has(profile.id)) return;
        if (!query && mutedIds.has(profile.id)) return;
        profileMap.set(profile.id, { ...profile, muted_by_you: mutedIds.has(profile.id) });
      });
    });

    const profileRows = (query?[...profileMap.values()]:prioritizeProfiles([...profileMap.values()])).slice(0,16).map(renderDiscoverProfile);

    const publicPosts = (postResult.data || [])
      .filter((post) => !blockedIds.has(post.author_id) && !mutedIds.has(post.author_id));
    const hydrated = await hydrateDirectPosts(publicPosts);
    if (requestId !== discoverRequest || currentMemberId !== memberId) return;
    profileList.replaceChildren(...profileRows);
    profileEmpty.hidden = profileList.childElementCount > 0;
    reconcilePostCards(postFeed,hydrated,{create:createSautiCard,update:updateRetainedPostCard});
    postEmpty.hidden = postFeed.childElementCount > 0;
    memberSurfaceRetention.completed('discover', memberId, query);

    const next = new URL(window.location.href);
    if (/^\/app\/discover\/?$/.test(next.pathname)) {
      if (query) next.searchParams.set('q', query);
      else next.searchParams.delete('q');
      window.history.replaceState({}, '', `${next.pathname}${next.search}`);
    }
  } catch {
    if (requestId !== discoverRequest || currentMemberId !== memberId) return;
    errorState.hidden = false;
    profileList.replaceChildren();
    postFeed.replaceChildren();
  } finally {
    if (requestId === discoverRequest && currentMemberId === memberId) loading.hidden = true;
  }
}

async function loadSavedSauti() {
  if (!currentMemberId) return;
  const memberId = currentMemberId;
  const requestId = ++savedRequest;
  const loading = byId('saved-loading');
  const errorState = byId('saved-error');
  const empty = byId('saved-empty');
  const feed = byId('saved-sauti-feed');
  const retainRows = memberSurfaceRetention.owns('saved', memberId) && feed.childElementCount > 0;

  loading.hidden = retainRows;
  errorState.hidden = true;
  empty.hidden = true;
  if (!retainRows) feed.replaceChildren();

  try {
    const { data: saves, error: saveError } = await supabase
      .from('social_saved_posts')
      .select('post_id, saved_at')
      .eq('user_id', currentMemberId)
      .order('saved_at', { ascending: false })
      .limit(100);

    if (saveError) throw saveError;
    if (requestId !== savedRequest || currentMemberId !== memberId) return;

    const saveRows = saves || [];
    const postIds = saveRows.map((row) => row.post_id);
    if (!postIds.length) {
      feed.replaceChildren();
      memberSurfaceRetention.completed('saved', memberId);
      empty.hidden = false;
      return;
    }

    const { data: posts, error: postError } = await supabase
      .from('social_posts')
      .select('id, author_id, circle_id, visibility, reply_access, quote_post_id, parent_post_id, root_post_id, thread_depth, audience_owner_id, body, audio_selection, edit_count, edited_at, created_at, like_count, dislike_count, comment_count, repost_count, author:social_profiles!social_posts_author_id_fkey(username, display_name, avatar_key, updated_at, is_discoverable, is_verified, verification_badge_type), '+COLLABORATION_POST_SELECT)
      .in('id', postIds);

    if (postError) throw postError;
    if (requestId !== savedRequest || currentMemberId !== memberId) return;

    const postMap = new Map((posts || []).map((post) => [post.id, post]));
    const orderedPosts = saveRows
      .map((save) => postMap.get(save.post_id))
      .filter(Boolean);
    const hydrated = await hydrateDirectPosts(orderedPosts);

    if (requestId !== savedRequest || currentMemberId !== memberId) return;
    reconcilePostCards(feed,hydrated,{create:createSautiCard,update:updateRetainedPostCard});
    empty.hidden = feed.childElementCount > 0;
    memberSurfaceRetention.completed('saved', memberId);
  } catch(error) {
    if (requestId !== savedRequest || currentMemberId !== memberId) return;
    errorState.hidden = false;
    if(!retainRows||['42501','PGRST301'].includes(error?.code)||[401,403].includes(error?.status))feed.replaceChildren();
  } finally {
    if (requestId === savedRequest && currentMemberId === memberId) loading.hidden = true;
  }
}

function readSharedSautiTarget(url = window.location.href) {
  try {
    const value = new URL(url).searchParams.get('sauti') || '';
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
      ? value.toLowerCase()
      : '';
  } catch {
    return '';
  }
}

let sharedPostRequest=0;
async function loadSharedSautiTarget(postId) {
 if(!currentMemberId||!postId)return;
 const memberId=currentMemberId,requestId=++sharedPostRequest;
 const surface=byId('post-surface'),feed=byId('shared-post-feed'),loading=byId('shared-post-loading'),errorState=byId('shared-post-error'),errorCopy=byId('shared-post-error-copy');
 const retained=surface.dataset.owner===memberId&&surface.dataset.postId===postId&&feed.childElementCount>0;
 setMemberNavigation('post');if(!retained)feed.replaceChildren();surface.dataset.owner=memberId;surface.dataset.postId=postId;
 loading.hidden=retained;errorState.hidden=true;
 const owns=()=>requestId===sharedPostRequest&&currentMemberId===memberId;
 try{
  const result=await supabase.from('social_posts').select(THREAD_POST_SELECT).eq('id',postId).maybeSingle();
  if(!owns())return;if(result.error)throw result.error;
  if(!result.data){feed.replaceChildren();errorCopy.textContent='This post is unavailable, private, deleted, or outside your access.';errorState.hidden=false;return;}
  const rows=await hydrateDirectPosts([result.data]);if(!owns())return;
  reconcilePostCards(feed,rows,{create:createSautiCard,update:updateRetainedPostCard});
 }catch(error){if(!owns())return;if(['42501','PGRST301'].includes(error?.code)||[401,403].includes(error?.status))feed.replaceChildren();errorCopy.textContent=retained?'This post could not refresh. Try again.':'This post could not be opened. Try again.';errorState.hidden=false;}
 finally{if(owns())loading.hidden=true;}
}
window.addEventListener('sautilink:member-account',()=>{const surface=byId('post-surface');if(surface.dataset.owner!==currentMemberId){sharedPostRequest++;byId('shared-post-feed').replaceChildren();surface.dataset.owner='';surface.dataset.postId='';surface.hidden=true;}});
window.addEventListener('sautilink:refresh-post',()=>{const surface=byId('post-surface');if(!surface.hidden&&surface.dataset.postId)void loadSharedSautiTarget(surface.dataset.postId);});

function readConversationRoute(pathname = window.location.pathname) {
  const match = pathname.match(/^(?:\/post|\/app\/sauti)\/([^/]+)\/?$/);
  if (!match) return null;

  try {
    const postId = decodeURIComponent(match[1]).toLowerCase();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(postId)
      ? {
        invalid: false,
        postId,
        viewPost: new URL(window.location.href).searchParams.get('view') === 'post'
          || (pathname.startsWith('/post/') && new URL(window.location.href).searchParams.get('view') !== 'comments'),
        fromNotification: new URL(window.location.href).searchParams.get('from') === 'notification',
      }
      : { invalid: true, postId: '' };
  } catch {
    return { invalid: true, postId: '' };
  }
}

function threadDraftKey(rootId = activeSautiConversation?.rootId || '') {
  return currentMemberId && rootId
    ? `${THREAD_DRAFT_PREFIX}${currentMemberId}:${rootId}`
    : '';
}

function readThreadDraft(rootId) {
  const key = threadDraftKey(rootId);
  if (!key) return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function writeThreadDraft(value, rootId = activeSautiConversation?.rootId || '') {
  const key = threadDraftKey(rootId);
  if (!key) return;
  try {
    if (!value) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Thread drafts are optional when device storage is unavailable.
  }
}

function conversationPostById(postId) {
  return activeSautiConversation?.postMap?.get(postId)?.post || null;
}

function conversationItemById(postId) {
  return activeSautiConversation?.postMap?.get(postId) || null;
}

function conversationAuthorLabel(post) {
  const author = authorFromPost(post) || {};
  return author.display_name || author.username || 'SautiLink member';
}

function setConversationReplyTarget(post, { persistDraft = true } = {}) {
  if (!activeSautiConversation || !post?.id) return false;
  activeSautiConversation.replyTargetId = post.id;
  const item = conversationItemById(post.id);
  const canComment = canCurrentMemberComment(post, item?.authorFollowsViewer);
  activeSautiConversation.canReply = canComment;
  const compose = byId('conversation-reply-compose');
  const restriction = byId('conversation-reply-restriction');
  compose.hidden = !canComment;
  restriction.hidden = canComment;
  restriction.textContent = canComment ? '' : commentRestrictionNotice(post);
  byId('conversation-reply-body').placeholder = post.id === activeSautiConversation.rootId
    ? 'Write a comment…'
    : `Reply to ${conversationAuthorLabel(post)}…`;
  if (canComment && persistDraft && post.id !== activeSautiConversation.rootId) {
    const username = authorFromPost(post)?.username;
    const field = byId('conversation-reply-body');
    if (username) {
      const text = field.value.replace(/^@[a-z0-9._]+\s*/i, '');
      field.value = `@${username} ${text}`.slice(0, 500);
    }
  }
  updateConversationReplyState();
  if (canComment && persistDraft) persistThreadReplyDraft();
  return canComment;
}

function ensureThreadReplyRequestId() {
  if (!threadReplyRequestId) threadReplyRequestId = crypto.randomUUID();
  return threadReplyRequestId;
}

function persistThreadReplyDraft() {
  if (!activeSautiConversation?.rootId) return;
  const body = byId('conversation-reply-body').value;
  if (!body.trim()) {
    writeThreadDraft(null);
    return;
  }
  writeThreadDraft({
    body,
    targetId: activeSautiConversation.replyTargetId || activeSautiConversation.rootId,
    clientRequestId: ensureThreadReplyRequestId(),
    savedAt: new Date().toISOString(),
  });
}

function restoreThreadReplyDraft() {
  if (!activeSautiConversation?.rootId) return;
  const draft = readThreadDraft(activeSautiConversation.rootId);
  if (!draft?.body) {
    byId('conversation-reply-body').value = '';
    threadReplyRequestId = '';
    updateConversationReplyState();
    return;
  }

  byId('conversation-reply-body').value = String(draft.body || '').slice(0, 500);
  threadReplyRequestId = /^[0-9a-f-]{36}$/i.test(String(draft.clientRequestId || ''))
    ? String(draft.clientRequestId).toLowerCase()
    : crypto.randomUUID();

  const target = conversationPostById(draft.targetId)
    || conversationPostById(activeSautiConversation.focusId)
    || conversationPostById(activeSautiConversation.rootId);
  if (target) setConversationReplyTarget(target);
  updateConversationReplyState();
}

function updateConversationReplyState() {
  const body = byId('conversation-reply-body');
  const submit = byId('conversation-reply-submit');
  if (!body || !submit) return;

  const length = body.value.length;
  const hasBody = Boolean(body.value.trim());
  submit.textContent = navigator.onLine ? 'Comment' : 'Save draft';
  submit.disabled = !currentMemberId
    || !activeSautiConversation?.replyTargetId
    || !activeSautiConversation?.canReply
    || Boolean(activeSautiConversation?.pendingReplyRequestId)
    || !hasBody
    || length > 500;
}

function threadRelevantScore(post) {
  const likes = Number(post.like_count || 0);
  const replies = Number(post.comment_count || 0);
  const ageHours = Math.max(0, (Date.now() - Date.parse(post.created_at || 0)) / 3600000);
  const recency = Math.max(0, 1 - ageHours / 72);
  return (likes * 2) + (replies * 3) + recency;
}

function threadSiblingSort(a, b) {
  const score = threadRelevantScore(b.post) - threadRelevantScore(a.post);
  if (score !== 0) return score;
  return Date.parse(b.post.created_at || 0) - Date.parse(a.post.created_at || 0);
}

function renderConversationThread() {
  const feed = byId('conversation-thread');
  const empty = byId('conversation-empty');
  feed.replaceChildren();

  if (!activeSautiConversation) {
    empty.hidden = false;
    return;
  }

  const { rootId, focusId, replyItems, expandedReplies } = activeSautiConversation;

  if (!replyItems.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  const children = new Map();
  replyItems.forEach((item) => {
    const parentId = item.post.parent_post_id || rootId;
    if (!children.has(parentId)) children.set(parentId, []);
    children.get(parentId).push(item);
  });
  children.forEach((items) => items.sort(threadSiblingSort));

  const appendItem = (item, container, visualDepth = 0, { orphan = false } = {}) => {
    const card = createCommentCard(item);
    if (!card) return;
    const group = document.createElement('div');
    group.className = 'comment-thread-group';
    if (orphan) card.classList.add('thread-orphan');
    if (item.post.id === focusId) card.classList.add('thread-focused');
    card.dataset.threadDepth = String(item.post.thread_depth || 0);
    group.append(card);
    container.append(group);

    const childItems = children.get(item.post.id) || [];
    if (!childItems.length) return;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'comment-replies-toggle';
    toggle.dataset.toggleCommentReplies = item.post.id;
    toggle.setAttribute('aria-controls', `comment-replies-${item.post.id}`);
    const isExpanded = expandedReplies.has(item.post.id);
    toggle.setAttribute('aria-expanded', String(isExpanded));
    toggle.textContent = `${isExpanded ? 'Hide' : 'View'} ${childItems.length} ${childItems.length === 1 ? 'reply' : 'replies'}`;
    const replies = document.createElement('div');
    replies.className = 'comment-replies';
    replies.classList.toggle('comment-replies-deep', visualDepth >= THREAD_RENDER_DEPTH);
    replies.id = `comment-replies-${item.post.id}`;
    replies.hidden = !isExpanded;
    childItems.forEach((child) => appendItem(child, replies, visualDepth + 1));
    group.append(toggle, replies);
  };

  (children.get(rootId) || []).forEach((item) => appendItem(item, feed, 0));

  const visibleIds = new Set(replyItems.map((item) => item.post.id));
  replyItems
    .filter((item) => item.post.parent_post_id !== rootId && !visibleIds.has(item.post.parent_post_id))
    .sort(threadSiblingSort)
    .forEach((item) => appendItem(item, feed, 0, { orphan: true }));
}

function toggleCommentReplies(button) {
  const parentId = button?.dataset.toggleCommentReplies;
  const group = button?.closest('.comment-thread-group');
  const replies = group?.querySelector(':scope > .comment-replies');
  if (!parentId || !replies || !activeSautiConversation) return;
  const opening = replies.hidden;
  replies.hidden = !opening;
  button.setAttribute('aria-expanded', String(opening));
  button.textContent = button.textContent.replace(opening ? 'View' : 'Hide', opening ? 'Hide' : 'View');
  if (opening) activeSautiConversation.expandedReplies.add(parentId);
  else activeSautiConversation.expandedReplies.delete(parentId);
}

async function loadConversation(postId) {
  if (!currentMemberId || !postId) return;
  const requestId = ++sautiConversationRequest;
  const loading = byId('conversation-loading');
  const errorState = byId('conversation-error');
  const errorCopy = byId('conversation-error-copy');
  const thread = byId('conversation-thread');

  byId('conversation-view-post').hidden = true;
  byId('conversation-toolbar-title').classList.remove('has-view-post');

  loading.hidden = false;
  errorState.hidden = true;
  byId('conversation-empty').hidden = true;
  thread.replaceChildren();
  thread.scrollTop = 0;
  byId('conversation-reply-compose').hidden = true;
  byId('conversation-reply-restriction').hidden = true;
  byId('conversation-reply-submit').removeAttribute('aria-busy');
  setMessage(byId('conversation-reply-message'), '', '');

  try {
    const { data: target, error: targetError } = await supabase
      .from('social_posts')
      .select(THREAD_POST_SELECT)
      .eq('id', postId)
      .maybeSingle();

    if (targetError) throw targetError;
    if (requestId !== sautiConversationRequest) return;
    if (!target) {
      errorCopy.textContent = 'This post is unavailable, private, deleted, or outside your access.';
      errorState.hidden = false;
      return;
    }

    const rootId = target.root_post_id || target.id;
    let root = target;
    if (target.id !== rootId) {
      const { data: rootRow, error: rootError } = await supabase
        .from('social_posts')
        .select(THREAD_POST_SELECT)
        .eq('id', rootId)
        .maybeSingle();
      if (rootError) throw rootError;
      if (!rootRow) {
        errorCopy.textContent = 'The original post for these comments is unavailable.';
        errorState.hidden = false;
        return;
      }
      root = rootRow;
    }

    const { data: replies, error: repliesError } = await supabase
      .from('social_posts')
      .select(THREAD_POST_SELECT)
      .eq('root_post_id', rootId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(120);
    if (repliesError) throw repliesError;

    // The first page is bounded; keep the requested reply visible even if it is older.
    const threadPosts = [root, ...(replies || [])];
    if (!threadPosts.some((post) => post.id === target.id)) threadPosts.push(target);
    const hydrated = await hydrateDirectPosts(threadPosts);
    if (requestId !== sautiConversationRequest) return;

    const rootItem = hydrated.find((item) => item.post.id === rootId);
    const replyItems = hydrated.filter((item) => item.post.id !== rootId);
    const postMap = new Map(hydrated.map((item) => [item.post.id, item]));

    const expandedReplies = activeSautiConversation?.rootId === rootId
      ? new Set(activeSautiConversation.expandedReplies)
      : new Set();
    // A direct link to a reply must reveal the chain that contains it.
    let ancestor = target;
    const visited = new Set();
    while (ancestor?.parent_post_id && ancestor.parent_post_id !== rootId && !visited.has(ancestor.parent_post_id)) {
      visited.add(ancestor.parent_post_id);
      expandedReplies.add(ancestor.parent_post_id);
      ancestor = postMap.get(ancestor.parent_post_id)?.post;
    }

    activeSautiConversation = {
      rootId,
      focusId: target.id,
      replyTargetId: target.id,
      rootItem,
      replyItems,
      postMap,
      expandedReplies,
    };

    const viewPost = byId('conversation-view-post');
    if (target.parent_post_id && readConversationRoute()?.fromNotification) {
      viewPost.href = fullPostPath(rootId);
      viewPost.hidden = false;
      byId('conversation-toolbar-title').classList.add('has-view-post');
    }

    renderConversationThread();
    const defaultTarget = postMap.get(target.id)?.post || rootItem.post;
    setConversationReplyTarget(defaultTarget, { persistDraft: false });
    restoreThreadReplyDraft();

    window.setTimeout(() => {
      const focused = byId('conversation-thread').querySelector('.thread-focused');
      if (focused && target.id !== rootId) focused.scrollIntoView({ block: 'center' });
    }, 0);
  } catch {
    if (requestId !== sautiConversationRequest) return;
    activeSautiConversation = null;
    errorCopy.textContent = 'Comments could not be opened.';
    errorState.hidden = false;
  } finally {
    if (requestId === sautiConversationRequest) loading.hidden = true;
  }
}

async function submitThreadReply() {
  if (!activeSautiConversation?.replyTargetId || !activeSautiConversation?.canReply
    || activeSautiConversation.pendingReplyRequestId || !currentMemberId) return;
  const conversation = activeSautiConversation;
  const memberId = currentMemberId;
  const viewRequestId = sautiConversationRequest;
  const rootId = conversation.rootId;
  const replyTargetId = conversation.replyTargetId;
  const sheetWasOpen = Boolean(memberCommentSheet?.isOpen);
  const sheetPostId = memberCommentSheet?.postId || '';
  const ownsView = () => currentMemberId === memberId
    && activeSautiConversation === conversation
    && sautiConversationRequest === viewRequestId
    && (sheetWasOpen
      ? Boolean(memberCommentSheet?.isOpen) && memberCommentSheet.postId === sheetPostId
      : !memberCommentSheet?.isOpen && !conversationSurface.hidden);
  const textarea = byId('conversation-reply-body');
  const submit = byId('conversation-reply-submit');
  const message = byId('conversation-reply-message');
  const draftBody = textarea.value;
  const body = draftBody.trim();
  setMessage(message, '', '');

  if (!body) return;
  if (textarea.value.length > 500) return setMessage(message, 'Comments must be 500 characters or fewer.');

  const clientRequestId = ensureThreadReplyRequestId();
  persistThreadReplyDraft();

  if (!navigator.onLine) {
    setMessage(message, 'Comment saved on this device. Send it when you are back online.', 'success');
    updateConversationReplyState();
    return;
  }

  conversation.pendingReplyRequestId = clientRequestId;
  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  const previous = submit.textContent;
  submit.textContent = 'Commenting…';

  try {
    await socialMutation(
      `/api/social/posts/${replyTargetId}/comments`,
      {
        method: 'POST',
        body: {
          body,
          client_request_id: clientRequestId,
        },
      },
    );

    // An older request may finish after dismissal or while another post is open.
    // Only its own saved draft can be consumed; newer text needs a new request ID.
    if (currentMemberId === memberId) {
      const savedDraft = readThreadDraft(rootId);
      if (savedDraft?.clientRequestId === clientRequestId) {
        if (savedDraft.body === draftBody && savedDraft.targetId === replyTargetId) {
          writeThreadDraft(null, rootId);
        } else {
          writeThreadDraft({ ...savedDraft, clientRequestId: crypto.randomUUID() }, rootId);
        }
      }
    }
    if (!ownsView()) return;
    if (textarea.value === draftBody && conversation.replyTargetId === replyTargetId) {
      textarea.value = '';
      threadReplyRequestId = '';
    } else {
      threadReplyRequestId = readThreadDraft(rootId)?.clientRequestId || crypto.randomUUID();
      persistThreadReplyDraft();
    }
    if (replyTargetId !== rootId) conversation.expandedReplies.add(replyTargetId);
    delete conversation.pendingReplyRequestId;
    submit.removeAttribute('aria-busy');
    if (!sheetWasOpen) window.history.replaceState({}, '', conversationPath(rootId));
    await loadConversation(rootId);
    showToast('Comment shared.');
  } catch (error) {
    if (ownsView()) setMessage(message, error?.message || 'This comment could not be shared.');
  } finally {
    if (conversation.pendingReplyRequestId === clientRequestId) delete conversation.pendingReplyRequestId;
    if (ownsView()) {
      submit.textContent = previous;
      submit.removeAttribute('aria-busy');
      updateConversationReplyState();
    }
  }
}

function messagePath(conversationId = '') {
  return conversationId
    ? `/messages/${encodeURIComponent(conversationId)}`
    : '/messages';
}

function readMessageRoute(pathname = window.location.pathname) {
  const match = pathname.match(/^(?:\/app)?\/messages(?:\/([^/]+))?\/?$/);
  if (!match) return null;
  if (!match[1]) return { invalid: false, conversationId: '' };

  try {
    const conversationId = decodeURIComponent(match[1]).toLowerCase();
    const messageId = new URLSearchParams(window.location.search).get('message') || '';
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(conversationId)
      ? { invalid: false, conversationId, messageId: /^[1-9]\d{0,18}$/.test(messageId) ? messageId : '' }
      : { invalid: true, conversationId: '' };
  } catch {
    return { invalid: true, conversationId: '' };
  }
}

function syncMessageBadges(count = 0) {
  messageUnreadCount = Math.max(0, Number(count) || 0);
  document.querySelectorAll('[data-message-badge]').forEach((badge) => {
    badge.textContent = messageUnreadCount > 99 ? '99+' : String(messageUnreadCount);
    badge.hidden = messageUnreadCount < 1;
  });
}

async function getDmInboxRows() {
  const [inboxResult, muteResult] = await Promise.all([
    supabase.rpc('dm_inbox_phase23'),
    supabase
      .from('social_mutes')
      .select('muted_id')
      .eq('muter_id', currentMemberId),
  ]);
  if (inboxResult.error) throw inboxResult.error;
  if (muteResult.error) throw muteResult.error;

  const mutedIds = new Set((muteResult.data || []).map((row) => row.muted_id));
  return (Array.isArray(inboxResult.data) ? inboxResult.data : []).map((row) => {
    const muted = mutedIds.has(row.peer_id);
    return {
      ...row,
      muted_by_you: muted,
      effective_unread_count: muted ? 0 : Number(row.unread_count || 0),
    };
  });
}

async function refreshMessageBadge() {
  if (!currentMemberId) {
    syncMessageBadges(0);
    return;
  }

  try {
    const rows = await getDmInboxRows();
    const unread = rows.reduce((sum, row) => sum + Number(row.effective_unread_count || 0), 0);
    syncMessageBadges(messageBadgesEnabled() ? unread : 0);
  } catch {
    // Keep the last known badge if the inbox read model is temporarily unavailable.
  }
}

function setMessageSearchLoading(loading) {
  const state = byId('messages-search-loading');
  if (state) state.hidden = !loading;
}

function filterMessageInbox() {
  const query = String(byId('messages-search').value || '').trim().toLowerCase();
  const list = byId('messages-inbox-list');
  const requestId = ++messagesSearchRequest;
  window.clearTimeout(messagesSearchTimer);
  setMessageSearchLoading(false);
  list.querySelectorAll('[data-message-account-id]').forEach((item) => item.remove());
  list.querySelectorAll('[data-conversation-id]').forEach((item) => {
    item.hidden = Boolean(query) && !item.dataset.messageSearch.includes(query);
  });
  byId('messages-empty').hidden = Boolean(query) || Boolean(list.querySelector('[data-conversation-id]'));

  const accountQuery = query.replace(/^@/, '').trim();
  if (accountQuery.length < 2 || !currentMemberId) return;
  setMessageSearchLoading(true);
  const inboxRequest = messagesRequest;
  messagesSearchTimer = window.setTimeout(() => {
    void searchMessageAccounts(accountQuery, requestId, inboxRequest);
  }, 250);
}

async function searchMessageAccounts(query, requestId, inboxRequest) {
  const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
  const profileSelect = 'id, username, display_name, avatar_key, updated_at, is_verified, verification_badge_type';
  let usernameResult;
  let nameResult;
  try {
    usernameResult = await supabase.rpc('social_user_suggestions', { query_text: query, max_results: 24 });
    nameResult = { data: [], error: null };
  } catch {
    if (requestId === messagesSearchRequest && inboxRequest === messagesRequest) setMessageSearchLoading(false);
    return;
  }

  if (requestId !== messagesSearchRequest || inboxRequest !== messagesRequest
      || byId('messages-inbox').hidden || !currentMemberId) return;
  setMessageSearchLoading(false);
  if (usernameResult.error || nameResult.error) return;

  const list = byId('messages-inbox-list');
  const knownPeers = new Set([...list.querySelectorAll('[data-conversation-id]')]
    .map((item) => item.dataset.peerId));
  const matches = new Map();
  [...(usernameResult.data || []), ...(nameResult.data || [])].forEach((peer) => {
    if (peer?.id && peer.id !== currentMemberId && !knownPeers.has(peer.id) && !matches.has(peer.id)) {
      matches.set(peer.id, peer);
    }
  });
  [...matches.values()].slice(0, 12).forEach((peer) => {
    const item = renderMessageInboxItem({ peer_id: peer.id, latest_body: 'Start a conversation' }, peer);
    delete item.dataset.conversationId;
    item.dataset.messageAccountId = peer.id;
    item.dataset.username = peer.username;
    item.querySelector('time')?.remove();
    list.append(item);
  });
}

function renderMessageInboxItem(row, peer) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = `message-inbox-item${Number(row.effective_unread_count || 0) > 0 ? ' unread' : ''}${row.muted_by_you ? ' muted' : ''}`;
  item.dataset.conversationId = row.conversation_id;
  item.dataset.peerId = row.peer_id;

  const displayName = peer?.display_name || peer?.username || 'SautiLink member';
  const username = peer?.username ? `@${peer.username}` : 'Private conversation';
  item.dataset.messageSearch = `${displayName} ${username}`.toLowerCase();

  const avatar = document.createElement('span');
  avatar.className = 'avatar message-inbox-avatar';
  renderProfileAvatar(avatar, peer, displayName);

  const copy = document.createElement('span');
  copy.className = 'message-inbox-copy';

  const top = document.createElement('span');
  top.className = 'message-inbox-top';
  const name = verifiedNameNode(
    displayName,
    Boolean(peer?.is_verified),
    peer?.verification_badge_type,
  );
  const handle = document.createElement('small');
  handle.textContent = row.muted_by_you ? `${username} · Muted` : username;
  top.append(name);

  const preview = document.createElement('span');
  preview.className = 'message-inbox-preview';
  const storyReply=/^Replied to your story\nhttps:\/\/sautilink\.com\/stories\/[0-9a-f-]{36}\n\n([\s\S]+)$/i.exec(String(row.latest_body||''));
  preview.textContent = storyReply?`Story reply: ${storyReply[1]}`:stickerPreviewText(row.latest_body)||'New conversation';

  copy.append(top, preview);

  const meta = document.createElement('span');
  meta.className = 'message-inbox-meta';
  const time = document.createElement('time');
  const timeValue = row.latest_sent_at || row.last_message_at;
  time.dateTime = timeValue || '';
  time.textContent = formatSautiTime(timeValue);
  meta.append(time);

  const unread = Number(row.effective_unread_count || 0);
  if (unread > 0) {
    const badge = document.createElement('b');
    badge.textContent = unread > 99 ? '99+' : String(unread);
    meta.append(badge);
  }

  item.append(avatar, copy, meta);
  return item;
}

async function loadMessagesInbox() {
  if (!currentMemberId) return;
  const requestId = ++messagesRequest;
  const memberId = currentMemberId;
  dmThreadSyncRequest += 1;
  activeConversation = null;
  disposeDmTimeline(byId('message-thread-feed'));
  const stopped = Promise.all([stopDmConversationRealtime(), stopDmPeerActivityPresence()]);

  const loading = byId('messages-loading');
  const errorState = byId('messages-error');
  const inbox = byId('messages-inbox');
  const list = byId('messages-inbox-list');
  const empty = byId('messages-empty');
  const retainRows = memberSurfaceRetention.owns('messages', memberId) && list.childElementCount > 0;

  byId('message-thread').hidden = true;
  inbox.hidden = false;
  loading.hidden = retainRows;
  setMessageSearchLoading(false);
  errorState.hidden = true;
  empty.hidden = true;
  if (!retainRows) list.replaceChildren();
  setMessage(byId('message-new-message'), '', '');

  try {
    await stopped;
    if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
    const rows = await getDmInboxRows();
    if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;

    const peerIds = [...new Set(rows.map((row) => row.peer_id).filter(Boolean))];
    let profiles = [];
    if (peerIds.length) {
      const { data } = await supabase
        .from('social_profiles')
        .select('id, username, display_name, avatar_key, updated_at, is_verified, verification_badge_type')
        .in('id', peerIds);
      profiles = data || [];
    }

    if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
    const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));
    list.replaceChildren();
    rows.forEach((row) => list.append(renderMessageInboxItem(row, profileMap.get(row.peer_id))));
    memberSurfaceRetention.completed('messages', memberId);

    empty.hidden = rows.length > 0;
    const unread = rows.reduce((sum, row) => sum + Number(row.effective_unread_count || 0), 0);
    syncMessageBadges(messageBadgesEnabled() ? unread : 0);
    filterMessageInbox();
  } catch {
    if (requestId !== messagesRequest || currentMemberId !== memberId) return;
    list.replaceChildren();
    errorState.hidden = false;
  } finally {
    if (requestId === messagesRequest && currentMemberId === memberId) loading.hidden = true;
  }
}

function renderDirectMessage(message) {
  const own = message.sender_id === currentMemberId;
  const deleted = Boolean(message.deleted_at);
  const row = document.createElement('article');
  row.className = `dm-message ${own ? 'own' : 'incoming'}${deleted ? ' deleted' : ''}`;
  row.dataset.messageId = String(message.id);
  row.dataset.sentAt = String(message.sent_at || '');
  row.dataset.ownMessage = String(own);

  const body = document.createElement('p');
  body.textContent = deleted ? 'Message deleted.' : String(message.body || '');

  const meta = document.createElement('span');
  meta.className = 'dm-message-meta';
  const time = document.createElement('time');
  time.dateTime = message.sent_at || '';
  time.textContent = formatSautiTime(message.sent_at);
  meta.append(time);

  if (!deleted) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'dm-message-action';
    if (own) {
      action.dataset.deleteDmMessage = String(message.id);
      action.textContent = 'Delete';
    } else {
      action.dataset.reportDmMessage = String(message.id);
      action.textContent = 'Report';
    }
    meta.append(action);
  }

  row.append(body, meta);
  return row;
}

async function renderPeerReadReceipt(conversationId, messages = []) {
  const presentationRequest = messagesRequest;
  const memberId = currentMemberId;
  const lastOwn = [...messages].reverse().find((message) => (
    message.sender_id === currentMemberId && !message.deleted_at
  ));
  if (!lastOwn) return;

  try {
    const { data, error } = await supabase.rpc('dm_peer_read_state_phase30', {
      p_conversation_id: conversationId,
    });
    if (error || activeConversation?.id !== conversationId || messagesRequest !== presentationRequest
      || currentMemberId !== memberId || messagesSurface.hidden || byId('message-thread').hidden) return;
    const peerReadAt = Array.isArray(data) ? data[0]?.peer_last_read_at : data?.peer_last_read_at;
    if (!peerReadAt || new Date(peerReadAt).getTime() < new Date(lastOwn.sent_at).getTime()) return;

    const row = byId('message-thread-feed').querySelector(`[data-message-id="${CSS.escape(String(lastOwn.id))}"]`);
    const meta = row?.querySelector('.dm-message-meta');
    if (!meta || meta.querySelector('.dm-read-receipt')) return;
    const seen = document.createElement('span');
    seen.className = 'dm-read-receipt';
    const receipt = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    receipt.setAttribute('class', 'dm-receipt-icon'); receipt.setAttribute('viewBox', '0 0 24 16'); receipt.setAttribute('aria-hidden', 'true');
    const ticks = document.createElementNS('http://www.w3.org/2000/svg', 'path'); ticks.setAttribute('d', 'm1 8 4 4L15 2M10 12l3 0L23 2'); receipt.append(ticks); seen.append(receipt);
    seen.setAttribute('aria-label', 'Read');
    seen.title = 'Read';
    meta.append(seen);
  } catch {
    // Read receipts are privacy-gated and non-critical.
  }
}

function updateMessageComposerState() {
  const textarea = byId('message-body');
  const submit = byId('message-send');
  const count = byId('message-body-count');
  const length = textarea.value.length;
  count.textContent = String(length);

  const unavailable = !activeConversation
    || activeConversation.blockedByYou
    || submit.dataset.sending === 'true'
    || textarea.disabled
    || !textarea.value.trim()
    || length > 500;
  submit.disabled = unavailable;
}

async function syncMessageThreadSafety(peer) {
  const conversationId = activeConversation?.id;
  const presentationRequest = messagesRequest;
  const memberId = currentMemberId;
  const muteButton = byId('message-thread-mute');
  const blockButton = byId('message-thread-block');
  const note = byId('message-delivery-note');
  const hasPeer = Boolean(peer?.username);

  for (const button of [muteButton, blockButton]) {
    button.hidden = !hasPeer;
    button.disabled = false;
    button.dataset.username = peer?.username || '';
  }
  muteButton.dataset.muted = 'false';
  muteButton.textContent = 'Mute';
  blockButton.dataset.blocked = 'false';
  blockButton.textContent = 'Block';

  if (!hasPeer) {
    note.textContent = 'Messaging may be unavailable if either account blocks the other.';
    return;
  }

  const [blockResult, muteResult] = await Promise.allSettled([
    safetyRequest(`/api/safety/block/${encodeURIComponent(peer.username)}`),
    safetyRequest(`/api/safety/mute/${encodeURIComponent(peer.username)}`),
  ]);
  if (activeConversation?.id !== conversationId || messagesRequest !== presentationRequest
    || currentMemberId !== memberId || messagesSurface.hidden || byId('message-thread').hidden) return;

  const blocked = blockResult.status === 'fulfilled'
    ? Boolean(blockResult.value.blocked_by_you)
    : false;
  const muted = muteResult.status === 'fulfilled'
    ? Boolean(muteResult.value.muted_by_you)
    : false;

  activeConversation.blockedByYou = blocked;
  activeConversation.mutedByYou = muted;

  if (blockResult.status === 'fulfilled') {
    blockButton.dataset.blocked = String(blocked);
    blockButton.textContent = blocked ? 'Unblock' : 'Block';
  } else {
    blockButton.hidden = true;
  }

  if (blocked) {
    muteButton.hidden = true;
  } else if (muteResult.status === 'fulfilled') {
    muteButton.dataset.muted = String(muted);
    muteButton.textContent = muted ? 'Unmute' : 'Mute';
  } else {
    muteButton.hidden = true;
  }

  byId('message-body').disabled = blocked;
  note.textContent = blocked
    ? 'You blocked this account. Existing history remains visible, but new messages are disabled.'
    : muted
      ? 'Muted. Messages still arrive, but this conversation does not add to your unread badge.'
      : 'Only this conversation can read these messages. Blocking either account stops new delivery.';
  updateMessageComposerState();
  if (blocked) void stopDmPeerActivityPresence();
  else if (activeConversation?.peerId) void startDmPeerActivityPresence(activeConversation.peerId);
}

async function markActiveConversationRead() {
  if (!activeConversation?.id || !currentMemberId) return;
  const { error } = await supabase
    .from('dm_conversation_states')
    .update({ last_read_at: new Date().toISOString(), hidden_at: null })
    .eq('conversation_id', activeConversation.id)
    .eq('user_id', currentMemberId);
  if (!error) void refreshMessageBadge();
}

function renderMessageThreadProfile(peer) {
  const displayName = peer?.display_name || peer?.username || 'SautiLink member';
  renderProfileAvatar(byId('message-thread-avatar'), peer, displayName);
  const threadName = byId('message-thread-name');
  threadName.replaceChildren(document.createTextNode(displayName));
  threadName.classList.toggle('verified', Boolean(peer?.is_verified));
  if (peer?.is_verified) {
    threadName.append(createVerificationBadge(
      normalizeVerificationBadgeType(peer.verification_badge_type) === 'team'
        ? 'Verified business, brand, organisation or entity'
        : 'Verified account',
      peer.verification_badge_type,
    ));
  }
  byId('message-thread-username').textContent = peer?.username ? `@${peer.username}` : 'Private conversation';
}

async function refreshActiveConversationProfile() {
  const conversationId = activeConversation?.id;
  const peerId = activeConversation?.peerId;
  const presentationRequest = messagesRequest;
  const memberId = currentMemberId;
  if (!conversationId || !peerId) return;
  const { data, error } = await supabase
    .from('social_profiles')
    .select('id, username, display_name, avatar_key, updated_at, is_verified, verification_badge_type')
    .eq('id', peerId)
    .maybeSingle();
  if (error || !data || activeConversation?.id !== conversationId || messagesRequest !== presentationRequest
    || currentMemberId !== memberId || messagesSurface.hidden || byId('message-thread').hidden) return;
  activeConversation.peer = data;
  renderMessageThreadProfile(data);
}

async function loadMessageThread(conversationId, notificationMessageId = '') {
  if (!currentMemberId || !conversationId) return;
  const requestId = ++messagesRequest;
  const memberId = currentMemberId;
  dmThreadSyncRequest += 1;
  activeConversation = null;
  const thread = byId('message-thread');
  const inbox = byId('messages-inbox');
  const loading = byId('message-thread-loading');
  const errorState = byId('message-thread-error');
  const feed = byId('message-thread-feed');
  const empty = byId('message-thread-empty');

  disposeDmTimeline(feed);
  inbox.hidden = true;
  thread.hidden = false;
  loading.hidden = false;
  setMessageSearchLoading(false);
  errorState.hidden = true;
  renderProfileAvatar(byId('message-thread-avatar'), null, 'Conversation');
  const threadName = byId('message-thread-name');
  threadName.replaceChildren(document.createTextNode('Conversation'));
  threadName.classList.remove('verified');
  byId('message-thread-username').textContent = 'Loading conversation…';
  resetDmActivityUI();
  byId('message-send').removeAttribute('aria-busy');
  byId('message-send').setAttribute('aria-label', 'Send message');
  delete byId('message-send').dataset.sending;
  empty.hidden = true;
  feed.replaceChildren();
  byId('message-body').value = '';
  byId('message-body').disabled = true;
  setMessage(byId('message-composer-message'), '', '');
  updateMessageComposerState();

  if (dmConversationRealtimeId && dmConversationRealtimeId !== conversationId) {
    await stopDmConversationRealtime();
  }
  if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
  const { data: conversation, error: conversationError } = await supabase
    .from('dm_conversations')
    .select('id, member_one_id, member_two_id, created_by, created_at, last_message_at')
    .eq('id', conversationId)
    .maybeSingle();

  if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
  if (conversationError || !conversation) {
    loading.hidden = true;
    errorState.hidden = false;
    activeConversation = null;
    return;
  }

  const peerId = conversation.member_one_id === currentMemberId
    ? conversation.member_two_id
    : conversation.member_one_id;

  const [profileResult, messageResult] = await Promise.all([
    supabase
      .from('social_profiles')
      .select('id, username, display_name, avatar_key, updated_at, is_verified, verification_badge_type')
      .eq('id', peerId)
      .maybeSingle(),
    supabase
      .from('dm_messages')
      .select('id, conversation_id, sender_id, body, sent_at, deleted_at')
      .eq('conversation_id', conversation.id)
      .order('sent_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(200),
  ]);

  if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
  if (messageResult.error) {
    loading.hidden = true;
    errorState.hidden = false;
    activeConversation = null;
    return;
  }

  const peer = profileResult.data || null;
  activeConversation = {
    id: conversation.id,
    peerId,
    peer,
    blockedByYou: false,
    mutedByYou: false,
  };

  renderMessageThreadProfile(peer);

  let messages = (messageResult.data || []).reverse();
  if (notificationMessageId && !messages.some((message) => String(message.id) === notificationMessageId)) {
    const aroundTarget = await fetchDmNotificationWindow(conversation.id, notificationMessageId);
    if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
    if (aroundTarget) messages = aroundTarget;
  }
  renderDmTimeline(feed, messages);
  empty.hidden = messages.length > 0;
  loading.hidden = true;
  scrollToDmMessage(feed, messages.some((message) => String(message.id) === notificationMessageId)
    ? notificationMessageId : '');

  byId('message-body').disabled = false;
  updateMessageComposerState();
  await markActiveConversationRead();
  if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
  await renderPeerReadReceipt(conversation.id, messages);
  if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
  await syncMessageThreadSafety(peer);
  if (requestId !== messagesRequest || currentMemberId !== memberId || messagesSurface.hidden) return;
  void startDmPeerActivityPresence(peerId);
  void startDmConversationRealtime(conversation.id);

}

async function openDirectConversation(peerId, username = '') {
  openAppOnlyFeature('Messages'); return;
  if (!currentMemberId || !peerId || peerId === currentMemberId) return;

  try {
    const { data, error } = await supabase.rpc('open_dm_conversation_phase23', {
      p_peer_id: peerId,
    });
    if (error || !data) throw error || new Error('DM_CONVERSATION_UNAVAILABLE');

    const path = messagePath(data);
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
    setMemberNavigation('messages');
    await loadMessageThread(data);
  } catch (error) {
    const provider = String(error?.message || '');
    const message = provider.includes('DM_PEER_UNAVAILABLE')
      ? `@${username || 'member'} is unavailable for a new conversation.`
      : provider.includes('DM_RECIPIENT_RESTRICTED')
        ? 'This member’s message privacy settings do not allow this conversation.'
        : provider.includes('42501') || provider.includes('DM_BLOCKED') || provider.includes('DM_CONVERSATION_UNAVAILABLE')
          ? 'Messaging is unavailable between these accounts.'
          : 'This conversation could not be opened.';
    showToast(message, 'error');
  }
}

async function startDirectMessageByUsername(usernameValue) {
  const username = normalizeUsername(usernameValue);
  const message = byId('message-new-message');
  setMessage(message, '', '');

  if (usernameError(username)) {
    setMessage(message, 'Enter a valid SautiLink username.');
    return;
  }
  if (username === currentMember?.username) {
    setMessage(message, 'You cannot start a conversation with yourself.');
    return;
  }

  const { data: peer, error } = await supabase
    .from('social_profiles')
    .select('id, username, display_name')
    .eq('username', username)
    .maybeSingle();

  if (error || !peer) {
    setMessage(message, 'That SautiLink member could not be found.');
    return;
  }

  await openDirectConversation(peer.id, peer.username);
}

async function sendDirectMessage() {
  if (!activeConversation?.id || !currentMemberId) return;
  const conversationId = activeConversation.id;
  const presentationRequest = messagesRequest;
  const memberId = currentMemberId;
  const textarea = byId('message-body');
  const submit = byId('message-send');
  const message = byId('message-composer-message');
  const draft = textarea.value;
  const body = draft.trim();
  setMessage(message, '', '');

  if (!body) return;
  if (Array.from(body).length > 500) return setMessage(message, 'Keep messages within 500 characters.');

  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  submit.dataset.sending = 'true';
  const previousLabel = submit.getAttribute('aria-label') || 'Send message';
  submit.setAttribute('aria-label', 'Sending message');

  try {
    const { error } = await supabase
      .from('dm_messages')
      .insert({
        conversation_id: activeConversation.id,
        sender_id: currentMemberId,
        body,
      });

    if (error) throw error;
    if (activeConversation?.id !== conversationId || currentMemberId !== memberId
      || messagesRequest !== presentationRequest) return;
    if (textarea.value === draft) textarea.value = '';
    updateMessageComposerState();
    await broadcastDmTyping(false);
    await syncActiveMessageThreadRealtime({ markRead: false });
  } catch (error) {
    if (activeConversation?.id !== conversationId || currentMemberId !== memberId
      || messagesRequest !== presentationRequest) return;
    const provider = String(error?.message || '');
    const copy = provider.includes('DM_RATE_LIMITED')
      ? 'You are sending messages too quickly. Try again shortly.'
      : provider.includes('DM_RECIPIENT_RESTRICTED')
        ? 'This member’s message privacy settings do not currently allow delivery.'
        : provider.includes('DM_BLOCKED') || String(error?.code || '') === '42501'
          ? 'Messaging is unavailable between these accounts.'
          : 'Your message could not be sent.';
    setMessage(message, copy);
  } finally {
    if (activeConversation?.id === conversationId && currentMemberId === memberId
      && messagesRequest === presentationRequest) {
      submit.removeAttribute('aria-busy');
      delete submit.dataset.sending;
      submit.setAttribute('aria-label', previousLabel);
      updateMessageComposerState();
    }
  }
}

async function editDirectMessage(messageId, body) {
  const conversationId = activeConversation?.id;
  const text = String(body || '').trim();
  if (!conversationId || !currentMemberId || !/^\d{1,20}$/.test(String(messageId))
    || !text || text.length > 4000) throw new Error('Invalid message edit.');

  const { data, error } = await supabase
    .from('dm_messages')
    .update({ body: text })
    .eq('id', messageId)
    .eq('conversation_id', conversationId)
    .eq('sender_id', currentMemberId)
    .eq('message_kind', 'text')
    .is('deleted_at', null)
    .select('id, body, edited_at')
    .maybeSingle();
  if (error) throw error;
  if (!data || activeConversation?.id !== conversationId) throw new Error('Message unavailable.');
  return data;
}

window.__sautilinkEditDirectMessage = editDirectMessage;

async function deleteDirectMessage(messageId, button) {
  if (!activeConversation?.id || !messageId) return;
  if (!window.confirm('Delete this message for both people? This cannot be undone.')) return;

  button.disabled = true;
  const { error } = await supabase
    .from('dm_messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('sender_id', currentMemberId);

  if (error) {
    button.disabled = false;
    showToast('This message could not be deleted.', 'error');
    return;
  }

  await syncActiveMessageThreadRealtime({ markRead: false });
  showToast('Message deleted.');
}

async function hideActiveConversation() {
  if (!activeConversation?.id || !currentMemberId) return;
  if (!window.confirm('Delete this conversation from your inbox? This only hides it for you. A new message will make it appear again.')) return;

  const { error } = await supabase
    .from('dm_conversation_states')
    .update({ hidden_at: new Date().toISOString() })
    .eq('conversation_id', activeConversation.id)
    .eq('user_id', currentMemberId);

  if (error) {
    showToast('This conversation could not be removed from your inbox.', 'error');
    return;
  }

  activeConversation = null;
  window.history.pushState({}, '', messagePath());
  await loadMessagesInbox();
  showToast('Conversation removed from your inbox.');
}

async function toggleMessageThreadMute() {
  if (!activeConversation?.peer?.username) return;
  const button = byId('message-thread-mute');
  const username = activeConversation.peer.username;
  const muted = button.dataset.muted === 'true';

  if (!muted && !window.confirm(`Mute @${username}? Messages will still arrive, but this conversation will not add to your unread badge and their public activity will be hidden from your feeds.`)) return;

  button.disabled = true;
  try {
    await safetyRequest(`/api/safety/mute/${encodeURIComponent(username)}`, {
      method: muted ? 'DELETE' : 'POST',
    });
    await Promise.all([
      syncMessageThreadSafety(activeConversation.peer),
      refreshMessageBadge(),
      refreshNotificationBadge(),
      loadStream({ reset: true }),
    ]);
    showToast(muted ? `@${username} unmuted.` : `@${username} muted.`);
  } catch (error) {
    button.disabled = false;
    showToast(error?.message || 'Mute state could not be changed.', 'error');
  }
}

async function toggleMessageThreadBlock() {
  if (!activeConversation?.peer?.username) return;
  const button = byId('message-thread-block');
  const username = activeConversation.peer.username;
  const blocked = button.dataset.blocked === 'true';

  if (!blocked && !window.confirm(`Block @${username}? Existing message history stays visible, but new messages between you will stop.`)) return;

  button.disabled = true;
  try {
    await safetyRequest(`/api/safety/block/${encodeURIComponent(username)}`, {
      method: blocked ? 'DELETE' : 'POST',
    });
    await Promise.all([
      syncMessageThreadSafety(activeConversation.peer),
      refreshMessageBadge(),
      refreshNotificationBadge(),
      loadStream({ reset: true }),
    ]);
    showToast(blocked ? `@${username} unblocked.` : `@${username} blocked.`);
  } catch (error) {
    button.disabled = false;
    showToast(error?.message || 'Block state could not be changed.', 'error');
  }
}


function normalizeCircleSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .slice(0, 50);
}

function circleSlugError(value) {
  const slug = normalizeCircleSlug(value);
  if (slug.length < 3) return 'Use at least 3 characters for the Room username.';
  if (!/^[a-z0-9][a-z0-9-]{2,49}$/.test(slug)) return 'Use lowercase letters, numbers and hyphens only.';
  return '';
}

function circlePolicyLabel(policy) {
  return policy === 'approval' ? 'Approval' : policy === 'private' ? 'Private' : 'Open';
}

function circlePath(slug = '') {
  return slug ? `/rooms/${encodeURIComponent(slug)}` : '/rooms';
}

function readCircleRoute(pathname = window.location.pathname) {
  const match = pathname.match(/^(?:\/(?:rooms|sautify)|\/app\/(?:rooms|sautify|circles))(?:\/([^/]+))?\/?$/);
  if (!match) return null;
  if (!match[1]) return { invalid: false, slug: '' };

  try {
    const slug = decodeURIComponent(match[1]).toLowerCase();
    return /^[a-z0-9][a-z0-9-]{2,49}$/.test(slug)
      ? { invalid: false, slug }
      : { invalid: true, slug: '' };
  } catch {
    return { invalid: true, slug: '' };
  }
}

function setCircleCreateOpen(open) {
  const panel = byId('circle-create-panel');
  panel.hidden = !open;
  setMessage(byId('circle-create-message'), '', '');
  if (open) {
    byId('circle-create-form').reset();
    byId('circle-name').focus();
  }
}

function resetCircleRouteViews() {
  byId('circles-loading').hidden = true;
  byId('circles-error').hidden = true;
  byId('circles-list').hidden = true;
  byId('circles-empty').hidden = true;
  byId('circle-detail').hidden = true;
  byId('circle-detail').removeAttribute('data-loading');
  byId('room-detail-loading-status').hidden = true;
  byId('circle-route-state').hidden = true;
}

function showCircleRouteState(type, slug = '') {
  resetCircleRouteViews();
  const state = byId('circle-route-state');
  state.hidden = false;
  state.dataset.state = type;
  if (type === 'loading') {
    const detail = byId('circle-detail');
    const cover = detail.querySelector('.room-detail-cover');
    if (cover) {
      cover.replaceChildren(document.createElement('span'));
      cover.querySelector('span').textContent = 'Room';
      cover.classList.remove('has-image');
      delete cover.dataset.roomCover;
      delete cover.dataset.pendingRoomCover;
    }
    detail.querySelector('.room-detail-badges')?.replaceChildren();
    detail.querySelector('.room-permissions-summary')?.replaceChildren();
    byId('room-admin-panel')?.remove();
    byId('room-invite-panel')?.remove();
    byId('circle-members').hidden = true;
    byId('circle-requests').hidden = true;
    byId('circle-detail-slug').textContent = `/rooms/${slug}`;
    detail.dataset.loading = 'true';
    detail.hidden = false;
    byId('room-detail-loading-status').hidden = false;
  }
  const safeSlug = slug ? `/rooms/${slug}` : 'This Room';
  const copy = {
    loading: ['Opening Room…', `Looking up ${safeSlug}.`],
    unavailable: ['Room unavailable', `${safeSlug} does not exist, is private, or is unavailable to your account.`],
    error: ['Room could not be opened', 'Something went wrong while loading this Room. Try again.'],
  };
  const [title, message] = copy[type] || copy.error;
  byId('circle-route-title').textContent = title;
  byId('circle-route-message').textContent = message;
}

function renderCircleCard(circle, membershipMap, requestMap) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'circle-card';
  button.dataset.circleSlug = circle.slug;
  const avatar = document.createElement('span');
  avatar.className = 'room-card-cover';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = [...circle.name.trim()][0]?.toLocaleUpperCase() || 'R';

  const main = document.createElement('span');
  main.className = 'circle-card-main';

  const top = document.createElement('span');
  top.className = 'circle-card-top';
  const name = document.createElement('h3');
  name.textContent = circle.name;
  const slug = document.createElement('span');
  slug.className = 'circle-card-slug';
  slug.textContent = `/rooms/${circle.slug}`;
  const policy = document.createElement('span');
  policy.className = `circle-policy-badge ${circle.join_policy}`;
  policy.textContent = circlePolicyLabel(circle.join_policy);
  top.append(name, slug, policy);

  const description = document.createElement('p');
  description.className = 'circle-card-description';
  description.textContent = stickerPreviewText(circle.description) || 'No description yet.';

  const meta = document.createElement('span');
  meta.className = 'circle-card-meta';
  const owner = document.createElement('span');
  owner.textContent = circle.owner_id === currentMemberId ? 'You own this Room' : 'SautiLink Room';
  const created = document.createElement('span');
  created.textContent = circle.created_at ? `Created ${formatSautiTime(circle.created_at)} ago` : '';
  meta.append(owner, created);
  main.append(top, description, meta);

  const state = document.createElement('span');
  state.className = 'circle-card-state';
  const membership = membershipMap.get(circle.id);
  const request = requestMap.get(circle.id);
  if (circle.owner_id === currentMemberId) state.textContent = 'Owner';
  else if (membership) state.textContent = 'Joined';
  else if (request?.status === 'pending') state.textContent = 'Requested';
  else if (request?.status === 'declined') state.textContent = 'Request again';
  else state.textContent = circle.join_policy === 'open' ? 'Open to join' : 'View Room';

  button.append(avatar, main, state);
  return button;
}

async function loadRoomDirectory(memberId) {

  const [circleResult, membershipResult, requestResult] = await Promise.all([
    supabase
      .from('social_circles')
      .select('id, owner_id, slug, name, description, join_policy, created_at')
      .order('created_at', { ascending: false })
      .limit(60),
    supabase
      .from('social_circle_members')
      .select('circle_id, member_role, room:social_circles(id, owner_id, slug, name, description, join_policy, created_at)')
      .eq('member_id', memberId),
    supabase
      .from('social_circle_join_requests')
      .select('circle_id, status, created_at, decided_at')
      .eq('requester_id', memberId),
  ]);
  if (circleResult.error || membershipResult.error || requestResult.error) return null;
  const membershipMap = new Map((membershipResult.data || []).map((row) => [row.circle_id, row]));
  const requestMap = new Map((requestResult.data || []).map((row) => [row.circle_id, row]));
  const circles = new Map((circleResult.data || []).map((circle) => [circle.id, circle]));
  for (const membership of membershipMap.values()) {
    if (membership.room && !circles.has(membership.circle_id)) circles.set(membership.circle_id, membership.room);
  }
  return [...circles.values()].map((circle) => renderCircleCard(circle, membershipMap, requestMap));
}

async function loadCircles() {
  const memberId = currentMemberId;
  if (!memberId) return;
  const requestId = ++circlesRequest;
  activeCircle = null;
  resetCircleStreamView({ hide: true });
  resetCircleRouteViews();
  byId('circles-loading').hidden = false;
  const list = byId('circles-list');
  list.replaceChildren();
  const rooms = await loadRoomDirectory(memberId);
  if (requestId !== circlesRequest || memberId !== currentMemberId) return;
  byId('circles-loading').hidden = true;
  if (!rooms) {
    byId('circles-error').hidden = false;
    return;
  }
  list.replaceChildren(...rooms);
  list.dataset.directoryOwner = memberId;
  list.hidden = false;
}

function syncCirclePrimaryAction(circle, membership, request) {
  const button = byId('circle-primary-action');
  const label = button.querySelector('span');
  button.className = 'form-submit circle-primary-action';
  button.disabled = false;
  button.dataset.action = '';

  if (circle.owner_id === currentMemberId) {
    button.classList.add('owner');
    button.disabled = true;
    label.textContent = 'You own this Room';
    return;
  }

  if (membership) {
    button.classList.add('leave');
    button.dataset.action = 'leave';
    label.textContent = 'Leave Room';
    return;
  }

  if (circle.join_policy === 'open') {
    button.dataset.action = 'join';
    label.textContent = 'Join Room';
    return;
  }

  if (circle.join_policy === 'approval') {
    if (request?.status === 'pending') {
      button.disabled = true;
      label.textContent = 'Request sent';
    } else {
      button.dataset.action = 'request';
      label.textContent = request?.status === 'declined' ? 'Request again' : 'Request to join';
    }
    return;
  }

  button.disabled = true;
  label.textContent = 'Private Room';
}

async function loadCircleOwnerProfile(ownerId) {
  if (!ownerId) return null;
  const { data } = await supabase
    .from('social_profiles')
    .select('username, display_name, is_verified, verification_badge_type')
    .eq('id', ownerId)
    .maybeSingle();
  return data || null;
}

async function loadCircleRequests(circleId) {
  const section = byId('circle-requests');
  const list = byId('circle-requests-list');
  const empty = byId('circle-requests-empty');
  list.replaceChildren();
  empty.hidden = true;

  const { data, error } = await supabase
    .from('social_circle_join_requests')
    .select('requester_id, status, created_at')
    .eq('circle_id', circleId)
    .eq('status', 'pending')
    .order('created_at', { ascending: true });

  if (error) {
    section.hidden = false;
    empty.textContent = 'Pending requests could not load.';
    empty.hidden = false;
    byId('circle-request-count').textContent = '0';
    return;
  }

  const requests = data || [];
  byId('circle-request-count').textContent = String(requests.length);
  section.hidden = false;
  if (!requests.length) {
    empty.textContent = 'No pending requests.';
    empty.hidden = false;
    return;
  }

  const ids = requests.map((row) => row.requester_id);
  let profiles = [];
  const { data: profileRows } = await supabase
    .from('social_profiles')
    .select('id, username, display_name, is_verified, verification_badge_type')
    .in('id', ids);
  profiles = profileRows || [];
  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));

  requests.forEach((request) => {
    const profile = profileMap.get(request.requester_id);
    const row = document.createElement('div');
    row.className = 'circle-request-row';
    row.dataset.requesterId = request.requester_id;

    const person = document.createElement('span');
    person.className = 'circle-request-person';
    const strong = document.createElement('strong');
    setInlineVerifiedName(
      strong,
      profile?.display_name || profile?.username || 'SautiLink member',
      profile,
    );
    const small = document.createElement('small');
    small.textContent = profile?.username ? `@${profile.username}` : `Requested ${formatSautiTime(request.created_at)} ago`;
    person.append(strong, small);

    const actions = document.createElement('span');
    actions.className = 'circle-request-actions';
    const approve = document.createElement('button');
    approve.type = 'button';
    approve.className = 'circle-request-approve';
    approve.dataset.circleRequestAction = 'approved';
    approve.textContent = 'Approve';
    const decline = document.createElement('button');
    decline.type = 'button';
    decline.className = 'circle-request-decline';
    decline.dataset.circleRequestAction = 'declined';
    decline.textContent = 'Decline';
    actions.append(approve, decline);
    row.append(person, actions);
    list.append(row);
  });
}



async function loadCircleMembers(circleId) {
  const section = byId('circle-members');
  const list = byId('circle-members-list');
  const empty = byId('circle-members-empty');
  list.replaceChildren();
  empty.hidden = true;

  const context = activeCircle;
  const memberId = currentMemberId;
  if (context?.circle.id !== circleId || !circleStreamAllowed(context.circle, context.membership)) {
    section.hidden = true;
    return;
  }

  const { data, error } = await supabase
    .from('social_circle_members')
    .select('circle_id, member_id, member_role, joined_at')
    .eq('circle_id', circleId)
    .order('joined_at', { ascending: true });

  if (activeCircle !== context || currentMemberId !== memberId) return;
  if (error) {
    section.hidden = false;
    byId('circle-member-count').textContent = '0';
    empty.textContent = 'Members could not load.';
    empty.hidden = false;
    return;
  }

  const members = data || [];
  byId('circle-member-count').textContent = String(members.length);
  section.hidden = false;

  if (!members.length) {
    empty.textContent = 'No members to show.';
    empty.hidden = false;
    return;
  }

  const ids = members.map((row) => row.member_id);
  const { data: profileRows } = await supabase
    .from('social_profiles')
    .select('id, username, display_name, avatar_key, is_verified, verification_badge_type')
    .in('id', ids);
  if (activeCircle !== context || currentMemberId !== memberId) return;
  const profileMap = new Map((profileRows || []).map((profile) => [profile.id, profile]));

  members.forEach((membership) => {
    const profile = profileMap.get(membership.member_id);
    const row = document.createElement('div');
    row.className = 'circle-member-row';
    row.dataset.memberId = membership.member_id;

    const person = document.createElement('a');
    if (profile?.username) person.href = memberProfilePath(profile.username);
    person.className = 'circle-member-person';
    const strong = document.createElement('strong');
    setInlineVerifiedName(
      strong,
      profile?.display_name || profile?.username || 'SautiLink member',
      profile,
    );
    const small = document.createElement('small');
    small.textContent = profile?.username
      ? `@${profile.username}`
      : membership.member_role === 'owner' ? 'Room owner' : 'Room member';
    person.append(strong, small);

    const role = document.createElement('span');
    role.className = `circle-member-role ${membership.member_role}`;
    role.textContent = ({ owner: 'Owner', admin: 'Admin', moderator: 'Moderator' })[membership.member_role] || 'Member';

    small.append(document.createTextNode(' · '), role);
    const avatar = document.createElement('a'); avatar.className = 'room-member-avatar';
    if(profile?.username) avatar.href = memberProfilePath(profile.username);
    renderProfileAvatar(avatar, profile, profile?.display_name || profile?.username || 'SautiLink member');
    avatar.removeAttribute('aria-hidden'); avatar.setAttribute('aria-label', `Open ${profile?.display_name || profile?.username || 'member'}'s profile`);
    row.append(avatar, person);

    if (context.circle.owner_id === memberId && membership.member_role !== 'owner') {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'circle-member-remove';
      remove.dataset.circleMemberRemove = membership.member_id;
      remove.textContent = 'Remove';
      row.append(remove);
    }

    list.append(row);
  });
}

async function removeCircleMember(memberId, row) {
  if (!activeCircle?.circle || activeCircle.circle.owner_id !== currentMemberId || !memberId) return;
  if (!window.confirm('Remove this member from the Room?')) return;

  const button = row.querySelector('[data-circle-member-remove]');
  if (button) {
    button.disabled = true;
    button.textContent = 'Removing…';
  }

  const { error } = await supabase
    .from('social_circle_members')
    .delete()
    .eq('circle_id', activeCircle.circle.id)
    .eq('member_id', memberId)
    .neq('member_role', 'owner');

  if (error) {
    if (button) {
      button.disabled = false;
      button.textContent = 'Remove';
    }
    showToast('That member could not be removed.', 'error');
    return;
  }

  showToast('Member removed from the Room.');
  await loadCircleMembers(activeCircle.circle.id);
}

function circleStreamAllowed(circle, membership) {
  return Boolean(circle && (circle.owner_id === currentMemberId || membership));
}

function setRoomReplyTarget(card) {
  const field = byId('circle-sauti-body');
  const preview = byId('room-reply-preview');
  field.dataset.roomReplyTo = card?.dataset.postId || '';
  byId('room-reply-preview-copy').textContent = card
    ? `Reply to ${card.dataset.authorName || 'this message'}`
    : '';
  byId('room-reply-preview-text').textContent = card
    ? stickerPreviewText(card.querySelector('.sauti-card-body')?.textContent || 'Attachment').slice(0, 160)
    : '';
  preview.hidden = !card;
  if (card) field.focus();
}

function monitorRoomActivity(circle, membership) {
  window.clearInterval(roomActivityTimer);
  window.clearInterval(roomTimelineTimer);
  if (!circleStreamAllowed(circle, membership)) return;
  const context = activeCircle;
  const detail = byId('circle-detail');
  let pending = false;
  const pulse = async () => {
    if (activeCircle !== context || detail.hidden || byId('circles-surface').hidden) {
      window.clearInterval(roomActivityTimer);
      return;
    }
    if (pending || document.hidden || !navigator.onLine) return;
    pending = true;
    try {
      const field = byId('circle-sauti-body');
      const { data, error } = await supabase.rpc('room_chat_activity_v1', {
        p_room_id: circle.id,
        p_typing: !field.disabled && Boolean(field.value.trim()) && Date.now() - roomTypingAt < 4500,
        p_active: true,
      });
      if (activeCircle !== context) return;
      if (error?.code === 'PGRST202') window.clearInterval(roomActivityTimer);
      const activity = data?.[0];
      const typing = Number(activity?.typing_count || 0);
      const online = Number(activity?.online_count || 0);
      const label = typing === 1 ? 'Someone is typing…'
        : typing > 1 ? `${typing} people are typing…` : online > 0 ? `${online} online` : '';
      if (detail.dataset.chatActivity !== label) detail.dataset.chatActivity = label;
    } catch {
      if (activeCircle === context) delete detail.dataset.chatActivity;
    } finally {
      pending = false;
    }
  };
  roomActivityTimer = window.setInterval(pulse, 3500);
  const refreshTimer = window.setInterval(() => {
    if (activeCircle !== context || detail.hidden || byId('circles-surface').hidden) {
      window.clearInterval(refreshTimer);
    } else if (!document.hidden && navigator.onLine) {
      void loadCircleStream(circle.id, { quiet: true });
    }
  }, 12000);
  roomTimelineTimer = refreshTimer;
  void pulse();
}

function resetCircleStreamView({ hide = false } = {}) {
  circleStreamRequest += 1;
  circleStreamLoading = false;
  window.clearInterval(roomActivityTimer);
  window.clearInterval(roomTimelineTimer);
  roomTimelineRows.clear();
  roomTimelineDates.clear();
  roomHistoryHasMore = false;
  roomRefreshAfterLoad = false;
  roomTypingAt = 0;
  delete byId('circle-detail').dataset.chatActivity;
  const section = byId('circle-stream');
  if (!section) return;
  section.hidden = hide;
  byId('circle-stream-loading').hidden = true;
  byId('circle-stream-error').hidden = true;
  byId('circle-stream-empty').hidden = true;
  byId('circle-stream-locked').hidden = true;
  byId('circle-sauti-composer').hidden = true;
  byId('circle-stream-feed').querySelectorAll(':scope > :is(.sauti-card, .room-chat-date)').forEach((node) => node.remove());
  byId('room-history-more').hidden = true;
  byId('room-jump-latest').hidden = true;
  byId('circle-sauti-body').value = '';
  setRoomReplyTarget(null);
  setMessage(byId('circle-sauti-message'), '', '');
  updateCircleComposerState();
}

function updateCircleComposerState() {
  const textarea = byId('circle-sauti-body');
  const submit = byId('circle-sauti-submit');
  const count = byId('circle-sauti-count');
  const note = byId('circle-sauti-reply-note');
  if (!textarea || !submit || !count || !note) return;
  const { roomAttachments, roomAttachmentsReady } = byId('circle-sauti-composer').dataset;
  const hasAttachments = Number(roomAttachments || 0) > 0;
  const length = textarea.value.length;
  const allowed = circleStreamAllowed(activeCircle?.circle, activeCircle?.membership);
  count.textContent = String(length);
  note.textContent = !navigator.onLine
    ? 'Connect to send this message.'
    : 'Visible to Room members';
  submit.disabled = !allowed || textarea.disabled || !navigator.onLine
    || (!textarea.value.trim() && !hasAttachments) || (hasAttachments && roomAttachmentsReady !== 'true')
    || length > POST_BODY_LIMIT || submit.getAttribute('aria-busy') === 'true';
}

function syncCircleStreamAccess(circle, membership) {
  const section = byId('circle-stream');
  const composer = byId('circle-sauti-composer');
  const locked = byId('circle-stream-locked');
  const lockedTitle = byId('circle-stream-locked-title');
  const lockedMessage = byId('circle-stream-locked-message');
  section.hidden = false;
  byId('circle-stream-error').hidden = true;
  byId('circle-stream-empty').hidden = true;
  const allowed = circleStreamAllowed(circle, membership);
  composer.hidden = !allowed;
  byId('circle-sauti-body').disabled = !allowed || (
    circle.post_permission === 'staff_only' &&
    circle.owner_id !== currentMemberId && !['owner', 'admin', 'moderator'].includes(membership?.member_role)
  );
  locked.hidden = allowed;

  if (!allowed) {
    circleStreamRequest += 1;
    byId('circle-stream-loading').hidden = true;
    lockedTitle.textContent = circle.join_policy === 'approval' ? 'Membership approval required' : 'Join to view messages';
    lockedMessage.textContent = circle.join_policy === 'approval'
      ? 'Approved members can read and send messages in this Room.'
      : 'Members can read and send messages in this Room.';
    updateCircleComposerState();
    return;
  }

  lockedTitle.textContent = '';
  lockedMessage.textContent = '';
  byId('circle-sauti-body').placeholder = byId('circle-sauti-body').disabled ? 'Only Room staff can send messages' : 'Message';
  updateCircleComposerState();
  monitorRoomActivity(circle, membership);
  void loadCircleStream(circle.id);
}

function compareRoomMessages(a, b) {
  // Date.parse works for display, but would lose the database's sub-millisecond
  // precision used by the pagination cursor. PostgREST returns UTC timestamps.
  const exactUtc = (value) => String(value || '').replace(/(?:\.([0-9]+))?(?:\+00:00|Z)$/, (_match, fraction = '') => `.${fraction.padEnd(6, '0')}Z`);
  return exactUtc(a.created_at).localeCompare(exactUtc(b.created_at)) || a.id.localeCompare(b.id);
}

async function hydrateRoomMessages(rows) {
  const { data, error } = await supabase.from('social_post_reactions')
    .select('post_id,reaction_type').eq('user_id', currentMemberId).in('post_id', rows.map((row) => row.id));
  if (error) throw error;
  const reactions = new Map((data || []).map((row) => [row.post_id, row.reaction_type]));
  return rows.map((post) => ({
    event_type: 'post', post, liked: reactions.get(post.id) === 'like',
    mediaRows: post.media_count === 0 ? [] : null,
  }));
}

async function loadCircleStream(circleId, { older = false, quiet = false, reveal = false } = {}) {
  if (!activeCircle?.circle || activeCircle.circle.id !== circleId) return;
  if (!circleStreamAllowed(activeCircle.circle, activeCircle.membership)) return;
  if (circleStreamLoading) {
    if (reveal) roomRefreshAfterLoad = true;
    return;
  }

  const loaded = [...roomTimelineRows.values()].map(({ row }) => row).sort(compareRoomMessages);
  const oldest = loaded[0];
  if (older && (!roomHistoryHasMore || !oldest)) return;

  circleStreamLoading = true;
  const requestId = ++circleStreamRequest;
  const loading = byId('circle-stream-loading');
  const errorState = byId('circle-stream-error');
  const empty = byId('circle-stream-empty');
  const feed = byId('circle-stream-feed');
  const more = byId('room-history-more');
  const jump = byId('room-jump-latest');
  const opening = !quiet && !older && !loaded.length;
  if (opening) loading.hidden = false;
  more.disabled = true;
  errorState.hidden = true;
  try {
    const roomPosts = (fields) => supabase
      .from('social_posts')
      .select(fields)
      .eq('circle_id', circleId)
      .eq('visibility', 'circle')
      .eq('post_status', 'published')
      .is('deleted_at', null);
    const timeline = (fields) => {
      let request = roomPosts(fields)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(ROOM_MESSAGE_PAGE_SIZE + 1);
      if (older) {
        const date = oldest.created_at;
        if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(date) || !/^[a-f0-9-]{36}$/i.test(oldest.id)) {
          throw new Error('Invalid Room history cursor');
        }
        request = request.or(`created_at.lt.${date},and(created_at.eq.${date},id.lt.${oldest.id})`);
      }
      return request;
    };
    const fields = `${THREAD_POST_SELECT}, media_count`;
    let result = await timeline(`${fields}, room_reply_to_id`);
    const supportsReplies = !['42703', 'PGRST204'].includes(result.error?.code);
    if (!supportsReplies) result = await timeline(fields);
    const { data: posts, error } = result;

    if (error) throw error;
    if (requestId !== circleStreamRequest) return;

    const rows = (posts || []).slice(0, ROOM_MESSAGE_PAGE_SIZE);
    const rowIds = new Set(rows.map((row) => row.id));
    const last = rows.at(-1);
    const hasOlder = (posts || []).length > ROOM_MESSAGE_PAGE_SIZE;
    const changed = rows.filter((row) => roomTimelineRows.get(row.id)?.signature !== JSON.stringify(row));
    const byMessageId = new Map([...loaded, ...rows].map((row) => [row.id, row]));
    const missingQuotes = [...new Set(changed.map((row) => row.room_reply_to_id || row.parent_post_id)
      .filter((id) => id && !byMessageId.has(id)))];
    const [hydrated, quoteResult] = await Promise.all([
      changed.length ? hydrateRoomMessages(changed) : [],
      missingQuotes.length ? roomPosts('id, body, author:social_profiles!social_posts_author_id_fkey(username, display_name)')
        .in('id', missingQuotes) : { data: [] },
    ]);
    if (requestId !== circleStreamRequest) return;
    (quoteResult.data || []).forEach((row) => byMessageId.set(row.id, row));
    const previousHeight = feed.scrollHeight;
    const previousTop = feed.scrollTop;
    const atEnd = previousHeight - previousTop - feed.clientHeight < 96;
    let newMessages = false;

    if (!older) {
      for (const [id, entry] of roomTimelineRows) {
        if (rowIds.has(id) || (hasOlder && last && compareRoomMessages(entry.row, last) < 0)) continue;
        entry.card.remove();
        roomTimelineRows.delete(id);
      }
    }
    for (const item of hydrated) {
      const card = createSautiCard({ ...item, roomChat: true });
      if (!card) continue;
      if (!supportsReplies) card.querySelector('[data-room-reply]')?.remove();
      const replyId = item.post.room_reply_to_id || item.post.parent_post_id;
      if (replyId) {
        const original = byMessageId.get(replyId);
        const canJump = rowIds.has(replyId) || roomTimelineRows.has(replyId);
        const quote = document.createElement(canJump ? 'button' : 'div');
        quote.className = 'room-message-quote';
        if (canJump) {
          quote.type = 'button';
          quote.dataset.roomQuote = replyId;
        }
        const name = document.createElement('strong');
        name.textContent = authorFromPost(original)?.display_name || authorFromPost(original)?.username || 'Earlier message';
        const snippet = document.createElement('span');
        snippet.textContent = original ? (original.body || 'Attachment').slice(0, 135) : 'Message unavailable';
        quote.append(name, snippet);
        card.querySelector('.sauti-card-head')?.after(quote);
      }
      card.classList.toggle('room-message-own', item.post.author_id === currentMemberId);
      const when = card.querySelector('time');
      if (when && Number.isFinite(Date.parse(when.dateTime))) {
        when.textContent = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(when.dateTime));
      }
      const previous = roomTimelineRows.get(item.post.id);
      if (previous) previous.card.replaceWith(card);
      else if (!older && (!loaded.length || compareRoomMessages(item.post, loaded.at(-1)) > 0)) newMessages = true;
      roomTimelineRows.set(item.post.id, { row: item.post, signature: JSON.stringify(item.post), card });
    }
    const ordered = [...roomTimelineRows.values()].sort((a, b) => compareRoomMessages(a.row, b.row));
    const sameCluster = (first, second) => first && second && first.author_id === second.author_id
      && new Date(first.created_at).toDateString() === new Date(second.created_at).toDateString()
      && Date.parse(second.created_at) - Date.parse(first.created_at) <= 5 * 60 * 1000;
    const formatDay = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const visibleDates = new Set();
    let previousCard = more;
    let previousRow;
    for (const [index, { card, row }] of ordered.entries()) {
      const day = new Date(row.created_at);
      const dayKey = day.toDateString();
      if (Number.isFinite(day.getTime()) && dayKey !== new Date(previousRow?.created_at).toDateString()) {
        let divider = roomTimelineDates.get(dayKey);
        if (!divider) {
          divider = document.createElement('div');
          divider.className = 'room-chat-date';
          divider.textContent = formatDay.format(day);
          roomTimelineDates.set(dayKey, divider);
        }
        if (previousCard.nextElementSibling !== divider) previousCard.after(divider);
        visibleDates.add(dayKey);
        previousCard = divider;
      }
      if (previousCard.nextElementSibling !== card) previousCard.after(card);
      card.classList.toggle('room-message-grouped', Boolean(sameCluster(previousRow, row)));
      card.classList.toggle('room-message-has-next', Boolean(sameCluster(row, ordered[index + 1]?.row)));
      const quote = card.querySelector('[data-room-quote]');
      if (quote) quote.disabled = !roomTimelineRows.has(quote.dataset.roomQuote);
      previousCard = card;
      previousRow = row;
    }
    for (const [day, divider] of roomTimelineDates) {
      if (visibleDates.has(day)) continue;
      divider.remove();
      roomTimelineDates.delete(day);
    }
    if (older || opening || !loaded.length || !hasOlder) roomHistoryHasMore = hasOlder;
    more.hidden = !roomHistoryHasMore || !ordered.length;
    if (older) feed.scrollTop = previousTop + feed.scrollHeight - previousHeight;
    else if (atEnd || reveal || opening) {
      feed.scrollTop = feed.scrollHeight;
      jump.hidden = true;
    } else if (newMessages) jump.hidden = false;
    empty.hidden = ordered.length > 0;
  } catch {
    if (requestId !== circleStreamRequest) return;
    if (older) showToast('Earlier messages could not be loaded. Try again.', 'error');
    else if (!quiet) errorState.hidden = false;
  } finally {
    if (requestId === circleStreamRequest) {
      circleStreamLoading = false;
      loading.hidden = true;
      more.disabled = false;
      updateCircleComposerState();
      if (roomRefreshAfterLoad) {
        roomRefreshAfterLoad = false;
        void loadCircleStream(circleId, { quiet: true, reveal: true });
      }
    }
  }
}

async function shareCircleSauti() {
  if (!activeCircle?.circle || !circleStreamAllowed(activeCircle.circle, activeCircle.membership)) return;
  const circle = activeCircle.circle;
  const publishingMemberId = currentMemberId;
  const textarea = byId('circle-sauti-body');
  const submit = byId('circle-sauti-submit');
  const message = byId('circle-sauti-message');
  const replyAccess = 'everyone';
  const body = textarea.value.trim();
  setMessage(message, '', '');

  if (!body || textarea.disabled || submit.getAttribute('aria-busy') === 'true') return;
  if (body.length > POST_BODY_LIMIT) return setMessage(message, `Messages can contain up to ${POST_BODY_LIMIT} characters.`);
  if (!navigator.onLine) {
    return setMessage(message, 'You’re offline. Your message is still here when you reconnect.');
  }

  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  const previous = submit.textContent;
  submit.textContent = 'Sending…';

  try {
    const headers = await currentAuthorizationHeader();
    if (!headers.Authorization) throw new Error('Sign in again before posting in this Room.');
    if (currentMemberId !== publishingMemberId || activeCircle?.circle?.id !== circle.id) return;
    const roomReplyId = textarea.dataset.roomReplyTo;
    const payloadBody = { body, circle_id: circle.id, reply_access: replyAccess,
      ...(roomReplyId ? { room_reply_to_id: roomReplyId } : {}) };
    const snapshot = { owner_id: publishingMemberId, ...payloadBody };

    const response = await fetch('/api/sauti', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payloadBody, client_request_id: roomPublishRequestId(snapshot) }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) {
      throw new Error(payload?.error?.message || 'This Room post could not be published.');
    }

    if (currentMemberId !== publishingMemberId || activeCircle?.circle?.id !== circle.id) return;
    const outcome = roomPublishOutcome(response, payload);
    confirmRoomPublishRequest(snapshot);
    textarea.value = '';
    if (roomReplyId) setRoomReplyTarget(null);
    updateCircleComposerState();
    setMessage(message, outcome.pending ? 'Submitted to Room admins for approval.' : '', 'success');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    if (!outcome.pending) await loadCircleStream(circle.id, { quiet: true, reveal: true });
  } catch (error) {
    setMessage(message, error?.message || 'This Room post could not be published.');
  } finally {
    submit.textContent = previous;
    submit.removeAttribute('aria-busy');
    updateCircleComposerState();
  }
}

async function loadCircleDetail(slug) {
  const memberId = currentMemberId;
  if (!memberId) return;
  const requestId = ++circlesRequest;
  activeCircle = null;
  resetCircleStreamView({ hide: true });
  showCircleRouteState('loading', slug);
  const directory = byId('circles-list');
  if (directory.dataset.directoryOwner !== memberId || !directory.childElementCount) {
    directory.replaceChildren();
    void loadRoomDirectory(memberId).then((rooms) => {
      if (requestId !== circlesRequest || memberId !== currentMemberId || !rooms) return;
      directory.replaceChildren(...rooms);
      directory.dataset.directoryOwner = memberId;
      directory.hidden = false;
    }).catch(() => {});
  } else {
    directory.hidden = false;
  }

  const { data: circle, error } = await supabase
    .from('social_circles')
    .select('id, owner_id, slug, name, description, join_policy, created_at')
    .eq('slug', slug)
    .maybeSingle();

  if (requestId !== circlesRequest) return;
  if (error) return showCircleRouteState('error', slug);
  if (!circle) return showCircleRouteState('unavailable', slug);

  const [membershipResult, requestResult, ownerProfile] = await Promise.all([
    supabase
      .from('social_circle_members')
      .select('circle_id, member_role, joined_at')
      .eq('circle_id', circle.id)
      .eq('member_id', currentMemberId)
      .maybeSingle(),
    supabase
      .from('social_circle_join_requests')
      .select('circle_id, status, created_at, decided_at')
      .eq('circle_id', circle.id)
      .eq('requester_id', currentMemberId)
      .maybeSingle(),
    loadCircleOwnerProfile(circle.owner_id),
  ]);

  if (requestId !== circlesRequest) return;
  if (membershipResult.error || requestResult.error) return showCircleRouteState('error', slug);

  const membership = membershipResult.data || null;
  const request = requestResult.data || null;
  activeCircle = { circle, membership, request };

  resetCircleRouteViews();
  directory.hidden = false;
  byId('circle-detail').hidden = false;
  byId('circle-detail-name').textContent = circle.name;
  byId('circle-detail-slug').textContent = `/rooms/${circle.slug}`;
  byId('circle-detail-description').textContent = circle.description || 'No description yet.';
  const policy = byId('circle-detail-policy');
  policy.textContent = circlePolicyLabel(circle.join_policy);
  policy.className = `circle-policy-badge ${circle.join_policy}`;
  const owner = byId('circle-detail-owner');
  if (circle.owner_id === currentMemberId) {
    owner.textContent = 'Owned by you';
  } else if (ownerProfile) {
    const ownerName = ownerProfile.username
      ? `@${ownerProfile.username}`
      : ownerProfile.display_name || 'a SautiLink member';
    owner.replaceChildren(
      document.createTextNode('Owned by '),
      inlineVerifiedNameNode(ownerName, Boolean(ownerProfile.is_verified), ownerProfile.verification_badge_type),
    );
  } else {
    owner.textContent = 'Owned by a SautiLink member';
  }
  byId('circle-detail-membership').textContent = circle.owner_id === currentMemberId
    ? 'Owner'
    : membership ? 'Joined' : request?.status === 'pending' ? 'Request pending' : 'Not joined';
  syncCirclePrimaryAction(circle, membership, request);
  syncCircleStreamAccess(circle, membership);

  byId('circle-requests').hidden = true;
  byId('circle-members').hidden = true;
  await Promise.all([
    circle.owner_id === currentMemberId ? loadCircleRequests(circle.id) : null,
    circleStreamAllowed(circle, membership) ? loadCircleMembers(circle.id) : null,
  ]);
}

async function handleCirclePrimaryAction() {
  if (!activeCircle || !currentMemberId) return;
  const { circle, membership, request } = activeCircle;
  const button = byId('circle-primary-action');
  const action = button.dataset.action;
  if (!action) return;

  const label = button.querySelector('span');
  button.disabled = true;
  const oldLabel = label.textContent;
  label.textContent = action === 'leave' ? 'Leaving…' : action === 'request' ? 'Sending…' : 'Joining…';

  try {
    if (action === 'join') {
      const { error } = await supabase
        .from('social_circle_members')
        .insert({ circle_id: circle.id, member_id: currentMemberId, member_role: 'member' });
      if (error) throw error;
      showToast('You joined the Room.');
    } else if (action === 'leave' && membership) {
      const { error } = await supabase
        .from('social_circle_members')
        .delete()
        .eq('circle_id', circle.id)
        .eq('member_id', currentMemberId);
      if (error) throw error;
      showToast('You left the Room.');
    } else if (action === 'request') {
      if (request) {
        const { error: deleteError } = await supabase
          .from('social_circle_join_requests')
          .delete()
          .eq('circle_id', circle.id)
          .eq('requester_id', currentMemberId);
        if (deleteError) throw deleteError;
      }
      const { error } = await supabase
        .from('social_circle_join_requests')
        .insert({ circle_id: circle.id, requester_id: currentMemberId });
      if (error) throw error;
      showToast('Join request sent.');
    }
    if (action === 'join' || action === 'leave') await loadComposerAudiences();
    delete byId('circles-list').dataset.directoryOwner;
    await loadCircleDetail(circle.slug);
  } catch {
    button.disabled = false;
    label.textContent = oldLabel;
    showToast('That Room action could not be completed.', 'error');
  }
}

async function decideCircleRequest(requesterId, status, row) {
  if (!activeCircle?.circle || activeCircle.circle.owner_id !== currentMemberId) return;
  if (!['approved', 'declined'].includes(status)) return;
  const buttons = row.querySelectorAll('button');
  buttons.forEach((button) => { button.disabled = true; });

  const { error } = await supabase
    .from('social_circle_join_requests')
    .update({ status })
    .eq('circle_id', activeCircle.circle.id)
    .eq('requester_id', requesterId)
    .eq('status', 'pending');

  if (error) {
    buttons.forEach((button) => { button.disabled = false; });
    showToast('That membership request could not be updated.', 'error');
    return;
  }

  showToast(status === 'approved' ? 'Member approved.' : 'Request declined.');
  await Promise.all([
    loadCircleRequests(activeCircle.circle.id),
    loadCircleMembers(activeCircle.circle.id),
  ]);
}

const profileEditorNavigation=createProfileEditorNavigation(window,()=>closeProfileEditor({restoreFocus:true,fromHistory:true}));
function closeProfileEditor({ restoreFocus = false, fromHistory = false } = {}) {
  profileEditorNavigation.close({back:restoreFocus&&!fromHistory});
  byId('profile-editor').hidden = true;
  document.body.classList.remove('profile-editor-open');
  setMessage(byId('profile-form-message'), '', '');
  if (restoreFocus) byId('profile-edit-button').focus();
}


function identityDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function syncMemberIdentityVisuals() {
  if (!currentMember) return;
  const displayName = currentMember.display_name || currentMember.full_name || currentMember.username;
  const username = currentMember.username;
  setInlineVerifiedName(byId('rail-name'), displayName, currentMember);
  byId('rail-username').textContent = `@${username}`;
  renderProfileAvatar(byId('member-avatar'), currentMember, displayName);
  renderProfileAvatar(byId('rail-avatar'), currentMember, displayName);
  if (profileSurface.hidden || renderedProfileOwner || renderedProfileId === currentMemberId) {
    renderProfile(currentMember, { owner: true });
  }
}

async function loadIdentityControls() {
  if (!currentMemberId) return null;
  const memberId = currentMemberId;
  const requestId = ++identityControlsRequest;
  const stateNode = byId('profile-identity-state');
  const summary = byId('profile-identity-summary');
  const nameHint = byId('profile-name-hint');
  const usernameHint = byId('profile-username-hint');
  const nameSubmit = byId('profile-name-submit');
  const usernameSubmit = byId('profile-username-submit');

  stateNode.textContent = 'Checking';
  nameSubmit.disabled = true;
  usernameSubmit.disabled = true;

  try {
    const data = await settingsApiRequest('/api/account/identity');
    if (requestId !== identityControlsRequest || currentMemberId !== memberId || currentMember?.id !== memberId) return null;
    const profile = data.profile || {};
    if (profile.id !== memberId) throw new Error('Your account identity could not be confirmed. Reopen the profile editor and try again.');
    currentMember = { ...currentMember, ...profile };
    byId('profile-name-input').value = profile.display_name || '';
    byId('profile-username-input').value = profile.username || '';
    configureProfileVerificationBadge(profile, { owner: true });

    if (profile.is_verified) {
      stateNode.textContent = 'Verified';
      summary.textContent = 'Verified accounts use review for display name changes.';
      nameSubmit.textContent = data.display_name?.pending_request ? 'Request pending' : 'Request name change';
      nameSubmit.disabled = Boolean(data.display_name?.pending_request);
      nameHint.textContent = data.display_name?.pending_request
        ? `Requested “${data.display_name.pending_request.requested_name}”. SautiLink review is pending.`
        : 'Your verified status is protected. A display name change must be reviewed before it goes live.';
    } else {
      const remaining = Number(data.display_name?.changes_remaining_14_days ?? 2);
      stateNode.textContent = 'Standard';
      summary.textContent = 'Name and username limits protect account identity from rapid changes.';
      nameSubmit.textContent = 'Save name';
      nameSubmit.disabled = remaining < 1;
      nameHint.textContent = remaining > 0
        ? `You can change your display name ${remaining} more ${remaining === 1 ? 'time' : 'times'} in the current 14-day window.`
        : `Name-change limit reached. Next change available ${identityDate(data.display_name?.next_change_at) || 'after the 14-day window'}.`;
    }

    const usernameRemaining = Number(data.username?.changes_remaining_30_days ?? 1);
    usernameSubmit.disabled = usernameRemaining < 1;
    usernameHint.textContent = usernameRemaining > 0
      ? 'You can change your username once every 30 days.'
      : `Username change available again ${identityDate(data.username?.next_change_at) || 'after 30 days'}.`;

    syncMemberIdentityVisuals();
    return data;
  } catch (error) {
    if (requestId !== identityControlsRequest || currentMemberId !== memberId || currentMember?.id !== memberId) return null;
    stateNode.textContent = 'Unavailable';
    summary.textContent = error?.message || 'Identity change status could not be loaded.';
    nameHint.textContent = 'Try reopening the profile editor.';
    usernameHint.textContent = 'Try reopening the profile editor.';
    return null;
  }
}

async function submitIdentityChange(field, value, messageNode, submit) {
  setMessage(messageNode, '', '');
  submit.disabled = true;
  try {
    const data = await settingsApiRequest('/api/account/identity', {
      method: 'POST',
      body: {
        field,
        value,
        request_id: crypto.randomUUID(),
      },
    });

    if (data.status === 'pending') {
      setMessage(messageNode, 'Name change request submitted for review.', 'success');
      showToast('Name change request submitted.');
    } else if (data.status === 'changed') {
      if (field === 'display_name') currentMember.display_name = data.display_name;
      if (field === 'username') currentMember.username = data.username;
      syncMemberIdentityVisuals();
      if (field === 'username' && /^\/(?:app\/)?u\//.test(window.location.pathname)) {
        window.history.replaceState({}, '', memberProfilePath(currentMember.username));
      }
      setMessage(messageNode, field === 'username' ? 'Username changed.' : 'Display name changed.', 'success');
      showToast(field === 'username' ? 'Username changed.' : 'Display name changed.');
    } else {
      setMessage(messageNode, 'No identity change was needed.', 'success');
    }

    await loadIdentityControls();
  } catch (error) {
    setMessage(messageNode, error?.message || 'This identity change could not be completed.');
    await loadIdentityControls();
  } finally {
    submit.disabled = false;
  }
}

function openProfileEditor() {
  if (!currentMember) return;
  const form = byId('profile-form');
  form.bio.value = currentMember.bio || '';
  form.location.value = currentMember.location || '';
  form.website.value = currentMember.website_url || '';
  form.discoverable.checked = Boolean(currentMember.is_discoverable);
  byId('profile-bio-count').textContent = String(form.bio.value.length);
  window.__sautilinkResetContentLimits?.(byId('profile-editor'));
  setMessage(byId('profile-form-message'), '', '');
  setMessage(byId('profile-media-message'), '', '');
  setMessage(byId('profile-name-message'), '', '');
  setMessage(byId('profile-username-message'), '', '');
  updateProfileMediaControls();
  profileEditorNavigation.open();
  byId('profile-editor').hidden = false;
  document.body.classList.add('profile-editor-open');
  void loadIdentityControls();
  byId('profile-editor').scrollTop=0;
  byId('profile-edit-cancel').focus({preventScroll:true});
}

function renderMenuPage() {
 const target=byId('menu-page-shell');if(!currentMember||!target)return;
 renderNativeMenu(target,currentMember,{avatar:renderProfileAvatar,
  badge:p=>createVerificationBadge(verificationBadgeLabel(p.verification_badge_type),p.verification_badge_type),
  onProfile:()=>showMemberSurface('profile'),onView:name=>showMemberSurface(name),
  onSection:name=>{showMemberSurface('settings');settingsPanel(name);},
  onVerify:()=>openVerificationRequestDialog(),onTheme:()=>{toggleTheme();renderMenuPage();},
  onSignOut:()=>byId('signout-button').click()});
}

let homeReturnScrollY=0;
function setMemberNavigation(name) {
  const returningHome=name==='stream'&&streamSurface.hidden;
  const listSurface = ({notifications:notificationsSurface,messages:messagesSurface,settings:settingsSurface,menu:menuSurface,discover:discoverSurface,saved:savedSurface,appeals:appealsSurface,moderation:moderationSurface,circles:circlesSurface})[name];
  const enteringList = listSurface?.hidden === true;
  if(name!=='stream'&&!streamSurface.hidden)homeReturnScrollY=Number(window.scrollY)||0;
  if (name !== 'stream' && !streamSurface.hidden) {
    memberSurfaceRetention.left('stream', currentMemberId, activeHomeFeed);
  }
  memberCommentSheet?.close({ history: false, restoreFocus: false });
  if (name !== 'messages' && !messagesSurface.hidden) {
    messagesRequest += 1;
    dmThreadSyncRequest += 1;
    activeConversation = null;
    disposeDmTimeline(byId('message-thread-feed'));
    window.__sautilinkClearMessageReply?.();
    void stopDmPeerActivityPresence();
  }
  if (name !== 'messages' && dmConversationRealtimeChannel) void stopDmConversationRealtime();
  if (name !== 'stream') pauseHomeFeedVideos();
  streamSurface.hidden = name !== 'stream';
  byId('post-surface').hidden=name!=='post';
  notificationsSurface.hidden = name !== 'notifications';
  circlesSurface.hidden = name !== 'circles';
  messagesSurface.hidden = name !== 'messages';
  discoverSurface.hidden = name !== 'discover';
  savedSurface.hidden = name !== 'saved';
  appealsSurface.hidden = name !== 'appeals';
  moderationSurface.hidden = name !== 'moderation';
  conversationSurface.hidden = name !== 'conversation';
  settingsSurface.hidden = name !== 'settings';
  menuSurface.hidden = name !== 'menu';
  profileSurface.hidden = name !== 'profile';
  viewTitle.textContent = name === 'post'?'Post':name === 'menu'
    ? 'Menu'
    : name === 'settings'
      ? 'Settings'
      : name === 'profile'
      ? 'Profile'
    : name === 'notifications'
      ? 'Notifications'
      : name === 'messages'
        ? 'Chats'
        : name === 'discover'
          ? 'Discover'
          : name === 'saved'
            ? 'Saved'
            : name === 'appeals'
              ? 'Appeals'
              : name === 'moderation'
                ? 'Moderation'
                : name === 'conversation'
              ? 'Comments'
              : name === 'circles'
                ? 'Room'
                : 'Home';
  document.querySelectorAll('[data-member-view]').forEach((button) => {
    const active = button.dataset.memberView === (name==='post'?'stream':name);
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (enteringList) {window.scrollTo({top:0,behavior:'instant'});window.requestAnimationFrame?.(()=>{if(!listSurface.hidden)window.scrollTo({top:0,behavior:'instant'});});}
  syncHomeFeedVideoPlayback();
  if(returningHome&&memberSurfaceRetention.owns('stream',currentMemberId,activeHomeFeed)){const owner=currentMemberId;window.requestAnimationFrame?.(()=>{if(owner===currentMemberId&&!streamSurface.hidden)window.scrollTo({top:homeReturnScrollY,behavior:'instant'});});}
}

function memberProfilePath(username) {
  return `/u/${encodeURIComponent(username)}`;
}

function readProfileRoute(pathname = window.location.pathname) {
  const match = pathname.match(/^(?:\/app)?\/u\/([^/]+)\/?$/);
  if (!match) return null;

  try {
    const decoded = decodeURIComponent(match[1]);
    const username = decoded.toLowerCase();
    if (usernameError(username)) return { invalid: true, username: '' };
    return { invalid: false, username };
  } catch {
    return { invalid: true, username: '' };
  }
}

function showMemberSurface(name, { syncUrl = true } = {}) {
  if (name === 'messages' || name === 'circles') { openAppOnlyFeature(name === 'messages' ? 'Messages' : 'Rooms'); return; }
  if (!currentMember || !['stream', 'discover', 'saved', 'appeals', 'moderation', 'notifications', 'messages', 'circles', 'settings', 'menu', 'profile'].includes(name)) return;
  setMemberNavigation(name);

  if (name === 'menu') {
    closeProfileEditor();
    renderMenuPage();
  } else if (name === 'profile') {
    renderProfile(currentMember, { owner: true });
  } else {
    closeProfileEditor();
    if (name === 'stream') {
      byId('sauti-composer').hidden = false;
      syncHomeFeedModeUi();
      if (syncUrl && !memberSurfaceRetention.owns('stream', currentMemberId, activeHomeFeed)) void loadStream({ reset: true });
    }
    if (name === 'discover') {
      byId('discover-query').value = '';
      void loadDiscover('');
    }
    if (name === 'saved') void loadSavedSauti();
    if (name === 'appeals') void loadAppeals();
    if (name === 'moderation') void loadModerationWorkspace();
    if (name === 'settings') void loadSettings();
    if (name === 'notifications') void loadNotifications();
    if (name === 'messages') void loadMessagesInbox();
    if (name === 'circles') {
      setCircleCreateOpen(false);
      void loadCircles();
    }
  }

  if (!syncUrl) return;
  const nextPath = name === 'profile'
    ? memberProfilePath(currentMember.username)
    : name === 'discover'
      ? '/discover'
      : name === 'saved'
        ? '/saved'
        : name === 'appeals'
          ? '/appeals'
          : name === 'moderation'
            ? '/moderation'
            : name === 'settings'
              ? '/settings'
              : name === 'menu'
                ? '/menu'
                : name === 'notifications'
          ? '/notifications'
          : name === 'messages'
            ? messagePath()
            : name === 'circles'
              ? circlePath()
              : '/home';
  if (window.location.pathname !== nextPath || window.location.search) {
    window.history.pushState({}, '', nextPath);
    window.dispatchEvent(new Event('sautilink:routechange'));
  }
  if (name === 'stream') syncHomeFeedVideoPlayback();
}

function showProfileRouteState(type, username = '') {
  document.body.classList.remove('auth-entry');
  delete document.body.dataset.authMode;
  loadingView.hidden = true;
  authView.hidden = true;
  memberView.hidden = false;
  setMemberNavigation('profile');
  closeProfileEditor();

  byId('profile-card').hidden = true;
  const state = byId('profile-route-state');
  state.hidden = false;
  state.dataset.state = type;

  const safeUsername = username ? `@${username}` : 'This profile';
  const copy = {
    loading: ['Opening profile…', `Looking up ${safeUsername}.`],
    unavailable: ['Profile unavailable', `${safeUsername} does not exist or is not discoverable.`],
    error: ['Profile could not be opened', 'Something went wrong while loading this profile. Try again.'],
  };
  const [title, message] = copy[type] || copy.error;
  byId('profile-route-title').textContent = title;
  byId('profile-route-message').textContent = message;
  document.body.classList.remove('app-booting');
}

function showDiscoverableProfile(profile) {
  document.body.classList.remove('auth-entry');
  delete document.body.dataset.authMode;
  loadingView.hidden = true;
  authView.hidden = true;
  memberView.hidden = false;
  setMemberNavigation('profile');
  closeProfileEditor();
  renderProfile(profile, { owner: false });

  if (!currentMember) {
    railAccount.hidden = true;
    mobileSignoutButton.hidden = true;
  }
  document.body.classList.remove('app-booting');
}

async function loadDiscoverableProfile(username) {
  const requestId = ++profileRouteRequest;
  showProfileRouteState('loading', username);

  const { data, error } = await supabase
    .from('social_profiles')
    .select('id, username, display_name, bio, avatar_key, updated_at, location, website_url, is_discoverable, is_verified, verification_badge_type, followers_count, following_count')
    .eq('username', username)
    .maybeSingle();

  if (requestId !== profileRouteRequest) return;
  if (error) return showProfileRouteState('error', username);
  if (!data) return showProfileRouteState('unavailable', username);
  showDiscoverableProfile(data);
}

function normalizeHomeFeedRoute() {
  if (!/^\/(?:home|app)\/?$/.test(window.location.pathname)) return;
  const route = new URL(window.location.href);
  if (!route.searchParams.has('feed')) return;
  route.searchParams.delete('feed');
  window.history.replaceState(window.history.state, '', `${route.pathname}${route.search}${route.hash}`);
}

async function applyLocationRoute() {
  normalizeHomeFeedRoute();
  const appOnlyFeature=appOnlyFeatureForPath(window.location.pathname);
  if(appOnlyFeature){
    window.history.replaceState(window.history.state,'',appOnlyReturnPath());
    await applyLocationRoute();
    openAppOnlyFeature(appOnlyFeature);
    return;
  }
  rememberAppOnlyReturnPath(window.location.pathname+window.location.search+window.location.hash);
  const storyRoute=/^\/(?:app\/)?stories\/([0-9a-f-]{36})\/?$/i.exec(location.pathname);
  if(storyRoute&&currentMemberId){if(memberView.hidden)memberView.hidden=false;await memberStories?.openId(storyRoute[1]);return;}
  if (!/^\/(?:app\/)?compose\/?$/.test(window.location.pathname) && byId('sauti-composer-dialog')?.open) {
    closeSautiComposer({ restoreFocus: false, syncUrl: false });
  }
  const authRoute = window.location.pathname.match(/^\/(login|signup)\/?$/);
  if (authRoute) {
    profileRouteRequest += 1;
    if (currentMember) {
      window.history.replaceState({}, '', '/home');
      showMemberSurface('stream', { syncUrl: false });
      return;
    }
    showSignedOut(authRoute[1]);
    return;
  }

  if (/^\/(?:app\/)?compose\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('stream');
    closeProfileEditor();
    openSautiComposer({ focus: false });
    return;
  }

  const shortVideoRoute = readShortVideoRoute();
  if (shortVideoRoute) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    if (shortVideoRoute.invalid) {
      window.history.replaceState({}, '', shortVideoPath());
      showToast('That Short Video address is invalid. Opening the latest videos instead.', 'error');
    }
    activeHomeFeed = 'short-videos';
    showMemberSurface('stream', { syncUrl: false });
    closeProfileEditor();
    byId('sauti-composer').hidden = true;
    resetStreamState();
    await loadStream({ reset: true });
    requestShortVideosFromTab(shortVideoRoute.postId, 'for-you');
    return;
  }

  const conversationRoute = readConversationRoute();
  if (conversationRoute) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    if (conversationRoute.fromNotification && !conversationRoute.invalid) {
      const memberId = currentMemberId;
      const { data: target } = await supabase.from('social_posts')
        .select('id, circle_id, root_post_id, parent_post_id')
        .eq('id', conversationRoute.postId).maybeSingle();
      if (currentMemberId !== memberId || readConversationRoute()?.postId !== conversationRoute.postId) return;
      if (target?.root_post_id && target.parent_post_id && !target.circle_id) {
        setMemberNavigation('stream');
        await loadSharedSautiTarget(target.root_post_id);
        if (currentMemberId !== memberId || readConversationRoute()?.postId !== target.id) return;
        if (memberCommentSheet?.open(target.id)) return;
      }
    }
    const enteringComments = conversationSurface.hidden && !conversationRoute.viewPost;
    setMemberNavigation(conversationRoute.viewPost && !conversationRoute.invalid ? 'stream' : 'conversation');
    if (enteringComments) window.scrollTo(0, 0);
    closeProfileEditor();
    if (conversationRoute.invalid) {
      byId('conversation-loading').hidden = true;
      byId('conversation-error').hidden = false;
      byId('conversation-error-copy').textContent = 'That post conversation address is invalid.';
      return;
    }
    if (conversationRoute.viewPost) {
      await loadSharedSautiTarget(conversationRoute.postId);
    } else {
      await loadConversation(conversationRoute.postId);
    }
    return;
  }

  const messageRoute = readMessageRoute();
  if (messageRoute) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('messages');
    if (messageRoute.invalid) {
      window.history.replaceState({}, '', messagePath());
      await loadMessagesInbox();
      showToast('That conversation address is unavailable.', 'error');
      return;
    }
    if (messageRoute.conversationId) {
      await loadMessageThread(messageRoute.conversationId, messageRoute.messageId);
    } else {
      await loadMessagesInbox();
    }
    return;
  }

  const circleRoute = readCircleRoute();
  if (circleRoute) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('circles');
    setCircleCreateOpen(false);
    if (circleRoute.invalid) {
      showCircleRouteState('unavailable');
      return;
    }
    if (circleRoute.slug) {
      const canonicalPath = circlePath(circleRoute.slug);
      if (window.location.pathname !== canonicalPath) window.history.replaceState({}, '', canonicalPath);
      await loadCircleDetail(circleRoute.slug);
    } else {
      await loadCircles();
    }
    return;
  }

  if (/^(?:\/app)?\/discover\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('discover');
    if (window.location.pathname !== '/discover') window.history.replaceState({}, '', '/discover' + window.location.search);
    closeProfileEditor();
    const query = normalizeDiscoverQuery(new URL(window.location.href).searchParams.get('q') || '');
    byId('discover-query').value = query;
    await loadDiscover(query);
    return;
  }

  if (/^(?:\/app)?\/saved\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('saved');
    if (window.location.pathname !== '/saved') window.history.replaceState({}, '', '/saved');
    closeProfileEditor();
    await loadSavedSauti();
    return;
  }

  if (/^(?:\/app)?\/appeals\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('appeals');
    if (window.location.pathname !== '/appeals') window.history.replaceState({}, '', '/appeals');
    closeProfileEditor();
    await loadAppeals();
    return;
  }

  if (/^(?:\/app)?\/moderation\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('moderation');
    if (window.location.pathname !== '/moderation') window.history.replaceState({}, '', '/moderation');
    closeProfileEditor();
    await loadModerationWorkspace();
    return;
  }

  if (/^(?:\/app)?\/settings\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('settings');
    if (window.location.pathname !== '/settings') window.history.replaceState({}, '', '/settings');
    closeProfileEditor();
    await loadSettings();
    return;
  }

  if (/^(?:\/app)?\/menu\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (!currentMember) {
      showSignedOut('login');
      return;
    }
    setMemberNavigation('menu');
    if (window.location.pathname !== '/menu') window.history.replaceState({}, '', '/menu');
    closeProfileEditor();
    renderMenuPage();
    return;
  }

  if (/^(?:\/app)?\/notifications\/?$/.test(window.location.pathname)) {
    profileRouteRequest += 1;
    if (currentMember) {
      if (window.location.pathname !== '/notifications') window.history.replaceState({}, '', '/notifications');
      showMemberSurface('notifications', { syncUrl: false });
    }
    else showSignedOut('login');
    return;
  }

  const route = readProfileRoute();

  if (!route) {
    profileRouteRequest += 1;
    if (currentMember) {
      const sharedSauti = /^(?:\/app\/?|\/home\/?)$/.test(window.location.pathname) ? readSharedSautiTarget() : '';
      if (sharedSauti) {
        window.history.replaceState({}, '', conversationPath(sharedSauti));
        setMemberNavigation('conversation');
        closeProfileEditor();
        await loadConversation(sharedSauti);
      } else {
        if (/^\/app\/?$/.test(window.location.pathname)) window.history.replaceState({}, '', '/home');
        byId('sauti-composer').hidden = false;
        showMemberSurface('stream', { syncUrl: false });
      }
    } else {
      showSignedOut('login');
    }
    return;
  }

  if (route.invalid) {
    profileRouteRequest += 1;
    showProfileRouteState('unavailable');
    return;
  }

  const canonicalPath = memberProfilePath(route.username);
  if (window.location.pathname !== canonicalPath) {
    window.history.replaceState({}, '', canonicalPath);
  }

  if (currentMember?.username === route.username) {
    profileRouteRequest += 1;
    loadingView.hidden = true;
    authView.hidden = true;
    memberView.hidden = false;
    setMemberNavigation('profile');
    renderProfile(currentMember, { owner: true });
    return;
  }

  await loadDiscoverableProfile(route.username);
}

function renderMember(profile, userId = currentMemberId) {
  document.body.classList.remove('auth-entry');
  delete document.body.dataset.authMode;
  const displayName = profile.display_name || profile.full_name || profile.username;
  const username = profile.username;
  currentMember = { ...profile };
  currentMemberId = userId || profile.id || currentMemberId;
  if(typeof CustomEvent==='function')window.dispatchEvent?.(new CustomEvent('sautilink:member-account',{detail:{id:currentMemberId}}));

  renderProfileAvatar(byId('member-avatar'), currentMember, displayName);
  if (byId('composer-author-name')) byId('composer-author-name').textContent = displayName;
  renderProfileAvatar(byId('rail-avatar'), currentMember, displayName);
  setInlineVerifiedName(byId('rail-name'), displayName, currentMember);
  byId('rail-username').textContent = `@${username}`;
  renderProfile(currentMember);

  loadingView.hidden = true;
  authView.hidden = true;
  memberView.hidden = false;
  railAccount.hidden = false;
  syncVerificationRemovalControl(currentMember);
  mobileSignoutButton.hidden = false;
  document.querySelectorAll('[data-open-sauti-composer]').forEach((button) => { button.disabled = false; });
  byId('sauti-body').disabled = false;
  byId('sauti-media-add').disabled = false;
  byId('sauti-camera-add').disabled = false;
  void prepareComposer().then(receivePendingPwaShare);
  syncComposerOnlineState();
  showMemberSurface('stream', { syncUrl: false });
  document.body.classList.remove('app-booting');
  void loadStream({ reset: true });
  void ensureDmInboxRealtime();
  void ensureSettingsPreferences()
    .then((preferences) => {
      currentSettingsPreferences = preferences;
      void syncMemberActivityPresence();
      if (!messageBadgesEnabled()) syncMessageBadges(0);
      else void refreshMessageBadge();
      if (activeConversation?.id) {
        void startDmPeerActivityPresence(activeConversation.peerId);
        void startDmConversationRealtime(activeConversation.id);
      }
    })
    .catch(() => { currentSettingsPreferences = null; });
  void refreshNotificationBadge();
  void refreshMessageBadge();
  void syncModerationAccess();
}

async function showSignupRequirements(user) {
  let timer;
  const { data: requirements, error } = await Promise.race([
    supabase.rpc('get_signup_requirements'),
    new Promise((resolve) => {
      timer = window.setTimeout(() => resolve({ data: null, error: new Error('Request timed out.') }), 6000);
    }),
  ]).finally(() => window.clearTimeout(timer));
  if (error || !requirements) {
    showAuthPanel('signupPhone');
    setMessage(byId('signup-phone-message'), 'We could not load your signup requirements. Refresh and try again.');
    byId('signup-phone-form').hidden = true;
    byId('signup-phone-continue').hidden = true;
    return true;
  }
  if (!requirements.required || (requirements.phoneVerified && requirements.termsAccepted)) return false;

  const accepted = requirements.termsAccepted === true;
  const verified = requirements.phoneVerified === true;
  byId('signup-phone-terms-label').hidden = accepted;
  byId('signup-phone-terms-consent').required = !accepted;
  byId('signup-phone-decline').textContent = accepted ? 'Sign out' : "I don't agree · Sign out";
  byId('signup-phone-form').hidden = verified;
  byId('signup-phone-verify-form').hidden = verified || !signupPhoneChange;
  byId('signup-phone-continue').hidden = !verified;
  const phoneInput = byId('signup-phone-number');
  if (!phoneInput.value) {
    phoneInput.value = normalizeSignupPhone(pendingSignup?.phone || user?.user_metadata?.sautilink_signup_phone || '');
  }
  byId('signup-phone-method').value = signupPhoneMethod(
    pendingSignup?.phoneChannel || user?.user_metadata?.sautilink_phone_otp_channel,
  );
  setMessage(byId('signup-phone-message'), '', '');
  showAuthPanel('signupPhone');
  return true;
}

async function loadMember(user) {
  currentAccountEmail = normalizeEmail(user?.email || '');
  syncAccountSecurityEmail();

  const { data: account, error: accountError } = await supabase
    .from('account_profiles')
    .select('username, full_name')
    .eq('id', user.id)
    .maybeSingle();

  if (accountError) {
    showSignedOut('login');
    setMessage(byId('login-message'), 'Your session opened, but your profile could not be loaded. Try again.');
    return;
  }

  if (!account) {
    if (await showSignupRequirements(user)) return;
    const suggestedUsername = normalizeUsername(user.user_metadata?.username || '');
    const suggestedName = String(user.user_metadata?.full_name || suggestedUsername).trim();
    byId('onboarding-username').value = suggestedUsername;
    byId('onboarding-name').value = suggestedName;
    setMessage(byId('onboarding-message'), '', '');
    showAuthPanel('onboarding');
    return;
  }

  const { data: social, error: socialError } = await supabase
    .from('social_profiles')
    .select('id, username, display_name, bio, avatar_key, updated_at, location, website_url, is_discoverable, is_verified, verification_badge_type, followers_count, following_count')
    .eq('id', user.id)
    .maybeSingle();

  if (socialError || !social) {
    showSignedOut('login');
    setMessage(byId('login-message'), 'Your account is secure, but social profile setup is unavailable right now.');
    return;
  }

  renderMember({ ...account, ...social }, user.id);
  void loadDeletionRequestState();
  await applyLocationRoute();
}

async function completeOnboarding(username, displayName) {
  const { data, error } = await supabase.rpc('complete_social_onboarding', {
    p_username: username,
    p_display_name: displayName,
  });
  if (error) throw error;
  renderMember(data, data.id);
  await applyLocationRoute();
  if(currentMemberId===data.id)void showSuggestedProfiles({client:supabase,owner:()=>currentMemberId,renderProfile:renderDiscoverProfile});
}

async function checkUsername(value, stateNode, options = {}) {
  const username = normalizeUsername(value);
  const requestId = ++usernameRequest;
  availableUsername = '';
  const invalid = usernameError(username);

  if (invalid) {
    stateNode.textContent = invalid;
    stateNode.className = 'field-hint bad';
    return false;
  }

  stateNode.textContent = 'Checking availability…';
  stateNode.className = 'field-hint';
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(USERNAME_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action: 'check_username', username }),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null);
    if (requestId !== usernameRequest) return false;
    if (!response.ok || payload?.ok === false) throw new Error(payload?.error?.message || 'Availability check failed.');
    if (payload?.data?.available) {
      availableUsername = username;
      stateNode.textContent = `@${username} is available.`;
      stateNode.className = 'field-hint good';
      return true;
    }
    stateNode.textContent = `@${username} is already taken.`;
    stateNode.className = 'field-hint bad';
    return false;
  } catch (error) {
    if (requestId !== usernameRequest) return false;
    stateNode.textContent = error?.name === 'AbortError' ? 'Availability check timed out.' : 'Unable to check that username right now.';
    stateNode.className = 'field-hint bad';
    if (options.throwOnFailure) throw error;
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

document.querySelectorAll('[data-auth-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    const mode = button.dataset.authMode;
    if (mode === 'login' || mode === 'signup') {
      const nextPath = mode === 'signup' ? '/signup' : '/login';
      if (window.location.pathname !== nextPath) window.history.pushState({}, '', nextPath);
      showAuthPanel(mode);
    }
  });
});

document.querySelectorAll('[data-password-toggle]').forEach((button) => {
  button.addEventListener('click', () => {
    const input = byId(button.dataset.passwordToggle);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Hide' : 'Show';
    button.setAttribute('aria-pressed', String(show));
  });
});

document.querySelectorAll('[data-preview-nav]').forEach((button) => {
  button.addEventListener('click', () => {
    showToast('This area opens in a later focused slice.', 'error');
  });
});

document.querySelectorAll('[data-member-view]').forEach((button) => {
  button.addEventListener('click', () => {
    if (!currentMember) {
      if (button.dataset.memberView === 'stream') window.location.assign('/login');
      return;
    }
    showMemberSurface(button.dataset.memberView);
  });
});

document.addEventListener('click', (event) => {
  if (!currentMember) return;
  if (event.target.closest('[data-marketplace-preview]')) openAppOnlyFeature('Marketplace');
  if (event.target.closest('[data-live-preview]')) openAppOnlyFeature('Live');
});

document.querySelector('[data-mobile-shorts]')?.addEventListener('click', () => {
  if (!currentMember) return;
  const onHome = /^\/(?:home|app)\/?$/.test(window.location.pathname);
  if (!onHome) showMemberSurface('stream');
  void selectHomeFeed('short-videos');
});

menuSurface.addEventListener('click', (event) => {
  const view = event.target.closest('[data-member-view]');
  if (view) {
    event.preventDefault();
    if (currentMember) showMemberSurface(view.dataset.memberView);
    return;
  }

  const compose = event.target.closest('[data-open-sauti-composer]');
  if (compose) {
    event.preventDefault();
    byId('open-sauti-composer')?.click();
    return;
  }

  const signout = event.target.closest('[data-menu-source-id="signout-button"]');
  if (signout) {
    event.preventDefault();
    byId('signout-button')?.click();
  }
});

byId('discover-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void loadDiscover(byId('discover-query').value);
});
byId('discover-retry').addEventListener('click', () => void loadDiscover(byId('discover-query').value));
byId('saved-retry').addEventListener('click', () => void loadSavedSauti());

byId('appeals-retry').addEventListener('click', () => void loadAppeals());
byId('appeals-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-appeal-action-id]');
  if (!button) return;
  const actionId = String(button.dataset.appealActionId || '');
  void moderationRequest('/api/appeals')
    .then((data) => {
      const action = (data.actions || []).find((row) => String(row.id) === actionId);
      if (action) openAppealDialog(action);
    })
    .catch(() => showToast('This moderation decision could not be opened.', 'error'));
});
byId('appeal-dialog-close').addEventListener('click', closeAppealDialog);
byId('appeal-cancel').addEventListener('click', closeAppealDialog);
byId('appeal-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const actionId = String(byId('appeal-action-id').value || '');
  const reason = String(byId('appeal-reason').value || '').trim();
  const submit = form.querySelector('[type="submit"]');
  setMessage(byId('appeal-message'), '', '');
  if (!actionId || !reason) return setMessage(byId('appeal-message'), 'Explain why this decision should be reviewed again.');
  setBusy(submit, true, 'Submitting…');
  try {
    await moderationRequest('/api/appeals', {
      method: 'POST',
      body: { action_id: actionId, reason },
    });
    closeAppealDialog();
    showToast('Appeal submitted for senior review.');
    await loadAppeals();
  } catch (error) {
    setMessage(byId('appeal-message'), error?.message || 'This appeal could not be submitted.');
  } finally {
    setBusy(submit, false, '');
  }
});

byId('moderation-retry').addEventListener('click', () => void loadModerationWorkspace());
byId('moderation-report-refresh').addEventListener('click', () => void loadModerationReports());
byId('moderation-appeal-refresh').addEventListener('click', () => void loadModerationAppeals());
byId('moderation-audit-refresh').addEventListener('click', () => void loadModerationAudit());
byId('moderation-identity-refresh').addEventListener('click', () => void loadModerationIdentityRequests());
byId('moderation-report-status').addEventListener('change', () => void loadModerationReports());
byId('moderation-appeal-status').addEventListener('change', () => void loadModerationAppeals());

byId('moderation-tabs').addEventListener('click', (event) => {
  const button = event.target.closest('[data-moderation-tab]');
  if (!button) return;
  const tab = button.dataset.moderationTab;
  byId('moderation-tabs').querySelectorAll('[data-moderation-tab]').forEach((item) => {
    item.setAttribute('aria-selected', String(item === button));
  });
  byId('moderation-reports-panel').hidden = tab !== 'reports';
  byId('moderation-appeals-panel').hidden = tab !== 'appeals';
  byId('moderation-identity-panel').hidden = tab !== 'identity';
  byId('moderation-audit-panel').hidden = tab !== 'audit';
  if (tab === 'reports') void loadModerationReports();
  if (tab === 'appeals') void loadModerationAppeals();
  if (tab === 'identity') void loadModerationIdentityRequests();
  if (tab === 'audit') void loadModerationAudit();
});


byId('moderation-identity-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-identity-decision]');
  if (!button) return;
  void decideModerationIdentityRequest(button.dataset.identityRequestId, button.dataset.identityDecision);
});

byId('moderation-report-list').addEventListener('click', (event) => {
  const row = event.target.closest('[data-moderation-report-id]');
  if (!row) return;
  selectedModerationReportId = String(row.dataset.moderationReportId || '');
  renderModerationReports();
});

byId('moderation-report-detail').addEventListener('click', (event) => {
  const claim = event.target.closest('[data-claim-report]');
  if (claim) {
    void claimModerationReport(claim.dataset.claimReport);
    return;
  }
  const decision = event.target.closest('[data-moderation-decision]');
  if (decision) void decideModerationReport(decision.dataset.reportId, decision.dataset.moderationDecision);
});

byId('moderation-appeal-list').addEventListener('click', (event) => {
  const claim = event.target.closest('[data-claim-appeal]');
  if (claim) {
    void claimModerationAppeal(claim.dataset.claimAppeal);
    return;
  }
  const decision = event.target.closest('[data-appeal-decision]');
  if (decision) void decideModerationAppeal(decision.dataset.appealId, decision.dataset.appealDecision);
});

byId('circles-create-toggle').addEventListener('click', () => setCircleCreateOpen(true));
byId('circle-create-close').addEventListener('click', () => setCircleCreateOpen(false));
byId('circle-create-cancel').addEventListener('click', () => setCircleCreateOpen(false));
byId('circle-slug').addEventListener('input', (event) => {
  event.currentTarget.value = normalizeCircleSlug(event.currentTarget.value);
});
byId('circle-create-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentMemberId) return;
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('circle-create-message');
  const name = String(form.name.value || '').trim();
  const slug = normalizeCircleSlug(form.slug.value);
  const description = String(form.description.value || '').trim();
  const joinPolicy = form.join_policy.value;
  setMessage(message, '', '');

  if (!name || name.length > 80) return setMessage(message, 'Use a Room name between 1 and 80 characters.');
  const invalidSlug = circleSlugError(slug);
  if (invalidSlug) return setMessage(message, invalidSlug);
  if (description.length > 1000) return setMessage(message, 'Keep the Room description within 1000 characters.');
  if (!['open', 'approval', 'private'].includes(joinPolicy)) return setMessage(message, 'Choose a valid membership type.');

  setBusy(submit, true, 'Creating…');
  try {
    const { data, error } = await supabase
      .from('social_circles')
      .insert({
        owner_id: currentMemberId,
        slug,
        name,
        description,
        join_policy: joinPolicy,
      })
      .select('id, owner_id, slug, name, description, join_policy, created_at')
      .single();
    if (error) throw error;
    setCircleCreateOpen(false);
    showToast('Room created.');
    await loadComposerAudiences();
    window.history.pushState({}, '', circlePath(data.slug));
    await loadCircleDetail(data.slug);
  } catch (error) {
    const duplicate = error?.code === '23505';
    setMessage(message, duplicate ? 'That Room username is already in use.' : 'The Room could not be created. Check the fields and try again.');
  } finally {
    setBusy(submit, false, '');
  }
});
byId('circles-retry').addEventListener('click', () => loadCircles());
byId('circles-list').addEventListener('click', (event) => {
  const card = event.target.closest('[data-circle-slug]');
  if (!card) return;
  const slug = card.dataset.circleSlug;
  if (activeCircle?.circle.slug === slug) return;
  window.history.pushState({}, '', circlePath(slug));
  void loadCircleDetail(slug);
});
byId('circle-back').addEventListener('click', () => showMemberSurface('circles'));
byId('circle-route-home').addEventListener('click', () => showMemberSurface('circles'));
byId('circle-primary-action').addEventListener('click', () => void handleCirclePrimaryAction());
document.addEventListener('sautilink:room-settings-saved', ({ detail }) => {
  if (detail?.id !== activeCircle?.circle?.id) return;
  Object.assign(activeCircle.circle, detail);
  byId('circle-detail-name').textContent = detail.name;
  byId('circle-detail-description').textContent = detail.description || 'No description yet.';
  syncCirclePrimaryAction(activeCircle.circle, activeCircle.membership, activeCircle.request);
  syncCircleStreamAccess(activeCircle.circle, activeCircle.membership);
  void loadCircleMembers(detail.id);
});
byId('circle-sauti-body').addEventListener('input', () => {
  roomTypingAt = Date.now();
  updateCircleComposerState();
});
byId('room-reply-clear').addEventListener('click', () => setRoomReplyTarget(null));
byId('circle-sauti-composer').addEventListener('sautilink:room-attachments', updateCircleComposerState);
byId('circle-sauti-composer').addEventListener('submit', async (event) => {
  event.preventDefault();
  await shareCircleSauti();
});
byId('circle-stream-retry').addEventListener('click', () => {
  if (activeCircle?.circle) void loadCircleStream(activeCircle.circle.id, { reveal: true });
});
byId('room-history-more').addEventListener('click', () => {
  if (activeCircle?.circle) void loadCircleStream(activeCircle.circle.id, { older: true });
});
byId('room-jump-latest').addEventListener('click', () => {
  const feed = byId('circle-stream-feed');
  feed.scrollTop = feed.scrollHeight;
  byId('room-jump-latest').hidden = true;
});
byId('circle-stream-feed').addEventListener('scroll', (event) => {
  const feed = event.currentTarget;
  if (feed.scrollHeight - feed.clientHeight - feed.scrollTop < 96) byId('room-jump-latest').hidden = true;
}, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && activeCircle?.circle && !circlesSurface.hidden && !byId('circle-detail').hidden) {
    void loadCircleStream(activeCircle.circle.id, { quiet: true });
  }
});
byId('circle-requests-list').addEventListener('click', (event) => {
  const action = event.target.closest('[data-circle-request-action]');
  if (!action) return;
  const row = action.closest('[data-requester-id]');
  if (!row) return;
  void decideCircleRequest(row.dataset.requesterId, action.dataset.circleRequestAction, row);
});
byId('circle-members-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-circle-member-remove]');
  if (!button) return;
  const row = button.closest('[data-member-id]');
  if (!row) return;
  void removeCircleMember(button.dataset.circleMemberRemove, row);
});

byId('notifications-retry').addEventListener('click', () => loadNotifications());
byId('notifications-mark-all').addEventListener('click', () => markAllNotificationsRead());
byId('notifications-list').addEventListener('click', (event) => {
  const item = event.target.closest('[data-notification-id]');
  if (!item) return;
  void (async () => {
    await markNotificationRead(item.dataset.notificationId, item);
    if (item.dataset.notificationRoute) {
      if (currentMemberId) {
        window.history.pushState({}, '', item.dataset.notificationRoute);
        await applyLocationRoute();
      } else {
        window.location.assign(item.dataset.notificationRoute);
      }
      return;
    }
    if (item.dataset.circleSlug) window.location.assign(circlePath(item.dataset.circleSlug));
  })();
});

byId('message-new-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void startDirectMessageByUsername(byId('message-new-username').value);
});
byId('messages-search').addEventListener('input', filterMessageInbox);
byId('messages-retry').addEventListener('click', () => loadMessagesInbox());
byId('messages-inbox-list').addEventListener('click', (event) => {
  const account = event.target.closest('[data-message-account-id]');
  if (account) {
    account.disabled = true;
    void openDirectConversation(account.dataset.messageAccountId, account.dataset.username)
      .finally(() => { account.disabled = false; });
    return;
  }
  const item = event.target.closest('[data-conversation-id]');
  if (!item) return;
  const conversationId = item.dataset.conversationId;
  window.history.pushState({}, '', messagePath(conversationId));
  void loadMessageThread(conversationId);
});
byId('message-thread-back').addEventListener('click', () => {
  window.history.pushState({}, '', messagePath());
  void loadMessagesInbox();
});
byId('message-thread-retry').addEventListener('click', () => {
  if (activeConversation?.id) void loadMessageThread(activeConversation.id);
  else void applyLocationRoute();
});
byId('message-thread-hide').addEventListener('click', () => void hideActiveConversation());
byId('message-thread-mute').addEventListener('click', () => void toggleMessageThreadMute());
byId('message-thread-block').addEventListener('click', () => void toggleMessageThreadBlock());
byId('message-body').addEventListener('input', () => {
  updateMessageComposerState();
  const hasText = Boolean(byId('message-body').value.trim());
  void broadcastDmTyping(hasText);
});
byId('message-composer').addEventListener('submit', (event) => {
  event.preventDefault();
  void sendDirectMessage();
});
byId('message-thread-feed').addEventListener('click', (event) => {
  const report = event.target.closest('[data-report-dm-message]');
  if (report) {
    openReportDialog('message', report.dataset.reportDmMessage, 'Report this private message to SautiLink.');
    return;
  }
  const remove = event.target.closest('[data-delete-dm-message]');
  if (remove) void deleteDirectMessage(remove.dataset.deleteDmMessage, remove);
});

window.addEventListener('focus', () => {
  if (currentMemberId) {
    void refreshCurrentMemberAvatar();
    void refreshNotificationBadge();
    void refreshMessageBadge();
    void ensureDmInboxRealtime();
    if (!notificationsSurface.hidden) void loadNotifications();
    if (!messagesSurface.hidden && !activeConversation?.id && !byId('messages-inbox').hidden) void loadMessagesInbox();
    if (activeConversation?.id) void refreshActiveConversationProfile();
    if (activeConversation?.id) void syncActiveMessageThreadRealtime({ markRead: true });
  }
});

document.addEventListener('visibilitychange', () => {
  void syncMemberActivityVisibility();
  syncHomeFeedVideoPlayback();
  if (document.visibilityState === 'visible' && currentMemberId) {
    void ensureDmInboxRealtime();
    if (!notificationsSurface.hidden) void loadNotifications();
    if (!messagesSurface.hidden && !activeConversation?.id && !byId('messages-inbox').hidden) void loadMessagesInbox();
    if (activeConversation?.id) void refreshActiveConversationProfile();
    if (activeConversation?.id) void syncActiveMessageThreadRealtime({ markRead: true });
  }
});

const homePlaybackSurfaceObserver = new MutationObserver(syncHomeFeedVideoPlayback);
document.addEventListener(VIDEO_AUTOPLAY_EVENT, (event) => {
  byId('settings-video-autoplay').checked = event.detail.enabled;
  if (event.detail.enabled) syncHomeFeedVideoPlayback();
  else {
    homeVideoVisibility.forEach((_ratio, video) => { delete video.dataset.sautiManualPlay; });
    pauseHomeFeedVideos();
  }
});
document.querySelectorAll('dialog').forEach((dialog) => {
  homePlaybackSurfaceObserver.observe(dialog, { attributes: true, attributeFilter: ['open'] });
});
for(const surface of [streamSurface,profileSurface,discoverSurface,savedSurface,circlesSurface,byId('post-surface')])homePlaybackSurfaceObserver.observe(surface,{attributes:true,attributeFilter:['hidden']});
homePlaybackSurfaceObserver.observe(memberView, { attributes: true, attributeFilter: ['hidden'] });
homePlaybackSurfaceObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

byId('show-recovery').addEventListener('click', () => showAuthPanel('recovery'));
byId('show-passwordless').addEventListener('click', () => showAuthPanel('passwordless'));
byId('auth-result-close').addEventListener('click', () => {
  byId('auth-result').hidden = true;
});
byId('cancel-verification').addEventListener('click', () => {
  setPendingSignup(null);
  showAuthPanel('signup');
});

const signupUsername = byId('signup-username');
signupUsername.addEventListener('input', () => {
  const normalized = normalizeUsername(signupUsername.value);
  if (signupUsername.value !== normalized) signupUsername.value = normalized;
  window.clearTimeout(usernameTimer);
  usernameTimer = window.setTimeout(() => checkUsername(normalized, byId('username-state')), 420);
});
signupUsername.addEventListener('blur', () => {
  window.clearTimeout(usernameTimer);
  checkUsername(signupUsername.value, byId('username-state'));
});

byId('onboarding-username').addEventListener('input', (event) => {
  event.currentTarget.value = normalizeUsername(event.currentTarget.value);
});

byId('passwordless-request-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('passwordless-request-message');
  const email = normalizeEmail(form.email.value);
  setMessage(message, '', '');

  const invalidEmail = emailError(email);
  if (invalidEmail) return setMessage(message, invalidEmail);

  setBusy(submit, true, 'Sending code…');
  try {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
      },
    });
    if (error) throw error;
    pendingPasswordlessEmail = email;
    sessionStorage.setItem('sautilink.auth.passwordless_email', email);
    byId('passwordless-verify-form').hidden = false;
    setMessage(message, `An ${EMAIL_OTP_LENGTH}-digit sign-in code was sent. Enter it below.`, 'success');
    byId('passwordless-code').focus();
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('passwordless-verify-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('passwordless-verify-message');
  const code = normalizeEmailOtp(form.code.value);
  setMessage(message, '', '');

  if (!pendingPasswordlessEmail) return setMessage(message, 'Request a fresh SautiLink sign-in email first.');
  if (!isValidEmailOtp(code)) return setMessage(message, `Enter the ${EMAIL_OTP_LENGTH}-digit verification code from your email.`);

  setBusy(submit, true, 'Verifying…');
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: pendingPasswordlessEmail,
      token: code,
      type: 'email',
    });
    if (error) throw error;
    pendingPasswordlessEmail = '';
    sessionStorage.removeItem('sautilink.auth.passwordless_email');
    form.reset();
    showAuthResult('magiclink');
    if (data.user) await loadMember(data.user);
  } catch (error) {
    setMessage(message, emailOtpError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('login-message');
  const email = normalizeEmail(form.email.value);
  const password = form.password.value;
  setMessage(message, '', '');

  const invalidEmail = emailError(email);
  if (invalidEmail) return setMessage(message, invalidEmail);
  if (!password) return setMessage(message, 'Enter your password.');

  setBusy(submit, true, 'Signing in…');
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await loadMember(data.user);
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('signup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('signup-message');
  const username = normalizeUsername(form.username.value);
  const displayName = form.displayName.value.trim();
  const email = normalizeEmail(form.email.value);
  const password = form.password.value;
  const phone = normalizeSignupPhone(form.phone.value);
  const phoneChannel = signupPhoneMethod(form.phoneChannel.value);
  setMessage(message, '', '');

  const invalidUsername = usernameError(username);
  const invalidName = displayNameError(displayName);
  const invalidEmail = emailError(email);
  const invalidPassword = passwordError(password, { username, email });
  if (invalidUsername) return setMessage(message, invalidUsername);
  if (invalidName) return setMessage(message, invalidName);
  if (invalidEmail) return setMessage(message, invalidEmail);
  if (invalidPassword) return setMessage(message, invalidPassword);
  if (form.passwordConfirm.value !== password) return setMessage(message, 'Passwords do not match.');
  if (!phone) return setMessage(message, otpPhoneError(form.phone.value));
  if (!form.termsConsent.checked) return setMessage(message, 'Read and agree to the Terms of Service before creating an account.');

  setBusy(submit, true, 'Creating account…');
  try {
    if (availableUsername !== username) {
      const available = await checkUsername(username, byId('username-state'), { throwOnFailure: true });
      if (!available) return setMessage(message, 'Choose an available username.');
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          username,
          full_name: displayName,
          sautilink_signup_phone: phone,
          sautilink_phone_otp_channel: phoneChannel,
        },
      },
    });
    if (error) throw error;
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw Object.assign(new Error('already registered'), { code: 'user_already_exists' });
    }

    if (data.session) {
      // If consent recording is temporarily unavailable, the phone step will
      // request acceptance again before letting the account enter the app.
      await supabase.rpc('accept_signup_terms');
      await loadMember(data.user);
      return;
    }

    setPendingSignup({ email, username, displayName, phone, phoneChannel, termsAccepted: true });
    byId('verify-email').textContent = email;
    setMessage(byId('verify-message'), '', '');
    showAuthPanel('verify');
    byId('signup-verify-code').focus();
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('signup-verify-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('verify-message');
  const code = normalizeEmailOtp(form.code.value);
  setMessage(message, '', '');

  if (!pendingSignup) return showAuthPanel('signup');
  if (!isValidEmailOtp(code)) return setMessage(message, `Enter the ${EMAIL_OTP_LENGTH}-digit verification code from your email.`);

  setBusy(submit, true, 'Verifying…');
  let verifiedUser = null;
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: pendingSignup.email,
      token: code,
      type: 'email',
    });
    if (error) throw error;
    if (!data?.user) throw new Error('Verified account not found.');
    verifiedUser = data.user;

    if (pendingSignup.termsAccepted) {
      // The phone step will offer the agreement again if saving it fails.
      await supabase.rpc('accept_signup_terms');
    }
    setPendingSignup(null);
    form.reset();
    await loadMember(verifiedUser);
  } catch (error) {
    if (verifiedUser) {
      setPendingSignup(null);
      await loadMember(verifiedUser);
    } else {
      setMessage(message, emailOtpError(error));
      byId('signup-verify-code').focus();
    }
  } finally {
    setBusy(submit, false, '');
  }
});

async function acceptSignupDocuments() {
  if (byId('signup-phone-terms-label').hidden) return;
  if (!byId('signup-phone-terms-consent').checked) {
    throw new Error('Read and agree to the Terms of Service before continuing.');
  }
  const { error } = await supabase.rpc('accept_signup_terms');
  if (error) throw new Error('We could not save your agreement. Try again.');
  byId('signup-phone-terms-label').hidden = true;
}

byId('signup-phone-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = byId('signup-phone-message');
  const submit = form.querySelector('[type="submit"]');
  const phone = normalizeSignupPhone(form.phone.value);
  const channel = signupPhoneMethod(byId('signup-phone-method').value);
  setMessage(message, '', '');
  if (!phone) return setMessage(message, otpPhoneError(form.phone.value));

  setBusy(submit, true, 'Sending code…');
  try {
    await acceptSignupDocuments();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('Your session has expired. Sign in again to finish signup.');
    const { error: preferenceError } = await supabase.auth.updateUser({
      data: { ...user.user_metadata, sautilink_phone_otp_channel: channel },
    });
    if (preferenceError) throw preferenceError;
    const { error } = await supabase.auth.updateUser({ phone });
    if (error) throw error;
    setSignupPhoneChange(phone);
    byId('signup-phone-verify-form').hidden = false;
    setMessage(message, `Code requested by ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}. Enter the latest code below.`, 'success');
    byId('signup-phone-code').focus();
  } catch (error) {
    const deliveryFailed = /unexpected status code returned from hook|sms_send_failed|phone_delivery_failed/i.test(`${error?.message || ''} ${error?.code || ''}`);
    setMessage(message, deliveryFailed
      ? `We could not send the ${channel === 'sms' ? 'SMS' : 'WhatsApp'} code. Check the number and try again${channel === 'sms' ? ', or choose WhatsApp' : ', or choose SMS'}.`
      : error?.message || 'We could not send a verification code. Try again.');
  } finally {
    setBusy(submit, false, '');
  }
});

byId('signup-phone-verify-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = byId('signup-phone-verify-message');
  const submit = form.querySelector('[type="submit"]');
  const code = normalizeSignupCode(form.code.value);
  setMessage(message, '', '');
  if (!signupPhoneChange) return setMessage(message, 'Request a new phone code first.');
  if (!code) return setMessage(message, 'Enter the complete code you just received.');

  setBusy(submit, true, 'Verifying…');
  try {
    const { error } = await supabase.auth.verifyOtp({ phone: signupPhoneChange, token: code, type: 'phone_change' });
    if (error) throw error;
    setSignupPhoneChange('');
    form.reset();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('We could not refresh your account. Sign in again to continue.');
    await loadMember(user);
  } catch (error) {
    setMessage(message, error?.message || 'That code could not be verified. Request a new one and try again.');
  } finally {
    setBusy(submit, false, '');
  }
});

byId('signup-phone-continue').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const message = byId('signup-phone-message');
  setBusy(button, true, 'Continuing…');
  try {
    await acceptSignupDocuments();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error('Sign in again to finish signup.');
    await loadMember(user);
  } catch (error) {
    setMessage(message, error?.message || 'We could not continue signup.');
  } finally {
    setBusy(button, false, '');
  }
});

byId('signup-phone-decline').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    setMessage(byId('signup-phone-message'), 'We could not sign you out. Try again.');
    return;
  }
  showSignedOut('login');
});

byId('resend-verification').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const message = byId('verify-message');
  if (!pendingSignup) return showAuthPanel('signup');
  button.disabled = true;
  setMessage(message, '', '');
  try {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: pendingSignup.email,
    });
    if (error) throw error;
    setMessage(message, `A new ${EMAIL_OTP_LENGTH}-digit verification code has been sent.`, 'success');
    window.setTimeout(() => { button.disabled = false; }, 60000);
  } catch (error) {
    button.disabled = false;
    setMessage(message, friendlyAuthError(error));
  }
});

byId('recovery-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('recovery-message');
  const email = normalizeEmail(form.email.value);
  setMessage(message, '', '');
  const invalidEmail = emailError(email);
  if (invalidEmail) return setMessage(message, invalidEmail);

  setBusy(submit, true, 'Sending link…');
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl('recovery') });
    if (error) throw error;
    setMessage(message, 'If this email belongs to a SautiLink Account, a recovery link is on its way.', 'success');
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('password-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('password-message');
  const password = form.password.value;
  setMessage(message, '', '');
  const invalidPassword = passwordError(password);
  if (invalidPassword) return setMessage(message, invalidPassword);
  if (form.passwordConfirm.value !== password) return setMessage(message, 'Passwords do not match.');
  if (!recoverySession) return setMessage(message, 'Request a fresh recovery link before changing the password.');

  setBusy(submit, true, 'Saving password…');
  try {
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    recoverySession = false;
    window.history.replaceState({}, document.title, '/app/');
    showAuthResult('password_changed');
    await loadMember(data.user);
    showToast('Your password has been updated.');
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('onboarding-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('onboarding-message');
  const username = normalizeUsername(form.username.value);
  const displayName = form.displayName.value.trim();
  setMessage(message, '', '');
  const invalidUsername = usernameError(username);
  const invalidName = displayNameError(displayName);
  if (invalidUsername) return setMessage(message, invalidUsername);
  if (invalidName) return setMessage(message, invalidName);

  setBusy(submit, true, 'Setting up profile…');
  try {
    await completeOnboarding(username, displayName);
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('change-email-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('change-email-message');
  const email = normalizeEmail(form.email.value);
  setMessage(message, '', '');

  if (!currentMember) return setMessage(message, 'Sign in again before changing your account email.');
  const invalidEmail = emailError(email);
  if (invalidEmail) return setMessage(message, invalidEmail);
  if (email === currentAccountEmail) return setMessage(message, 'Enter a different email address.');

  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  const previous = submit.textContent;
  submit.textContent = 'Sending…';
  try {
    const { error } = await supabase.auth.updateUser(
      { email },
      { emailRedirectTo: authRedirectUrl('email_change') },
    );
    if (error) throw error;
    form.reset();
    setMessage(
      message,
      'Confirmation email sent. Follow the SautiLink confirmation link to finish changing your email address.',
      'success',
    );
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    submit.disabled = false;
    submit.removeAttribute('aria-busy');
    submit.textContent = previous;
  }
});

byId('send-reauth-code').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const form = byId('reauth-password-form');
  const message = byId('reauth-password-message');
  setMessage(message, '', '');
  button.disabled = true;
  const previous = button.textContent;
  button.textContent = 'Sending…';

  try {
    const { error } = await supabase.auth.reauthenticate();
    if (error) throw error;
    reauthCodeRequested = true;
    form.hidden = false;
    setMessage(message, 'A verification code was sent to your account email.', 'success');
    byId('reauth-code').focus();
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    button.disabled = false;
    button.textContent = previous;
  }
});

byId('reauth-password-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('reauth-password-message');
  const code = normalizeEmailOtp(form.code.value);
  const password = form.password.value;
  setMessage(message, '', '');

  if (!reauthCodeRequested) return setMessage(message, 'Request a fresh verification code first.');
  if (!isValidEmailOtp(code)) return setMessage(message, `Enter the ${EMAIL_OTP_LENGTH}-digit verification code from your email.`);
  const invalidPassword = passwordError(password, { email: currentAccountEmail });
  if (invalidPassword) return setMessage(message, invalidPassword);
  if (form.passwordConfirm.value !== password) return setMessage(message, 'Passwords do not match.');

  setBusy(submit, true, 'Updating password…');
  try {
    const { error } = await supabase.auth.updateUser({ password, nonce: code });
    if (error) throw error;
    reauthCodeRequested = false;
    form.reset();
    form.hidden = true;
    showAuthResult('password_changed');
    showToast('Your password has been updated securely.');
  } catch (error) {
    setMessage(message, friendlyAuthError(error));
  } finally {
    setBusy(submit, false, '');
  }
});

byId('profile-verified-badge').addEventListener('click', openVerificationInfoDialog);
byId('verification-info-close').addEventListener('click', closeVerificationInfoDialog);
byId('verification-info-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  closeVerificationInfoDialog();
});
byId('verification-info-dialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeVerificationInfoDialog();
});

byId('sauti-media-viewer-close').addEventListener('click', closeSautiMediaViewer);
byId('sauti-media-viewer').addEventListener('cancel', (event) => {
  event.preventDefault();
  closeSautiMediaViewer();
});
byId('sauti-media-viewer').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeSautiMediaViewer();
});

byId('report-dialog-close').addEventListener('click', closeReportDialog);
byId('report-cancel').addEventListener('click', closeReportDialog);
byId('report-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  closeReportDialog();
});
byId('report-details').addEventListener('input', (event) => {
  byId('report-details-count').textContent = String(event.currentTarget.value.length);
});
byId('report-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('report-message');
  const reason = form.reason.value;
  const details = form.details.value.trim();
  setMessage(message, '', '');

  if (!reportTarget) return setMessage(message, 'Choose an item to report.');
  if (!reason) return setMessage(message, 'Choose a reason for this report.');
  if (details.length > 2000) return setMessage(message, 'Report details must be 2,000 characters or fewer.');

  setBusy(submit, true, 'Submitting…');
  try {
    await safetyRequest('/api/safety/report', {
      method: 'POST',
      body: {
        target_type: reportTarget.targetType,
        target_id: reportTarget.targetId,
        reason,
        details,
      },
    });
    closeReportDialog();
    showToast('Report submitted to SautiLink.');
  } catch (error) {
    setMessage(message, error?.message || 'This report could not be submitted.');
  } finally {
    setBusy(submit, false, '');
  }
});

byId('request-account-deletion').addEventListener('click', () => {
  if (!currentMember) return;
  openSettingsDeleteDialog();
});

byId('cancel-account-deletion').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const message = byId('account-deletion-message');
  setMessage(message, '', '');
  button.disabled = true;
  const previous = button.textContent;
  button.textContent = 'Cancelling…';

  try {
    const data = await safetyRequest('/api/safety/deletion-request', { method: 'DELETE' });
    syncDeletionRequestUI(data.request || null);
    if (currentMember && data.request?.status === 'cancelled') {
      currentMember.is_discoverable = Boolean(data.request.restore_discoverable);
      if (renderedProfileOwner) renderProfile(currentMember, { owner: true });
    }
    setMessage(message, 'Deletion request cancelled.', 'success');
    showToast('Account deletion request cancelled.');
  } catch (error) {
    setMessage(message, error?.message || 'Deletion request could not be cancelled.');
    button.disabled = false;
    button.textContent = previous;
  }
});

document.querySelector('.settings-tabs').addEventListener('click', (event) => {
  const button = event.target.closest('[data-settings-section]');
  if (button) settingsPanel(button.dataset.settingsSection);
});

byId('settings-video-autoplay').checked = getVideoAutoplayPreference();
byId('settings-video-autoplay').addEventListener('change', (event) => {
  setVideoAutoplayPreference(event.currentTarget.checked);
  settingsMessage('Video Auto Play setting saved.');
});

byId('profile-settings-button').addEventListener('click', () => showMemberSurface('settings'));

for (const [id, column] of [
  ['settings-discoverable', 'is_discoverable'],
  ['settings-external-indexing', 'allow_external_indexing'],
]) {
  byId(id).addEventListener('change', async (event) => {
    const input = event.currentTarget;
    input.disabled = true;
    try {
      const profile = await saveProfileSetting(column, input.checked);
      if (column === 'is_discoverable') {
        byId('settings-external-indexing').disabled = !profile.is_discoverable;
        if (renderedProfileOwner && currentMember) renderProfile(currentMember, { owner: true });
      }
      settingsMessage('Privacy setting saved.');
    } catch {
      settingsMessage('This privacy setting could not be saved.', 'error');
      await loadSettings();
    } finally {
      if (column !== 'allow_external_indexing' || byId('settings-discoverable').checked) input.disabled = false;
    }
  });
}

byId('settings-dm-access').addEventListener('change', async (event) => {
  const select = event.currentTarget;
  select.disabled = true;
  try {
    await saveProfileSetting('dm_access', select.value);
    settingsMessage('Message privacy saved.');
  } catch {
    settingsMessage('Message privacy could not be saved.', 'error');
    await loadSettings();
  } finally {
    select.disabled = false;
  }
});

for (const [id, column] of [
  ['settings-read-receipts', 'read_receipts'],
  ['settings-activity-status', 'activity_status'],
  ['settings-notify-post', 'notify_post_activity'],
  ['settings-notify-messages', 'notify_messages'],
  ['settings-notify-followers', 'notify_followers'],
  ['settings-notify-sautify', 'notify_sautify'],
  ['settings-notify-following-posts', 'notify_following_posts'],
]) {
  byId(id).addEventListener('change', async (event) => {
    const input = event.currentTarget;
    input.disabled = true;
    try {
      await savePreferenceSetting(column, input.checked);
      if (column === 'notify_messages') {
        if (input.checked) void refreshMessageBadge();
        else syncMessageBadges(0);
      }
      if (column === 'activity_status') {
        if (input.checked) {
          void syncMemberActivityPresence();
          if (activeConversation?.id) {
            void startDmPeerActivityPresence(activeConversation.peerId);
            void startDmConversationRealtime(activeConversation.id);
          }
        } else {
          await Promise.all([
            stopMemberActivityPresence({ clearRecent: true }),
            stopDmPeerActivityPresence(),
            stopDmConversationRealtime(),
          ]);
        }
      }
      if (column !== 'notify_messages') void refreshNotificationBadge();
      settingsMessage('Preference saved.');
    } catch {
      settingsMessage('This preference could not be saved.', 'error');
      await loadSettings();
    } finally {
      input.disabled = false;
    }
  });
}

byId('settings-email-digest').addEventListener('change', async (event) => {
  const select = event.currentTarget;
  select.disabled = true;
  try {
    await savePreferenceSetting('email_digest', select.value);
    settingsMessage('Email summary preference saved.');
  } catch {
    settingsMessage('Email summary preference could not be saved.', 'error');
    await loadSettings();
  } finally {
    select.disabled = false;
  }
});

byId('settings-password-reset').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  if (!currentAccountEmail) return settingsMessage('Your account email is unavailable.', 'error');
  button.disabled = true;
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(currentAccountEmail, {
      redirectTo: authRedirectUrl('recovery'),
    });
    if (error) throw error;
    settingsMessage('Password-change email sent. Open the secure link to continue.');
  } catch {
    settingsMessage('Password-change email could not be sent.', 'error');
  } finally {
    button.disabled = false;
  }
});

byId('settings-signout-others').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    if (error) throw error;
    settingsMessage('Other sessions signed out. This session stays active.');
  } catch {
    settingsMessage('Other sessions could not be signed out.', 'error');
  } finally {
    button.disabled = false;
  }
});

byId('settings-verification-request').addEventListener('click', openVerificationRequestDialog);
byId('settings-verification-remove').addEventListener('click', removeOwnVerification);
byId('settings-blocked-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-settings-safety-action="unblock"]');
  if (button) void removeSettingsSafetyTarget('unblock', button.dataset.targetId, button);
});

byId('settings-muted-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-settings-safety-action="unmute"]');
  if (button) void removeSettingsSafetyTarget('unmute', button.dataset.targetId, button);
});

byId('settings-export-request').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const data = await settingsApiRequest('/api/account/export', {
      method: 'POST',
      body: { request_id: crypto.randomUUID() },
    });
    renderSettingsExport(data.request || null);
    settingsMessage(data.idempotent ? 'Your existing export request is still active.' : 'Data export requested.');
  } catch (error) {
    settingsMessage(error?.message || 'Data export could not be requested.', 'error');
  } finally {
    button.disabled = false;
  }
});

byId('settings-export-download')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const request = currentExportRequest;
  const owner = currentMemberId;
  const current=()=>privacyDownloadEnabled&&currentMemberId===owner&&currentExportRequest?.request_id===request?.request_id&&currentExportRequest?.status==='ready'&&Date.parse(request.expires_at)>Date.now();
  if (!owner || !current()) return;
  button.disabled = true;
  let fileHandle, writable, reader, response;
  try {
    // Preserve browser user activation. Supported browsers stream directly to disk.
    if(typeof window.showSaveFilePicker==='function'){
      fileHandle=await window.showSaveFilePicker({suggestedName:'SautiLink-data-export.zip',types:[{description:'ZIP archive',accept:{'application/zip':['.zip']}}]});
    }
    const headers = await currentAuthorizationHeader();
    if (!headers.Authorization || !current()) throw new Error('Sign in again to download your private data.');
    response = await fetch('/api/account/export/download?request_id=' + encodeURIComponent(request.request_id), { headers, cache: 'no-store', redirect: 'error' });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error?.message || 'Your private download is unavailable.');
    }
    const expected=Number(response.headers.get('content-length'));
    if(response.headers.get('content-type')?.split(';')[0]!=='application/zip'||!Number.isSafeInteger(expected)||expected<22||expected>536870912||!response.body)throw new Error('The export file could not be verified.');
    if(!fileHandle&&expected>33554432)throw new Error('This large export requires a browser that supports saving files directly, such as desktop Chrome or Edge.');
    if(!current())throw new Error('Your export request is no longer active.');
    if(fileHandle)writable=await fileHandle.createWritable();
    reader=response.body.getReader();
    let received=0;
    const chunks=[];
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      if(!current()||!(value instanceof Uint8Array)||received+value.byteLength>expected)throw new Error('The export download was interrupted.');
      received+=value.byteLength;
      if(writable)await writable.write(value);
      else chunks.push(value);
    }
    if(received!==expected||!current())throw new Error('The export download was interrupted.');
    if(writable){await writable.close();writable=null;settingsMessage('Your private export has been saved.');}
    else{
      const url=URL.createObjectURL(new Blob(chunks,{type:'application/zip'}));
      const link=document.createElement('a');
      link.href=url;link.download='SautiLink-data-export.zip';
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      settingsMessage('Your private export download has started.');
    }
  } catch (error) {
    if(writable)await writable.abort().catch(()=>{});
    if(error?.name!=='AbortError'&&currentMemberId===owner)settingsMessage(error?.message||'Download failed.','error');
  } finally {
    if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}
    else if(response?.body)await response.body.cancel().catch(()=>{});
    button.disabled=false;
  }
});

byId('settings-export-cancel').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const data = await settingsApiRequest('/api/account/export', { method: 'DELETE' });
    renderSettingsExport(data.request || null);
    settingsMessage('Data export request cancelled.');
  } catch (error) {
    settingsMessage(error?.message || 'Data export request could not be cancelled.', 'error');
  } finally {
    button.disabled = false;
  }
});

byId('settings-deletion-start').addEventListener('click', openSettingsDeleteDialog);
byId('settings-delete-close').addEventListener('click', closeSettingsDeleteDialog);
byId('settings-delete-cancel-dialog').addEventListener('click', closeSettingsDeleteDialog);
byId('settings-delete-confirmation').addEventListener('input', (event) => {
  byId('settings-delete-confirm').disabled = event.currentTarget.value.trim().toUpperCase() !== 'DELETE';
});

byId('settings-delete-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = byId('settings-delete-confirm');
  const message = byId('settings-delete-message');
  const confirmation = byId('settings-delete-confirmation').value.trim().toUpperCase();
  if (confirmation !== 'DELETE') return setMessage(message, 'Type DELETE to continue.');

  submit.disabled = true;
  setMessage(message, '', '');
  try {
    const data = await settingsApiRequest('/api/safety/deletion-request', {
      method: 'POST',
      body: { confirmation },
    });
    syncDeletionRequestUI(data.request || null);
    renderSettingsDeletion(data.request || null);
    if (currentMember && data.request?.status === 'pending') {
      currentMember.is_discoverable = false;
      byId('settings-discoverable').checked = false;
      byId('settings-external-indexing').disabled = true;
      if (renderedProfileOwner) renderProfile(currentMember, { owner: true });
    }
    closeSettingsDeleteDialog();
    settingsMessage('Deletion requested. Your 14-day recovery window is active.');
    showToast('Account deletion requested.');
  } catch (error) {
    const copy = error?.code === 'RECENT_AUTH_REQUIRED'
      ? 'For security, sign out and sign in again before requesting deletion.'
      : error?.message || 'Account deletion could not be requested.';
    setMessage(message, copy);
    submit.disabled = false;
  }
});

byId('settings-deletion-cancel').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const data = await settingsApiRequest('/api/safety/deletion-request', { method: 'DELETE' });
    syncDeletionRequestUI(data.request || null);
    renderSettingsDeletion(data.request || null);
    if (currentMember && data.request?.status === 'cancelled') {
      currentMember.is_discoverable = Boolean(data.request.restore_discoverable);
      byId('settings-discoverable').checked = currentMember.is_discoverable;
      byId('settings-external-indexing').disabled = !currentMember.is_discoverable;
      if (renderedProfileOwner) renderProfile(currentMember, { owner: true });
    }
    settingsMessage('Deletion request cancelled.');
    showToast('Account deletion request cancelled.');
  } catch (error) {
    settingsMessage(error?.message || 'Deletion request could not be cancelled.', 'error');
  } finally {
    button.disabled = false;
  }
});

byId('profile-edit-button').addEventListener('click', openProfileEditor);
byId('profile-edit-cancel').addEventListener('click', () => closeProfileEditor({ restoreFocus: true }));
byId('profile-cancel-button').addEventListener('click', () => closeProfileEditor({ restoreFocus: true }));
byId('profile-editor').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeProfileEditor({ restoreFocus: true });
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !byId('profile-editor').hidden) {
    event.preventDefault();
    closeProfileEditor({ restoreFocus: true });
  }
});
byId('profile-bio-input').addEventListener('input', (event) => {
  byId('profile-bio-count').textContent = String(event.currentTarget.value.length);
});

byId('sauti-body').addEventListener('input', () => updateComposerState());
byId('sauti-media-add').addEventListener('click', () => {
  if (composerMedia.length < 4) byId('sauti-media-file').click();
});
byId('sauti-media-file').addEventListener('change', (event) => {
  addComposerFiles(event.currentTarget.files);
  event.currentTarget.value = '';
});
byId('sauti-camera-add').addEventListener('click', () => {
  if (composerMedia.length < 4) byId('sauti-camera-file').click();
});
byId('sauti-camera-file').addEventListener('change', (event) => {
  addComposerFiles(event.currentTarget.files);
  event.currentTarget.value = '';
});
byId('sauti-media-list').addEventListener('input', (event) => {
  const input = event.target.closest('[data-media-alt]');
  if (!input) return;
  const item = composerMedia.find((entry) => entry.localId === input.dataset.mediaAlt);
  if (!item) return;
  item.altText = input.value.slice(0, 1000);
  persistComposerCurrent();
});
byId('sauti-media-list').addEventListener('click', (event) => {
  const retry = event.target.closest('[data-media-retry]');
  if (retry) {
    void uploadComposerMedia(retry.dataset.mediaRetry);
    return;
  }
  const remove = event.target.closest('[data-media-remove]');
  if (remove) void removeComposerMedia(remove.dataset.mediaRemove);
});
byId('sauti-audience').addEventListener('change', () => updateComposerState());
byId('sauti-reply-access').addEventListener('change', () => updateComposerState());
byId('sauti-save-draft').addEventListener('click', () => {
  if (saveComposerDraft()) setMessage(byId('sauti-message'), 'Draft saved on this device.', 'success');
});
byId('sauti-drafts-toggle').addEventListener('click', () => {
  const panel = byId('composer-drafts');
  panel.hidden = !panel.hidden;
  byId('sauti-drafts-toggle').setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden) renderComposerDrafts();
});
byId('sauti-drafts-close').addEventListener('click', () => {
  byId('composer-drafts').hidden = true;
  byId('sauti-drafts-toggle').setAttribute('aria-expanded', 'false');
});
byId('sauti-drafts-list').addEventListener('click', (event) => {
  const restore = event.target.closest('[data-restore-draft]');
  if (restore) {
    restoreComposerDraft(restore.dataset.restoreDraft);
    return;
  }
  const remove = event.target.closest('[data-delete-draft]');
  if (remove) deleteComposerDraft(remove.dataset.deleteDraft);
});
byId('sauti-composer').addEventListener('submit', async (event) => {
  event.preventDefault();
  await shareSauti();
});
document.querySelectorAll('[data-open-sauti-composer]').forEach((button) => {
  button.addEventListener('click', () => {
    if (streamSurface.hidden || !/^\/(?:home|app)\/?$/.test(window.location.pathname)) {
      showMemberSurface('stream');
    }
    openSautiComposer();
  });
});
byId('sauti-composer-close').addEventListener('click', () => closeSautiComposer());
byId('sauti-composer-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  closeSautiComposer();
});
byId('sauti-composer-dialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeSautiComposer();
});
byId('sauti-composer-dialog').addEventListener('close', () => {
  document.body.classList.remove('composer-open');
});
document.addEventListener('play', (event) => {
  const media = event.target;
  if (document.body.classList.contains('composer-open') && media instanceof HTMLMediaElement
    && !media.closest('#sauti-composer-dialog, #sauti-video-trimmer')) media.pause();
}, true);
window.addEventListener('online', () => {
  syncComposerOnlineState();
  resumeWaitingComposerMedia();
  updateCircleComposerState();
  updateConversationReplyState();
});
window.addEventListener('offline', () => {
  syncComposerOnlineState();
  updateCircleComposerState();
  updateConversationReplyState();
});
byId('stream-retry').addEventListener('click', () => {
  const sharedSauti = readSharedSautiTarget();
  if (sharedSauti) void loadSharedSautiTarget(sharedSauti);
  else void loadStream({ reset: true });
});
byId('stream-load-more').addEventListener('click', () => loadStream());
byId('home-feed-tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('[data-home-feed-tab]');
  if (tab) void selectHomeFeed(tab.dataset.homeFeedTab);
});
byId('home-feed-tabs').addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = [...event.currentTarget.querySelectorAll('[data-home-feed-tab]')].filter(tab => !tab.hidden);
  const current = Math.max(0, tabs.indexOf(event.target.closest('[data-home-feed-tab]')));
  const next = event.key === 'Home'
    ? 0
    : event.key === 'End'
      ? tabs.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  event.preventDefault();
  void selectHomeFeed(tabs[next].dataset.homeFeedTab, { focus: true });
});
document.addEventListener('sautilink:short-videos-closing', (event) => {
  const requestedMode = String(event.detail?.returnHomeFeed || 'for-you');
  activeHomeFeed = HOME_FEED_COPY[requestedMode] && requestedMode !== 'short-videos'
    ? requestedMode
    : 'for-you';
  if (!/^\/(?:home|app)\/?$/.test(window.location.pathname)) return;
  byId('sauti-composer').hidden = false;
  syncHomeFeedModeUi();
  if (!byId('stream-feed').childElementCount) void loadStream({ reset: true });
});
memberCommentSheet = createMemberCommentSheet({
  load: (postId) => { void loadConversation(postId); },
  onClose: () => {
    if (!byId('conversation-reply-compose').hidden) persistThreadReplyDraft();
    sautiConversationRequest += 1;
  },
});
document.addEventListener('sautilink:open-comments', (event) => {
  if (!currentMember || !event.detail?.postId) return;
  if (memberCommentSheet?.open(event.detail.postId, event.detail.trigger)) event.preventDefault();
});
byId('conversation-back').addEventListener('click', () => {
  if (memberCommentSheet?.close()) return;
  if (window.history.length > 1) window.history.back();
  else showMemberSurface('stream');
});
byId('conversation-retry').addEventListener('click', () => {
  const route = readConversationRoute();
  const postId = memberCommentSheet?.postId || route?.postId;
  if (postId) void loadConversation(postId);
});
byId('conversation-reply-body').addEventListener('input', () => {
  ensureThreadReplyRequestId();
  updateConversationReplyState();
  persistThreadReplyDraft();
});
byId('conversation-reply-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void submitThreadReply();
});
function showDoubleTapLikeFeedback(card, target) {
  showLikeFeedback(target?.closest?.('.sauti-media-tile') || card);
}

function likeSautiFromDoubleTap(card, target) {
  const likeButton = card.querySelector('[data-sauti-action="like"]');
  if (!currentMember || !likeButton || likeButton.disabled) return;
  showDoubleTapLikeFeedback(card, target);
  if (likeButton.dataset.active !== 'true') void toggleLike(card, likeButton);
}

function handleHomeFeedPointerUp(event) {
  if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const card = event.target.closest?.('.sauti-card');
  if (!card || !card.closest('#stream-feed')) return;

  const media = event.target.closest?.('[data-open-media-id]');
  const interactive = event.target.closest?.('a, button, input, textarea, select, label, [role="button"]');
  if (interactive && interactive !== media) {
    homeDoubleTapState = { card: null, target: null, time: 0 };
    return;
  }

  const now = Date.now();
  const target = media || card;
  const isDoubleTap = homeDoubleTapState.card === card
    && homeDoubleTapState.target === target
    && now - homeDoubleTapState.time <= HOME_DOUBLE_TAP_WINDOW;

  if (!isDoubleTap) {
    homeDoubleTapState = { card, target, time: now };
    return;
  }

  const pendingOpen = media ? homeMediaOpenTimers.get(media) : null;
  if (pendingOpen) window.clearTimeout(pendingOpen);
  if (media) {
    homeMediaOpenTimers.delete(media);
    homeMediaClickSuppression.set(media, now + HOME_DOUBLE_TAP_WINDOW);
  }
  homeDoubleTapState = { card: null, target: null, time: 0 };
  likeSautiFromDoubleTap(card, event.target);
}

function openHomeMediaAfterTap(event, media) {
  if (!media.closest('#stream-feed') || event.detail === 0) {
    openSautiMediaViewer(media);
    return;
  }

  const now = Date.now();
  if ((homeMediaClickSuppression.get(media) || 0) >= now) {
    homeMediaClickSuppression.delete(media);
    return;
  }

  const previousTimer = homeMediaOpenTimers.get(media);
  if (previousTimer) window.clearTimeout(previousTimer);
  const timer = window.setTimeout(() => {
    homeMediaOpenTimers.delete(media);
    if (media.isConnected) openSautiMediaViewer(media);
  }, HOME_DOUBLE_TAP_WINDOW);
  homeMediaOpenTimers.set(media, timer);
}

function handleSautiFeedClick(event) {
  const roomReply = event.target.closest('[data-room-reply]');
  if (roomReply) {
    const field = byId('circle-sauti-body');
    if (!field.disabled && !byId('circle-sauti-composer').hidden) setRoomReplyTarget(roomReply.closest('.sauti-card'));
    return;
  }
  const roomQuote = event.target.closest('[data-room-quote]');
  if (roomQuote) {
    const card = byId('circle-stream-feed').querySelector(`[data-post-id="${CSS.escape(roomQuote.dataset.roomQuote)}"]`);
    card?.scrollIntoView({ block: 'center', behavior: motionBehavior() });
    return;
  }
  const repliesToggle = event.target.closest('[data-toggle-comment-replies]');
  if (repliesToggle) {
    toggleCommentReplies(repliesToggle);
    return;
  }
  const commentMenuToggle = event.target.closest('[data-comment-menu-toggle]');
  if (commentMenuToggle) {
    toggleCommentMenu(commentMenuToggle.closest('.comment-card'));
    return;
  }

  const commentReaction = event.target.closest('[data-comment-reaction]');
  if (commentReaction) {
    void toggleCommentReaction(commentReaction.closest('.comment-card'), commentReaction);
    return;
  }

  const commentReply = event.target.closest('[data-comment-reply]');
  if (commentReply) {
    const post = conversationPostById(commentReply.dataset.commentReply);
    if (post && setConversationReplyTarget(post)) {
      const field = byId('conversation-reply-body');
      const username = authorFromPost(post)?.username;
      const oldPrefix = field.dataset.replyMention;
      if (username && /^[a-z0-9][a-z0-9._]{2,29}$/i.test(username)) {
        const prefix = `@${username} `;
        const draft = oldPrefix && field.value.startsWith(oldPrefix) ? field.value.slice(oldPrefix.length) : field.value;
        if (!draft.startsWith(prefix) && draft.length + prefix.length <= field.maxLength) {
          field.value = prefix + draft;
          field.dataset.replyMention = prefix;
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      byId('conversation-reply-form').scrollIntoView({ behavior: motionBehavior(), block: 'center' });
    }
    return;
  }

  const homeFollow = event.target.closest('[data-home-follow]');
  if (homeFollow) {
    void toggleHomeAuthorFollow(homeFollow.closest('.sauti-card'));
    return;
  }

  const homeMenuToggle = event.target.closest('[data-home-post-menu-toggle]');
  if (homeMenuToggle) {
    toggleHomePostMenu(homeMenuToggle.closest('.sauti-card'));
    return;
  }

  const homeMenuAction = event.target.closest('[data-home-post-action]');
  if (homeMenuAction) {
    void handleHomePostMenuAction(homeMenuAction.closest('.sauti-card'), homeMenuAction);
    return;
  }

  const captionToggle = event.target.closest('[data-caption-toggle]');
  if (captionToggle) {
    toggleSautiCaption(captionToggle);
    return;
  }

  const media = event.target.closest('[data-open-media-id]');
  if (media) {
    if (media.dataset.mediaKind !== 'video') return;
    openHomeMediaAfterTap(event, media);
    return;
  }

  const branch = event.target.closest('[data-open-thread-branch]');
  if (branch) {
    openSautiTarget(branch.dataset.openThreadBranch);
    return;
  }

  const openQuoted = event.target.closest('[data-open-sauti]');
  if (openQuoted) {
    openSautiTarget(openQuoted.dataset.openSauti);
    return;
  }

  const reportPostButton = event.target.closest('[data-report-post]');
  if (reportPostButton) {
    openReportDialog('post', reportPostButton.dataset.reportPost, reportPostButton.dataset.reportLabel);
    return;
  }

  const reportCommentButton = event.target.closest('[data-report-comment]');
  if (reportCommentButton) {
    closeCommentMenus();
    openReportDialog('comment', reportCommentButton.dataset.reportComment, reportCommentButton.dataset.reportLabel);
    return;
  }

  const deleteSautiButton = event.target.closest('[data-delete-sauti]');
  if (deleteSautiButton) {
    if (deleteSautiButton.closest('.comment-card')) {
      closeCommentMenus();
      void deleteThreadComment(deleteSautiButton.dataset.deleteSauti, deleteSautiButton);
    } else {
      void deleteSauti(deleteSautiButton.dataset.deleteSauti, deleteSautiButton);
    }
    return;
  }

  const deleteCommentButton = event.target.closest('[data-delete-comment]');
  if (deleteCommentButton) {
    void deleteComment(
      deleteCommentButton.dataset.deleteComment,
      deleteCommentButton.dataset.postId,
      deleteCommentButton,
    );
    return;
  }

  const action = event.target.closest('[data-sauti-action]');
  if (!action) return;
  const card = action.closest('.sauti-card');
  if (!card) return;

  if (action.dataset.sautiAction === 'like') void toggleLike(card, action);
  if (action.dataset.sautiAction === 'comments') {
    const post = conversationPostById(card.dataset.postId);
    if (!conversationSurface.hidden && activeSautiConversation && post) {
      if (setConversationReplyTarget(post)) byId('conversation-reply-body').focus();
      byId('conversation-reply-form').scrollIntoView({ behavior: motionBehavior(), block: 'center' });
    } else {
      if (!memberCommentSheet?.open(card.dataset.postId, action)) openSautiTarget(card.dataset.postId);
    }
  }
  if (action.dataset.sautiAction === 'repost') void toggleRepost(card, action);
  if (action.dataset.sautiAction === 'save') {
    closeCommentMenus();
    void toggleSave(card, action);
  }
  if (action.dataset.sautiAction === 'share') void shareSautiLink(card, action);
}

function handleSautiFeedSubmit(event) {
  const form = event.target.closest('[data-comment-form]');
  if (!form) return;
  event.preventDefault();
  void submitComment(form);
}

for (const feedId of ['stream-feed', 'shared-post-feed', 'circle-stream-feed', 'discover-sauti-feed', 'saved-sauti-feed', 'conversation-thread']) {
  byId(feedId).addEventListener('click', handleSautiFeedClick);
  byId(feedId).addEventListener('submit', handleSautiFeedSubmit);
}
byId('stream-feed').addEventListener('pointerup', handleHomeFeedPointerUp);
document.addEventListener('click', (event) => {
  if (!event.target.closest('[data-home-post-menu]')) closeHomePostMenus();
  if (!event.target.closest('[data-comment-menu]')) closeCommentMenus();
});
document.addEventListener('scroll', dismissTransientMenusOnScroll, { capture: true, passive: true });
window.addEventListener('scroll', dismissTransientMenusOnScroll, { passive: true });
document.addEventListener('touchmove', dismissTransientMenusOnScroll, { capture: true, passive: true });
document.addEventListener('wheel', dismissTransientMenusOnScroll, { capture: true, passive: true });
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const openToggle = document.querySelector(
    '[data-home-post-menu-toggle][aria-expanded="true"], [data-comment-menu-toggle][aria-expanded="true"]',
  );
  closeHomePostMenus();
  closeCommentMenus();
  openToggle?.focus();
});

byId('profile-follow-button').addEventListener('click', () => {
  void toggleProfileFollow();
});
byId('profile-message-button').addEventListener('click', () => {
  const button = byId('profile-message-button');
  if (!button.hidden && button.dataset.peerId) {
    void openDirectConversation(button.dataset.peerId, button.dataset.username);
  }
});
byId('profile-mute-button').addEventListener('click', () => {
  void toggleProfileMute();
});
byId('profile-block-button').addEventListener('click', () => {
  void toggleProfileBlock();
});
byId('profile-report-button').addEventListener('click', () => {
  const button = byId('profile-report-button');
  openReportDialog(
    'profile',
    button.dataset.targetId,
    `Report @${button.dataset.username || renderedProfileUsername} to SautiLink.`,
  );
});

for (const slot of ['avatar', 'header']) {
  const uploadButton = byId(`profile-${slot}-upload-button`);
  const removeButton = byId(`profile-${slot}-remove-button`);
  const fileInput = byId(`profile-${slot}-file`);

  uploadButton.addEventListener('click', () => {
    if (!uploadButton.disabled) fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) await uploadProfileMedia(slot, file);
  });

  removeButton.addEventListener('click', () => removeProfileMedia(slot));
}


byId('profile-name-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentMember) return;
  const value = String(byId('profile-name-input').value || '').trim();
  const invalid = displayNameError(value);
  if (invalid) return setMessage(byId('profile-name-message'), invalid);
  await submitIdentityChange('display_name', value, byId('profile-name-message'), byId('profile-name-submit'));
});

byId('profile-username-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentMember) return;
  const value = normalizeUsername(byId('profile-username-input').value);
  const invalid = usernameError(value);
  if (invalid) return setMessage(byId('profile-username-message'), invalid);
  await submitIdentityChange('username', value, byId('profile-username-message'), byId('profile-username-submit'));
});

byId('profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  const message = byId('profile-form-message');
  setMessage(message, '', '');

  let updates;
  try {
    updates = profileValues(form);
  } catch (error) {
    return setMessage(message, error.message);
  }

  setBusy(submit, true, 'Saving profile…');
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user || user.id !== currentMemberId) throw new Error('Your session needs to be refreshed before editing this profile.');

    const { data, error } = await supabase
      .from('social_profiles')
      .update(updates)
      .eq('id', user.id)
      .select('id, username, display_name, bio, avatar_key, updated_at, location, website_url, is_discoverable, is_verified, verification_badge_type, followers_count, following_count')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('The profile was not updated. Refresh the page and try again.');

    currentMember = { ...currentMember, ...data };
    renderProfile(currentMember);
    closeProfileEditor({ restoreFocus: true });
    showToast('Profile basics saved.');
  } catch (error) {
    const safeMessage = error?.message?.startsWith('Your session') || error?.message?.startsWith('The profile')
      ? error.message
      : 'We could not save your profile. Check the fields and try again.';
    setMessage(message, safeMessage);
  } finally {
    setBusy(submit, false, '');
  }
});

async function signOut() {
  resetHomeVideoAudio();
  streamRequest += 1;
  discoverRequest += 1;
  savedRequest += 1;
  circlesRequest += 1;
  activeCircle = null;
  resetCircleStreamView({ hide: true });
  resetStreamState();
  profileMediaRenderRequest += 1;
  clearProfileMediaUrl('avatar');
  clearProfileMediaUrl('header');
  const { error } = await supabase.auth.signOut();
  if (error) return showToast('Sign out failed. Please try again.', 'error');
  currentMember = null;
  currentMemberId = '';
  if(typeof CustomEvent==='function')window.dispatchEvent?.(new CustomEvent('sautilink:member-account',{detail:{id:''}}));
  resetVerificationRemovalControl();
  currentAccountEmail = '';
  currentDeletionRequest = null;
  syncDeletionRequestUI(null);
  syncAccountSecurityEmail();
  await applyLocationRoute();
  const feedback = byId('auth-signout-status');
  feedback.textContent = 'You’re signed out.';
  feedback.hidden = false;
  window.clearTimeout(signedOutStatusTimer);
  signedOutStatusTimer = window.setTimeout(() => { feedback.hidden = true; }, 5000);
}

byId('signout-button').addEventListener('click', signOut);
mobileSignoutButton.addEventListener('click', signOut);

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') {
    recoverySession = true;
    if (!resolvingAuthTokenHash) {
      showAuthResult('recovery');
      cleanAuthReturnLocation();
      window.setTimeout(() => showAuthPanel('password'), 0);
    }
    return;
  }
  if (event === 'SIGNED_OUT') {
    resetHomeVideoAudio();
    if (pendingSignup) {
      window.setTimeout(() => {
        byId('verify-email').textContent = pendingSignup.email;
        showAuthPanel('verify');
      }, 0);
      return;
    }
    if (pendingPasswordlessEmail && !byId('passwordless-verify-form').hidden) {
      window.setTimeout(() => showAuthPanel('passwordless'), 0);
      return;
    }
    void stopDmRealtime();
    currentMember = null;
    currentMemberId = '';
    resetVerificationRemovalControl();
    currentAccountEmail = '';
    syncAccountSecurityEmail();
    window.setTimeout(() => applyLocationRoute(), 0);
    return;
  }
  if (event === 'SIGNED_IN' && session?.user && !pendingSignup && !recoverySession && !resolvingAuthTokenHash) {
    if (INITIAL_AUTH_RETURN.action) {
      if (INITIAL_AUTH_RETURN.action === 'email_change') showEmailChangeResult(session.user);
      else showAuthResult(INITIAL_AUTH_RETURN.action);
      cleanAuthReturnLocation();
    }
    window.setTimeout(() => loadMember(session.user), 0);
  }
});

window.addEventListener('popstate', () => {
  applyLocationRoute();
});

async function bootstrap() {
  configureEmailOtpInputs();
  await refreshProfileMediaCapability();
  try {
    if (INITIAL_AUTH_RETURN.error) {
      showAuthResult('', { error: INITIAL_AUTH_RETURN.error });
    }

    if (await resolveTokenHashReturn()) return;

    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session) {
      currentMember = null;
      currentMemberId = '';
      currentAccountEmail = '';
      syncAccountSecurityEmail();
      if (INITIAL_AUTH_RETURN.error) cleanAuthReturnLocation();
      if (pendingSignup) {
        byId('verify-email').textContent = pendingSignup.email;
        showAuthPanel('verify');
        byId('signup-verify-code').focus();
        return;
      }
      if (pendingPasswordlessEmail) {
        showAuthPanel('passwordless');
        byId('passwordless-verify-form').hidden = false;
        byId('passwordless-code').focus();
        return;
      }
      return applyLocationRoute();
    }

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      currentMember = null;
      currentMemberId = '';
      currentAccountEmail = '';
      syncAccountSecurityEmail();
      return applyLocationRoute();
    }

    if (INITIAL_AUTH_RETURN.action === 'recovery') {
      recoverySession = true;
      showAuthResult('recovery');
      cleanAuthReturnLocation();
      showAuthPanel('password');
      return;
    }

    if (INITIAL_AUTH_RETURN.action && !authResultKey) {
      if (INITIAL_AUTH_RETURN.action === 'email_change') showEmailChangeResult(user);
      else showAuthResult(INITIAL_AUTH_RETURN.action);
      cleanAuthReturnLocation();
    }

    if (pendingPasswordlessEmail) byId('passwordless-verify-form').hidden = false;
    if (!recoverySession) await loadMember(user);
  } catch {
    currentMember = null;
    currentMemberId = '';
    currentAccountEmail = '';
    syncAccountSecurityEmail();
    await applyLocationRoute();
  }
}

function homeFeedPaginationAuthorized() {
  return Boolean(currentMember && currentMemberId && !recoverySession);
}

installHomeFeedPagination({
  feed: byId('stream-feed'), more: byId('stream-more'), button: byId('stream-load-more'),
  state: () => ({ ownerId: currentMemberId, mode: activeHomeFeed, epoch: streamRequest,
    offset: streamOffset, busy: streamLoading, hasMore: streamHasMore,
    authorized: homeFeedPaginationAuthorized(),
    active: !memberView.hidden && !streamSurface.hidden && !document.hidden
      && /^\/(?:home|app)\/?$/.test(window.location.pathname)
      && !document.documentElement.classList.contains('sauti-short-videos-open')
      && !document.querySelector('dialog[open]') }),
  loadMore: () => loadStream(),
});

musicComposer = createMusicComposer({ supabase, getMemberId: () => currentMemberId,
  onChange: () => updateComposerState(), onCreate: () => openSautiComposer() });
configurePostMusic({ details: selection => musicComposer.details(selection) });
document.addEventListener('sautilink:announcements-updated',()=>syncNotificationBadges(notificationSocialUnreadCount));
window.__sautilinkEditComment=createCommentEditor({client:supabase,owner:()=>currentMemberId});
window.__sautilinkDownloadShort=createShortVideoDownloader({client:supabase,owner:()=>currentMemberId});
window.__sautilinkForwardDirectMessage=createDmForwarder({client:supabase,owner:()=>currentMemberId,conversation:()=>activeConversation?.id,avatar:renderProfileAvatar,onSent:()=>showToast('Message forwarded.')});
const postMediaMetadata=createPostMediaMetadataCache({owner:()=>currentMemberId,read:async ids=>{
 const {data,error}=await supabase.from('social_post_media').select('post_id,id,media_kind,content_type,width,height,duration_ms,alt_text,position').in('post_id',ids).eq('upload_status','attached').order('position',{ascending:true});
 if(error)throw error;return data||[];
}});
window.addEventListener('sautilink:member-account',()=>postMediaMetadata.account());
window.SautiLinkPostMedia={profile:()=>visibleProfileSummary,navigate:path=>{const feature=appOnlyFeatureForPath(path);if(feature){openAppOnlyFeature(feature);return;}history.pushState({},'',path);void applyLocationRoute();},owner:()=>currentMemberId,metadata:ids=>postMediaMetadata.get(ids),ahead:async postId=>{
 const order=rankedFeed.order(HOME_FEED_COPY[activeHomeFeed]?.rpcMode,currentMemberId);
 if(!order)return [];const index=order.indexOf(postId);if(index<0)return [];
 const next=order.slice(index+1,index+51),map=await postMediaMetadata.get(next,{background:true});
 return next.flatMap(id=>map.get(id)||[]);
},avatar:renderProfileAvatar,hydrate:(postId,gallery,rows)=>{
 if(!currentMemberId||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId)||!gallery?.matches('.sauti-media-gallery'))return;
 return hydrateSautiMediaGallery(postId,gallery,rows);
}};
installContentLimits();
installHomeChrome();
installNewPosts({client:supabase,owner:()=>currentMemberId,mode:()=>HOME_FEED_COPY[activeHomeFeed]?.rpcMode,
 loaded:()=>[...byId('stream-feed').querySelectorAll('.sauti-card')].map(n=>n.dataset.postId),
 hydrate:hydrateStreamEvents,authorized:()=>!memberView.hidden&&!streamSurface.hidden,
 root:byId('stream-surface'),prepend:async rows=>{const existing=new Set([...byId('stream-feed').children].map(n=>n.dataset.postId));const fragment=document.createDocumentFragment();for(const item of rows){if(existing.has(item.post.id))continue;const card=createSautiCard(item,{home:true});if(card){card.dataset.newPost='true';fragment.append(card);}}byId('stream-feed').prepend(fragment);}});
window.addEventListener('sautilink:refresh-home',()=>{if(currentMemberId&&!streamLoading){rankedFeed.reset(HOME_FEED_COPY[activeHomeFeed].rpcMode);void loadStream({reset:true});}});
installMemberUi({navigate: path => { const feature=appOnlyFeatureForPath(path);if(feature){openAppOnlyFeature(feature);return;}history.pushState({},'',path); return applyLocationRoute(); },openComposer:()=>openSautiComposer(),refreshSettings:()=>void loadSettings()});
memberStories=installMemberStories({client:supabase,owner:()=>currentMemberId,profile:()=>currentMember,avatar:renderProfileAvatar,
 badge:p=>createVerificationBadge(verificationBadgeLabel(p.verification_badge_type),p.verification_badge_type),
 navigate:path=>{const feature=appOnlyFeatureForPath(path);if(feature){openAppOnlyFeature(feature);return;}history.pushState({},'',path);void applyLocationRoute();},
 follow:username=>socialMutation('/api/social/follow/'+encodeURIComponent(username),{method:'POST'}),
 isFollowing:async id=>{const result=await supabase.from('social_follows').select('followed_id').eq('follower_id',currentMemberId).eq('followed_id',id).maybeSingle();if(result.error)throw result.error;return !!result.data;},
 reply:async (peerId,body)=>{const memberId=currentMemberId;const opened=await supabase.rpc('open_dm_conversation_phase23',{p_peer_id:peerId});if(opened.error||!opened.data||memberId!==currentMemberId)throw Error('This conversation is unavailable.');const result=await supabase.from('dm_messages').insert({conversation_id:opened.data,sender_id:memberId,body});if(result.error)throw Error('Your reply could not be sent. Please try again.');}});

collaborationComposer=createCollaborationComposer({client:supabase,owner:()=>currentMemberId,avatar:renderProfileAvatar,
 badge:p=>createVerificationBadge(verificationBadgeLabel(p.verification_badge_type),p.verification_badge_type)});
document.addEventListener('sautilink:profile-save', event => {
  const { card, button } = event.detail || {};
  if (currentMember && card?.matches('.profile-activity-card') && card.contains(button)) void toggleSave(card, button);
});
installSocialIcons();
installCommentEmojis();
installForegroundTones(() => currentMemberId);
document.addEventListener('sautilink:music-dialog-toggle', syncHomeFeedVideoPlayback);
bootstrap();

window.addEventListener('sautilink:refresh-rooms',()=>{if(!circlesSurface.hidden)void loadCircles();});
