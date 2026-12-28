import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('canonical profile photos hydrate notifications, messages and social identity surfaces', async () => {
  const source = await read('src/app.js');

  assert.match(source, /function profileAvatarUrl\(profile\)/);
  assert.match(source, /function renderProfileAvatar\(node, profile, fallbackName = ''\)/);
  assert.match(source, /url\.searchParams\.set\('v', avatarKey\)/);
  assert.match(source, /notification-avatar'[\s\S]{0,180}renderProfileAvatar\(avatar, actor/);
  assert.match(source, /message-inbox-avatar'[\s\S]{0,180}renderProfileAvatar\(avatar, peer/);
  assert.match(source, /renderProfileAvatar\(byId\('message-thread-avatar'\), peer/);
  assert.match(source, /sauti-comment-avatar'[\s\S]{0,180}renderProfileAvatar\(avatar, author/);
  assert.match(source, /discover-profile-avatar'[\s\S]{0,180}renderProfileAvatar\(avatar, profile/);
  assert.match(source, /select\('id, username, display_name, avatar_key, updated_at, is_verified, verification_badge_type'\)/);
  assert.match(source, /social_posts_author_id_fkey\(username, display_name, avatar_key, updated_at/);
  assert.match(source, /social_post_comments_author_id_fkey\(username, display_name, avatar_key, updated_at/);
  assert.match(source, /if \(slot === 'avatar'\) await refreshCurrentMemberAvatar\(\)/);
});

test('avatar fallback never prevents a lazy profile image from loading', async () => {
  const source=await read('src/app.js'),css=await read('app/assets/member-ui.css');
  const renderer=source.match(/function renderProfileAvatar\(node, profile, fallbackName = ''\) \{[\s\S]*?\n\}/)?.[0]||'';
  assert.match(renderer,/node\.classList\.add\('profile-avatar-host'\)/);assert.match(renderer,/image\.loading = 'lazy'/);
  assert.doesNotMatch(renderer,/image\.hidden = true/);assert.match(renderer,/fallback\.hidden = true/);
  assert.match(css,/\.profile-avatar-photo\{[^}]*position:absolute[^}]*opacity:1/);
});

test('Account settings expose verified status and an accessible verification request dialog', async () => {
  const html=await read('app/index.html'),form=await read('src/verification-application.js'),policy=await read('src/verification-form-policy.js');
  for(const id of ['settings-verification-status','settings-verification-request'])assert.ok(html.includes(`id="${id}"`));
  assert.match(form,/dialog\.id='verification-request-dialog'/);assert.match(form,/aria-labelledby/);
  assert.match(form,/Public evidence links \(At least 2\)/);assert.match(form,/14 calendar days/);
  assert.match(form,/submit_verification_application_v2/);assert.match(policy,/p_contact_email/);assert.match(policy,/p_selfie_path/);
  assert.doesNotMatch(form,/72 hours|mailto:/);
});
