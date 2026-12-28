import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const owner = '11111111-1111-4111-8111-111111111111';
const foreign = '22222222-2222-4222-8222-222222222222';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
async function fixture() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name,'/')$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,metadata jsonb);
    alter table storage.objects enable row level security;
    create table public.social_profiles(id uuid primary key,avatar_key text);
    insert into public.social_profiles values('${owner}','avatars/member.jpg');
    create table public.case_records(id uuid primary key default gen_random_uuid(),category text,subject_user_id uuid,metadata jsonb default '{}');
    create function private.submit_verification_case_typed_v1(text,text,text,text,jsonb,jsonb,text,boolean,boolean,text) returns jsonb language plpgsql as $$
      declare new_id uuid; begin
       insert into public.case_records(category,subject_user_id,metadata) values('verification',auth.uid(),jsonb_build_object('legal_name',$1)) returning id into new_id;
       return jsonb_build_object('status','submitted','case_id',new_id,'case_number','SL-2026-000001');
      end $$;
    grant usage on schema auth,public,storage to authenticated,anon;
    grant execute on function auth.uid() to authenticated,anon;`);
  await db.exec(await read('supabase/migrations/20261227070000_verification_application_v2.sql'));
  await db.exec(await read('supabase/migrations/20261227080000_require_individual_verification_selfie.sql'));
  await db.exec(`insert into storage.objects(bucket_id,name,metadata) values('verification-selfies','${owner}/33333333-3333-4333-8333-333333333333.mp4','{"mimetype":"video/mp4","size":1024}');`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
  return db;
}
const args = () => ['Applicant', 'Public Name', 'Content Creator', 'TZ', JSON.stringify({ facebook: 'https://www.facebook.com/applicant', instagram: 'https://www.instagram.com/applicant' }), '[]', 'I publish original educational material.', true, 'individual', 'member@example.test', '+255712345678', '', true, `${owner}/33333333-3333-4333-8333-333333333333.mp4`, false];
const submit = 'select public.submit_verification_application_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15) result';

test('v2 validates contact, evidence, categories and private selfie ownership before persisting the case', async () => {
  const db = await fixture();
  try {
    for (const [index, value, error] of [
      [2, 'Technology', /CATEGORY_INVALID/], [3, 'NOT_A_COUNTRY', /COUNTRY_INVALID/],
      [9, 'invalid email', /CONTACT_INVALID/], [10, '0712345678', /CONTACT_INVALID/],
      [12, false, /PROFILE_PHOTO_REQUIRED/],
      [4, JSON.stringify({ facebook: 'https://www.facebook.com/applicant' }), /EVIDENCE_TWO_REQUIRED/],
      [4, JSON.stringify({ facebook: 'https://malicious.example/applicant', instagram: 'https://www.instagram.com/applicant' }), /EVIDENCE_INVALID/],
      [13, `${foreign}/33333333-3333-4333-8333-333333333333.mp4`, /SELFIE_INVALID/],
      [13, '', /SELFIE_REQUIRED/], [13, '   ', /SELFIE_REQUIRED/],
    ]) {
      const input = args(); input[index] = value;
      await assert.rejects(db.query(submit, input), error);
    }
    assert.equal((await db.query('select count(*)::int total from public.case_records')).rows[0].total, 0);
    const result = (await db.query(submit, args())).rows[0].result;
    assert.equal(result.case_number, 'SL-2026-000001');
    assert.equal(result.review_window_days, 14);
    const { metadata } = (await db.query('select metadata from public.case_records')).rows[0];
    assert.equal(metadata.contact_email, 'member@example.test');
    assert.equal(metadata.contact_phone, '+255712345678');
    assert.equal(metadata.country_code, 'TZ');
    assert.equal(metadata.application_form_version, 2);
    assert.ok(metadata.review_due_at);
    const business = args(); business[2] = 'Technology'; business[8] = 'business'; business[12] = false; business[13] = '';
    await assert.rejects(db.query(submit, business), /ADDRESS_INVALID/);
    business[11] = 'Dar es Salaam, Tanzania';
    await db.query(submit, business);
    assert.equal((await db.query('select public from storage.buckets')).rows[0].public, false);
    await db.exec('set role anon');
    await assert.rejects(db.query(submit, args()), /permission denied/);
  } finally { await db.close(); }
});
