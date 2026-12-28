import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformVerificationCaseFlowSource } from '../scripts/verification-case-flow-source-transform.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('verification UI locks rejected reapplications for the server-provided 30-day cooldown', async () => {
  const source = await read('src/app.js');
  const transformed = transformVerificationCaseFlowSource('src/app.js', source);

  assert.match(transformed, /reapply_available_at/);
  assert.match(transformed, /cooldown_days_remaining/);
  assert.match(transformed, /can_reapply/);
  assert.match(transformed, /verificationReapplyLocked/);
  assert.match(transformed, /Reapply in/);
  assert.match(transformed, /30-day reapplication period/);
  assert.match(await read('src/verification-application.js'), /VERIFICATION_REAPPLY_COOLDOWN/);
});

test('verification submission confirmation uses the 14-day review window and durable status guidance', async () => {
  const form=await read('src/verification-application.js');
  assert.match(form,/Request submitted/);assert.match(form,/within 14 calendar days by email and in-app notifications/);
  assert.match(form,/Application ID:/);assert.match(form,/data\.case_number\|\|data\.case_id/);
  assert.match(form,/action\('Home'/);assert.match(form,/action\('Okay'/);assert.doesNotMatch(form,/72 hours|spam folder/i);
});

test('social ownership signal appears only with a supplied social handle and remains optional', async () => {
  const form=await read('src/verification-application.js'),policy=await read('src/verification-form-policy.js');
  assert.match(form,/Accounts must be public, with at least 1,000 followers and 3 published posts/);
  assert.match(policy,/Add at least two public evidence links/);assert.match(policy,/p_social_proof_confirmed:true/);
  assert.doesNotMatch(form,/verification-social-proof-prompt|verification-social-proof-confirmed/);
});

test('database migration enforces cooldown, evidence and social-proof priority server-side', async () => {
  const migration = await read('supabase/migrations/20260915235500_verification_application_lifecycle.sql');
  const compatibility = await read('supabase/migrations/20260915235700_fix_verification_social_link_count.sql');
  const combined = `${migration}\n${compatibility}`;

  assert.match(combined, /interval '30 days'/);
  assert.match(combined, /VERIFICATION_REAPPLY_COOLDOWN/);
  assert.match(combined, /VERIFICATION_EVIDENCE_REQUIRED/);
  assert.match(combined, /p_social_proof_confirmed boolean default false/);
  assert.match(combined, /social_proof_link_placed/);
  assert.match(combined, /https:\/\/sautilink\.com\/verify/);
  assert.match(combined, /requested_priority := case when social_proof_confirmed then 'high' else 'normal' end/);
  assert.match(combined, /reapply_available_at/);
  assert.match(combined, /cooldown_days_remaining/);
  assert.match(combined, /can_reapply/);
  assert.match(compatibility, /jsonb_object_keys\(social_links\)/);
});

test('public verification ownership URL has a real explanatory page', async () => {
  const page = await read('verify.html');
  assert.match(page, /<html lang="en" data-theme="light">/);
  assert.match(page, /<link rel="canonical" href="https:\/\/sautilink\.com\/verify">/);
  assert.match(page, /<title>How to Get Verified on SautiLink — Verification<\/title>/);
  assert.match(page, /How to get <span>verified on SautiLink\.<\/span>/);
  const settingsLinks = [...page.matchAll(/<a\b[^>]*\bhref="\/settings"[^>]*>([\s\S]*?)<\/a>/g)];
  assert.ok(settingsLinks.some(([, contents]) => contents
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim() === 'Request verification'), 'The Request verification link must still target exactly /settings');
  assert.match(page, /Settings → Account → Verification/);
  assert.match(page, /public ownership signal/i);
  assert.match(page, /sautilink\.com\/verify/);
  assert.match(page, /not a guarantee of verification/i);
  assert.match(page, /usually completed within 14 days/i);
});

test('production build publishes the verification ownership page on apex and www routes', async () => {
  const build=await read('scripts/build-production-release.mjs'),wrangler=await read('wrangler.production.jsonc');
  assert.match(build,/cp\(resolve\(projectRoot, 'verify\.html'\), resolve\(siteRoot, 'verify\.html'\)\)/);
  for(const host of ['sautilink.com','www.sautilink.com']){
    assert.ok(wrangler.includes(`"pattern": "${host}/verify/*"`));
    assert.ok(!wrangler.includes(`"pattern": "${host}/verify"`),'exact route remains owned by the dedicated docs Worker');
  }
});
