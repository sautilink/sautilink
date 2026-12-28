import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { transformMemberBootstrapResilienceSource } from '../scripts/member-bootstrap-resilience-source-transform.mjs';
import { trendingFeedEvents } from '../src/home-navigation.js';

const raw = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
for (const [label, source] of [['source', raw], ['production transform', transformMemberBootstrapResilienceSource('/repo/src/app.js', raw)]]) {
  test(`${label} routes Trending through the chart RPC and renders its authorized results`, async () => {
    const nodes = new Map(), calls = [], rendered = [];
    const byId = id => {
      if (!nodes.has(id)) nodes.set(id, { hidden: true, disabled: false, childElementCount: 0, replaceChildren() {} });
      return nodes.get(id);
    };
    const context = {
      currentMember: { id: 'viewer' }, currentMemberId: 'viewer', recoverySession: false,
      streamLoading: false, streamRequest: 0, streamOffset: 0, streamCursor: null, streamHasMore: true,
      activeHomeFeed: 'trending', STREAM_INITIAL_PAGE_SIZE: 5, STREAM_PAGE_SIZE: 20,
      READ_RETRY_ATTEMPTS:3, READ_RETRY_TIMEOUT_MS:5000,
      HOME_FEED_COPY: { trending: { rpcMode: 'trending' } },
      byId, syncHomeFeedModeUi() {}, clearHomeFeedMediaState() {},
      initialHomeFeedRead: { authorization: () => 'viewer', isCurrentAuthorization: () => true, take: () => null },
      resilientRead: async operation => { const result = await operation(); if (result?.error) throw result.error; return result; },
      trendingFeedEvents,
      supabase: { rpc: async (name, args) => { calls.push({ name, args });
        return { data: name === 'social_trending_chart_v2' ? [{id:'post-one',author_id:'author',created_at:'2025-01-01',chart_rank:1}] : [] };
      } },
      hydrateStreamEvents: async events => events.map(event => ({...event, post:{id:event.post_id}})),
      renderStreamRows: rows => rendered.push(...rows),
    };
    const start = source.indexOf('async function loadStream(');
    const end = source.indexOf('\nfunction sautiCardsForPost', start);
    assert.ok(start >= 0 && end > start);
    const load = runInNewContext(`${source.slice(start,end)}\nloadStream`, context);
    await load({ reset: true });
    assert.equal(calls.length, 1); assert.equal(calls[0].name, 'social_trending_chart_v2');
    assert.deepEqual(calls[0].args, { p_limit:6, p_offset:0 });
    assert.equal(rendered.length, 1); assert.equal(rendered[0].post_id, 'post-one');
    assert.equal(rendered[0].chart_rank, 1); assert.equal(byId('stream-error').hidden, true);
  });
}
