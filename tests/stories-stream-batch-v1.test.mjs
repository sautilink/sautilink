import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { validateStoriesStreamBatch } from '../src/stories-api.js';
import { sweepSautiStreamJobs } from '../src/sauti-stream-lifecycle.js';

const asset = i => ({ kind: i % 2 ? 'story' : 'post', id: '12345678-1234-4123-8123-' + String(i).padStart(12, '0') });
const jobs = [asset(1), asset(2), asset(3)];

test('one RPC per valid batch; result identity and strict boolean checks', async () => {
  let calls = 0;
  const states = await validateStoriesStreamBatch('test-key', jobs, async (name, payload) => {
    calls++;
    assert.equal(name, 'stories_asset_states_v1');
    assert.deepEqual(payload, { p_worker_key: 'test-key', p_jobs: jobs });
    return jobs.map((job, i) => ({ ...job, valid: i !== 1 }));
  });
  assert.equal(calls, 1);
  assert.deepEqual(states, [true, false, true]);
  for (const response of [
    [...jobs].reverse().map(job => ({ ...job, valid: false })),
    jobs.map(job => ({ ...job, valid: 'false' })), null, [],
    jobs.map((job, i) => ({ ...job, valid: i ? true : null }))
  ]) assert.deepEqual(await validateStoriesStreamBatch('test-key', jobs, async () => response), [null, null, null]);
  assert.deepEqual(await validateStoriesStreamBatch('test-key', jobs, async () => { throw Error('timeout'); }), [null, null, null]);
  // A corrupt retained inventory marker must not poison its valid neighbors.
  assert.deepEqual(await validateStoriesStreamBatch('test-key', [jobs[0], null, {kind:'post'}, jobs[2]], async (_, payload) => {
    assert.deepEqual(payload.p_jobs, [jobs[0], jobs[2]]);
    return payload.p_jobs.map(job => ({ ...job, valid: true }));
  }), [true, null, null, true]);
});

test('bounded sweep: 25 jobs in five requests; batch failure never deletes or reconciles', async () => {
  const assets = Array.from({ length: 25 }, (_, i) => asset(i + 1));
  const batchSizes = [];
  let writes = 0, rechecks = 0, deletes = 0;
  const env = {
    SAUTI_STREAM_ENABLED: 'true', SAUTI_STREAM_SOURCE_KEY: 'A'.repeat(43),
    SAUTI_STREAM_ORIGIN: 'https://customer-test.cloudflarestream.com',
    STREAM: { video() { return { delete() { deletes++; } }; }, upload() {} },
    SAUTI_MEDIA: {
      async list() { return { objects: assets.map((_, i) => ({ key: String(i) })), truncated: false }; },
      async get(key) {
        if (!/^\d+$/.test(key)) return null;
        const content = JSON.stringify(assets[Number(key)]);
        return { size: content.length, etag: 'test', async text() { return content; } };
      },
      async put(key) { assert.equal(key, 'stream-control/v2/sweep-cursor.json'); writes++; return { etag: 'test' }; }
    }
  };
  const result = await sweepSautiStreamJobs(env, {
    validateBatch: async batch => { batchSizes.push(batch.length); return batch.map(() => false); },
    validate: async () => { rechecks++; return null; }
  });
  assert.deepEqual(batchSizes, [5, 5, 5, 5, 5]);
  assert.equal(rechecks, 25);
  assert.equal(result.processed, 25);
  assert.equal(deletes, 0);
  assert.equal(writes, 1);
  await sweepSautiStreamJobs(env, {
    validateBatch: async batch => batch.map(() => null),
    validate: async () => { assert.fail('unknown states must not be replayed'); }
  });
  assert.equal(deletes, 0);
});

test('actual migration on isolated PostgreSQL: delegates to original worker check; bounds and grants', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create function public.stories_asset_state(p_worker_key text,p_kind text,p_id uuid)
      returns boolean language plpgsql security definer set search_path='' as $$
      begin
        if p_worker_key <> 'fixture-key' or p_worker_key is null then raise exception 'WORKER_REQUIRED' using errcode='42501'; end if;
        return p_kind='story';
      end $$;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20270102210000_stories_asset_state_batch_v1.sql', import.meta.url), 'utf8'));
    await db.exec('set role anon');
    const result = await db.query('select public.stories_asset_states_v1($1,$2::jsonb) states', ['fixture-key', JSON.stringify(jobs)]);
    assert.deepEqual(result.rows[0].states, jobs.map(job => ({ ...job, valid: job.kind === 'story' })));
    for (const [key, input] of [
      ['wrong', jobs], ['fixture-key', []], ['fixture-key', Array.from({length:6}, (_,i) => asset(i))],
      ['fixture-key', [{kind:'invalid', id:jobs[0].id}]], ['fixture-key', [{kind:'post'}]]
    ]) await assert.rejects(db.query('select public.stories_asset_states_v1($1,$2::jsonb)', [key, JSON.stringify(input)]));
    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select public.stories_asset_states_v1($1,$2::jsonb)', ['fixture-key', JSON.stringify(jobs)]), /permission denied/);
  } finally { await db.close(); }
});
