import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { notificationPostDestination } from '../src/notification-destinations.js';

const source = fs.readFileSync(new URL('../supabase/functions/sautilink-push-dispatch/index.ts', import.meta.url), 'utf8');
const start = source.indexOf('async function buildSocialPayload');
const end = source.indexOf('async function buildMessagePayload', start);
const fn = stripTypeScriptTypes(`(${source.slice(start, end).trim()})`);
const post = '00000000-0000-4000-8000-000000000001';
const recipient = '00000000-0000-4000-8000-000000000002';

async function payload(allowed) {
  const calls = [];
  const build = vm.runInNewContext(fn, {
    clean: v => String(v ?? '').trim(),
    isUuid: v => /^[a-f0-9-]{36}$/.test(v),
    actorName: a => a.display_name,
    getActor: async () => ({ display_name: 'Sauti Creator', username: 'creator' }),
    memberNoticeCopy: () => '',
    adminRest: async (path, options) => {
      calls.push([path, options]);
      if (path.startsWith('social_notifications?')) return { ok: true, body: [{
        notification_type: 'following_post', post_id: post, actor_id: recipient,
      }] };
      if (path === 'rpc/social_following_post_push_allowed') return { ok: true, body: allowed };
      throw Error(`Unexpected read ${path}`);
    },
  });
  return { result: await build('42', recipient), calls };
}

test('a new followed post gets specific copy and opens the post, without a comment panel', async () => {
  const { result, calls } = await payload(true);
  assert.equal(result.body, 'Sauti Creator just shared a new post. Take a look!');
  assert.equal(result.route, `/post/${post}?view=post`);
  assert.equal(result.type, 'following_post');
  const gate = calls.find(([path]) => path.startsWith('rpc/'));
  assert.deepEqual(JSON.parse(gate[1].body), { p_post: post, p_recipient: recipient });
  assert.equal(notificationPostDestination({ notification_type: 'following_post' }, { id: post }), result.route);
});

test('an unfollow, block, mute, opt-out or removed post suppresses queued delivery', async () => {
  assert.equal((await payload(false)).result, null);
});
