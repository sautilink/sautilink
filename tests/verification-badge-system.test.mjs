import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [
  html,
  css,
  app,
  vectorSource,
  migration,
  hardening,
  badgeTypes,
] = await Promise.all([
  readFile(new URL('../app/index.html', import.meta.url), 'utf8'),
  Promise.all(['app.css','member-ui.css'].map(name=>readFile(new URL(`../app/assets/${name}`, import.meta.url),'utf8'))).then(parts=>parts.join('\n')),
  readFile(new URL('../src/app.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/verification-inline-svg.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20260903044000_enable_verification_management.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20260903044500_harden_verification_management.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20260903104500_enable_verification_badge_types.sql', import.meta.url), 'utf8'),
]);

test('original SautiLink badge vector is generated inline without image URLs', () => {
  assert.match(vectorSource, /const BADGE_PATH =/);
  assert.match(vectorSource, /M988 426 L963 433/);
  assert.match(vectorSource, /createElementNS\(SVG_NS, name\)/);
  assert.match(vectorSource, /replaceChildren\(createInlineVerificationSvg\(badgeType\)\)/);
  assert.match(vectorSource, /#28a9e3/);
  assert.match(vectorSource, /#ffffff/);
  assert.match(vectorSource, /#fa1f56/);
  assert.match(vectorSource, /#fb873f/);
  assert.match(app, /mountInlineVerificationSvg\(image, normalizedType\)/);
  assert.match(app, /mountInlineVerificationSvg\(byId\('verification-info-badge-image'\), badgeType\)/);
  assert.doesNotMatch(app, /\/app\/assets\/verification\/verified-(?:team|user-primary|user-secondary)\.(?:svg|png)/);
  assert.match(css, /\.verification-badge svg[^{}]*\{[^}]*width:\s*100%[^}]*height:\s*100%/);
  assert.match(html, /data-verification-badge-image/);
  assert.match(html, /<span id="verification-info-badge-image"/);
});

test('inline badge vectors contain no remote assets or executable SVG markup', () => {
  assert.doesNotMatch(vectorSource, /<script|<foreignObject|\.src\s*=|fetch\(/i);
  assert.match(vectorSource, /'aria-hidden': 'true'/);
  assert.match(vectorSource, /focusable: 'false'/);
});

test('verification badge size stays balanced with the local display-name typography', async () => {
  assert.match(css,/\.verification-badge,[^{}]+\{[^}]*width:14px;height:14px/);
  assert.match(css,/\.profile-verified-badge\{width:22px;height:22px/);
  assert.match(css,/\.story-strip-name \.verification-badge\{width:11px;height:11px/);
  assert.match(css,/\.native-story-author \.verification-badge\{width:12px;height:12px/);
  assert.match(css,/\.profile-name-line h2\{font:600 23px\/29px Inter/);
});

test('verification badge spacing and artwork follow the active theme', () => {
  assert.match(css, /\.verified-name\s*\{[\s\S]*gap:\s*\.25em/);
  assert.match(css, /\.inline-verified-name\s*\{[\s\S]*gap:\s*\.25em/);
  assert.match(css, /\.verified-name > strong\s*\{[\s\S]*color:\s*inherit !important/);
  assert.match(vectorSource, /theme !== 'light'/);
  assert.match(app, /function applyTheme[\s\S]*syncVerificationBadgeAssets\(\)/);
});

test('light theme keeps identity and content text readable across social surfaces', async () => {
  assert.match(css,/:root\{[^}]*--native-bg:#fff;[^}]*--native-ink:#1c1c1e/);
  assert.match(css,/html\[data-theme=dark\]\{[^}]*--native-bg:#111214;[^}]*--native-ink:#f5f5f7/);
  assert.match(css,/#member-view\{[^}]*color:var\(--native-ink\)/);
  assert.match(css,/\.notification-copy\{font-size:13px/);
});

test('profile verification badge opens owner-aware and viewer-aware information', () => {
  assert.match(html, /id="profile-verified-badge"[^>]*aria-haspopup="dialog"/);
  assert.match(html, /id="verification-info-dialog"/);
  assert.match(html, /id="verification-team-wordmark"[^>]*>Verified by SautiLink Corporation</);
  assert.match(app, /function openVerificationInfoDialog/);
  assert.match(app, /This profile was verified as belonging to \$\{displayName\}\./);
  assert.match(app, /business, brand, government body, organisation or other entity verified by SautiLink Corporation/);
  assert.match(app, /Verification may be removed at any time if you violate SautiLink rules or policies/);
  assert.match(app, /This profile represents a business, brand, government body/);
});

test('verified state and badge type are hydrated on core social name surfaces', () => {
  assert.match(app, /function createVerificationBadge/);
  assert.match(app, /function verifiedNameNode/);
  assert.match(app, /social_posts_author_id_fkey\(username, display_name, avatar_key, updated_at, is_discoverable, is_verified, verification_badge_type\)/);
  assert.match(app, /social_post_comments_author_id_fkey\(username, display_name, avatar_key, updated_at, is_discoverable, is_verified, verification_badge_type\)/);
  assert.match(app, /bio, avatar_key, updated_at, is_verified, verification_badge_type, followers_count/);
  assert.match(app, /verifiedNameNode\(displayName, Boolean\(author\.is_verified\), author\.verification_badge_type\)/);
  assert.match(app, /quotedAuthor\.verification_badge_type/);
  assert.match(app, /verifiedNameNode\(displayName, Boolean\(profile\.is_verified\), profile\.verification_badge_type\)/);
});


test('official verification badges stay consistent in notifications and messages', async () => {
  const inbox=await readFile(new URL('../src/notification-inbox.js',import.meta.url),'utf8');
  assert.match(app,/threadName\.append\(createVerificationBadge/);
  assert.match(app,/Boolean\(peer\?\.is_verified\)[\s\S]{0,100}peer\?\.verification_badge_type/);
  assert.match(inbox,/is_verified/);assert.match(inbox,/verification_badge_type/);
  assert.match(app,/installNotificationInbox/);assert.match(css,/\.verification-badge,[^{}]+\{[^}]*width:14px;height:14px/);
});

test('verified identity propagates across reposts, navigation, settings and Sautify', () => {
  assert.match(app, /function inlineVerifiedNameNode/);
  assert.match(app, /function setInlineVerifiedName/);
  assert.match(app, /createSautiCaption\(post\.body\)/);
  assert.match(app, /item\.actor\.is_verified[\s\S]{0,120}item\.actor\.verification_badge_type/);
  assert.match(app, /setInlineVerifiedName\(byId\('rail-name'\), displayName, currentMember\)/);
  assert.match(app, /select\('id,username,display_name,avatar_key,updated_at,is_verified,verification_badge_type'\)/);
  assert.match(app, /select\('id, username, display_name, is_verified, verification_badge_type'\)[\s\S]{0,80}\.in\('id', ids\)/);
  assert.match(app, /function loadCircleOwnerProfile[\s\S]{0,260}is_verified, verification_badge_type/);
  assert.match(app, /setInlineVerifiedName\([\s\S]{0,120}profile\?\.display_name[\s\S]{0,120}profile/);
});

test('team badge assignment is server-controlled and audited', () => {
  assert.match(migration, /private\.social_verification_events/);
  assert.match(hardening, /security invoker/);
  assert.match(badgeTypes, /verification_badge_type text not null default 'standard'/);
  assert.match(badgeTypes, /'standard'::text, 'team'::text/);
  assert.match(badgeTypes, /revoke update \(verification_badge_type\).*from anon, authenticated/s);
  assert.match(badgeTypes, /private\.set_social_verification_privileged_v2/);
  assert.match(badgeTypes, /private\.phase29_staff_role\(\)/);
  assert.match(badgeTypes, /staff_role <> 'senior_reviewer'/);
  assert.match(badgeTypes, /previous_badge_type/);
  assert.match(badgeTypes, /new_badge_type/);
  assert.match(badgeTypes, /create or replace function public\.set_social_verification_badge/);
  assert.match(badgeTypes, /security invoker/);
  assert.match(badgeTypes, /revoke all on function public\.set_social_verification_badge/);
});
