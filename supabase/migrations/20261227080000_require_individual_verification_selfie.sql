begin;
update public.verification_application_countries set dial_code=case code when 'SH' then '+290' when 'VA' then '+39' when 'EH' then '+212' end where code in ('SH','VA','EH');
create or replace function public.submit_verification_application_v2(
 p_legal_name text,p_public_name text,p_account_category text,p_country_code text,
 p_social_links jsonb,p_article_links jsonb,p_reason text,p_terms_accepted boolean,
 p_account_type text,p_contact_email text,p_contact_phone text,p_address text,
 p_profile_photo_confirmed boolean,p_selfie_path text default '',p_social_proof_confirmed boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 kind text:=lower(btrim(p_account_type));
 country_name text;
 result jsonb;
 evidence_count integer;
 profile_photo jsonb;
begin
 if actor is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if kind not in ('individual','business','brand','entity','organisation') then raise exception 'VERIFICATION_ACCOUNT_TYPE_INVALID'; end if;
 if not exists(select 1 from public.verification_application_categories where applicant_type=kind and label=p_account_category) then raise exception 'VERIFICATION_CATEGORY_INVALID'; end if;
 select name into country_name from public.verification_application_countries where code=p_country_code;
 if country_name is null then raise exception 'VERIFICATION_COUNTRY_INVALID'; end if;
 if p_contact_email is null or length(btrim(p_contact_email))>254 or btrim(p_contact_email)!~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  or p_contact_phone is null or p_contact_phone!~ '^\+[1-9][0-9]{6,14}$'
  or not exists(select 1 from public.verification_application_countries where dial_code<>'' and left(p_contact_phone,length(dial_code))=dial_code)
 then raise exception 'VERIFICATION_CONTACT_INVALID'; end if;
 if kind<>'individual' and (p_address is null or length(btrim(p_address)) not between 5 and 500) then raise exception 'VERIFICATION_ADDRESS_INVALID'; end if;
 if kind='individual' and p_profile_photo_confirmed is distinct from true then raise exception 'VERIFICATION_PROFILE_PHOTO_REQUIRED'; end if;
 if kind='individual' and not exists(select 1 from public.social_profiles where id=actor and nullif(avatar_key,'') is not null) then raise exception 'VERIFICATION_PROFILE_PHOTO_REQUIRED'; end if;
 if jsonb_typeof(p_social_links) is distinct from 'object' or jsonb_typeof(p_article_links) is distinct from 'array' then raise exception 'VERIFICATION_EVIDENCE_INVALID'; end if;
 if exists(select 1 from jsonb_each_text(p_social_links) s where
   case s.key
     when 'facebook' then s.value!~ '^https://www\.facebook\.com/[A-Za-z0-9.]{5,50}$'
     when 'instagram' then s.value!~ '^https://www\.instagram\.com/[A-Za-z0-9_.]{1,30}$'
     when 'tiktok' then s.value!~ '^https://www\.tiktok\.com/@[A-Za-z0-9_.]{2,24}$'
     when 'youtube' then s.value!~ '^https://www\.youtube\.com/@[A-Za-z0-9_.%~-]{3,180}$'
     else true end) then raise exception 'VERIFICATION_EVIDENCE_INVALID'; end if;
 select count(distinct link) into evidence_count from (
  select value as link from jsonb_each_text(p_social_links)
  union all select value from jsonb_array_elements_text(p_article_links)
 ) evidence;
 if evidence_count<2 then raise exception 'VERIFICATION_EVIDENCE_TWO_REQUIRED'; end if;
 if kind='individual' and nullif(btrim(p_selfie_path),'') is null then raise exception 'VERIFICATION_SELFIE_REQUIRED'; end if;
 if coalesce(p_selfie_path,'')<>'' then
  if kind<>'individual' or p_selfie_path!~ ('^'||actor::text||'/[0-9a-f-]{36}\.mp4$')
    or not exists(select 1 from storage.objects where bucket_id='verification-selfies' and name=p_selfie_path
      and metadata->>'mimetype'='video/mp4' and (metadata->>'size')::bigint between 1 and 26214400)
  then raise exception 'VERIFICATION_SELFIE_INVALID'; end if;
 end if;
 result:=private.submit_verification_case_typed_v1(p_legal_name,p_public_name,p_account_category,country_name,
  p_social_links,p_article_links,p_reason,p_terms_accepted,p_social_proof_confirmed,kind);
 if result->>'status' in ('submitted','resubmitted') then
  update public.case_records set metadata=metadata||jsonb_build_object(
   'application_form_version',2,'country_code',p_country_code,'contact_email',btrim(p_contact_email),
   'contact_phone',p_contact_phone,'address',case when kind<>'individual' then btrim(p_address) else null end,
   'profile_photo_confirmed',case when kind='individual' then p_profile_photo_confirmed else false end,
   'video_selfie_path',nullif(p_selfie_path,''),'review_due_at',now()+interval '14 days')
  where id=(result->>'case_id')::uuid and subject_user_id=actor and category='verification';
 end if;
 return result||jsonb_build_object('review_window_days',14);
end; $$;
commit;
