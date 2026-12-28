import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformVerificationCaseFlowSource } from '../scripts/verification-case-flow-source-transform.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('production app build replaces legacy verification email submission with case RPCs', async () => {
  const source=await read('src/app.js'),form=await read('src/verification-application.js'),policy=await read('src/verification-form-policy.js');
  assert.equal(transformVerificationCaseFlowSource('src/app.js',source),source,'already integrated native form is not rewritten to v1');
  assert.match(source,/openAppOnlyFeature/);assert.doesNotMatch(source,/createVerificationApplication/);assert.match(form,/client\.rpc\('submit_verification_application_v2',payload\)/);
  for(const key of ['p_legal_name','p_public_name','p_account_category','p_country_code','p_social_links','p_article_links','p_contact_email','p_contact_phone','p_selfie_path','p_terms_accepted'])assert.ok(policy.includes(key),key);
  assert.doesNotMatch(form,/mailto:/);
});

test('member verification status reads the Phase 2 case and exposes staff feedback states', async () => {
  const source = await read('src/app.js');
  const transformed = transformVerificationCaseFlowSource('src/app.js', source);

  assert.match(transformed, /supabase\.rpc\('get_my_verification_case'\)/);
  assert.match(transformed, /Verification pending/);
  assert.match(transformed, /Under review/);
  assert.match(transformed, /More information needed/);
  assert.match(transformed, /Verification in the app/);
  assert.match(transformed, /Since 28 December 2026/);
  assert.match(transformed, /staff_message/);
  assert.match(transformed, /refreshVerifiedProfileFromCase/);
});

test('verification case bridge stays browser-safe and is wired into the canonical build', async () => {
  const source=await read('src/app.js'),form=await read('src/verification-application.js'),build=await read('scripts/build-app.mjs');
  assert.match(source,/import \{openAppOnlyFeature\} from '.\/app-only-features.js'/);
  assert.match(build,/src\/app\.js|src', 'app\.js/);
  assert.doesNotMatch(source+form,/SUPABASE_SERVICE_ROLE_KEY|sb_secret_|service_role/i);
  assert.doesNotMatch(form,/government[_-]?id[^\n]*(upload|file)/i);
});

test('production release builder cannot bypass the Phase 2 verification bridge', async () => {
  const build=await read('scripts/build-production-release.mjs'),html=await read('dist-production-site/app/index.html'),bundle=await read('dist-production-site/app/assets/app.js');
  assert.match(build,/stdin:\s*\{contents:browserEntrySource\(await readFile\(productionAppSource/);
  assert.doesNotMatch(bundle,/submit_verification_application_v2/);assert.match(bundle,/get_my_verification_case/);
  assert.match(html,/member-ui\.css/);assert.doesNotMatch(bundle,/Record and upload your video selfie/);assert.match(bundle,/Verification in the app/);
});
