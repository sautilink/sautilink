begin;
create table public.verification_application_countries (
  code text primary key check(code ~ '^[A-Z]{2}$'), name text not null, dial_code text not null
);
create table public.verification_application_categories (
  applicant_type text not null, label text not null, primary key(applicant_type,label)
);
alter table public.verification_application_countries enable row level security;
alter table public.verification_application_categories enable row level security;
revoke all on public.verification_application_countries,public.verification_application_categories from public,anon,authenticated;
grant select on public.verification_application_countries,public.verification_application_categories to authenticated,service_role;
create policy verification_countries_read on public.verification_application_countries for select to authenticated using(true);
create policy verification_categories_read on public.verification_application_categories for select to authenticated using(true);
insert into public.verification_application_countries(code,name,dial_code) values
('AF','Afghanistan','+93'),
('AL','Albania','+355'),
('DZ','Algeria','+213'),
('AS','American Samoa','+1684'),
('AD','Andorra','+376'),
('AO','Angola','+244'),
('AI','Anguilla','+1264'),
('AQ','Antarctica',''),
('AG','Antigua and Barbuda','+1268'),
('AR','Argentina','+54'),
('AM','Armenia','+374'),
('AW','Aruba','+297'),
('AU','Australia','+61'),
('AT','Austria','+43'),
('AZ','Azerbaijan','+994'),
('BS','Bahamas','+1242'),
('BH','Bahrain','+973'),
('BD','Bangladesh','+880'),
('BB','Barbados','+1246'),
('BY','Belarus','+375'),
('BE','Belgium','+32'),
('BZ','Belize','+501'),
('BJ','Benin','+229'),
('BM','Bermuda','+1441'),
('BT','Bhutan','+975'),
('BO','Bolivia','+591'),
('BA','Bosnia and Herzegovina','+387'),
('BW','Botswana','+267'),
('BV','Bouvet Island','+47'),
('BR','Brazil','+55'),
('IO','British Indian Ocean Territory','+246'),
('VG','British Virgin Islands','+1284'),
('BN','Brunei','+673'),
('BG','Bulgaria','+359'),
('BF','Burkina Faso','+226'),
('BI','Burundi','+257'),
('KH','Cambodia','+855'),
('CM','Cameroon','+237'),
('CA','Canada','+1'),
('CV','Cape Verde','+238'),
('BQ','Caribbean Netherlands','+599'),
('KY','Cayman Islands','+1345'),
('CF','Central African Republic','+236'),
('TD','Chad','+235'),
('CL','Chile','+56'),
('CN','China','+86'),
('CX','Christmas Island','+61'),
('CC','Cocos (Keeling) Islands','+61'),
('CO','Colombia','+57'),
('KM','Comoros','+269'),
('CG','Congo','+242'),
('CK','Cook Islands','+682'),
('CR','Costa Rica','+506'),
('HR','Croatia','+385'),
('CU','Cuba','+53'),
('CW','Curaçao','+599'),
('CY','Cyprus','+357'),
('CZ','Czechia','+420'),
('DK','Denmark','+45'),
('DJ','Djibouti','+253'),
('DM','Dominica','+1767'),
('DO','Dominican Republic','+1'),
('CD','DR Congo','+243'),
('EC','Ecuador','+593'),
('EG','Egypt','+20'),
('SV','El Salvador','+503'),
('GQ','Equatorial Guinea','+240'),
('ER','Eritrea','+291'),
('EE','Estonia','+372'),
('SZ','Eswatini','+268'),
('ET','Ethiopia','+251'),
('FK','Falkland Islands','+500'),
('FO','Faroe Islands','+298'),
('FJ','Fiji','+679'),
('FI','Finland','+358'),
('FR','France','+33'),
('GF','French Guiana','+594'),
('PF','French Polynesia','+689'),
('TF','French Southern and Antarctic Lands','+262'),
('GA','Gabon','+241'),
('GM','Gambia','+220'),
('GE','Georgia','+995'),
('DE','Germany','+49'),
('GH','Ghana','+233'),
('GI','Gibraltar','+350'),
('GR','Greece','+30'),
('GL','Greenland','+299'),
('GD','Grenada','+1473'),
('GP','Guadeloupe','+590'),
('GU','Guam','+1671'),
('GT','Guatemala','+502'),
('GG','Guernsey','+44'),
('GN','Guinea','+224'),
('GW','Guinea-Bissau','+245'),
('GY','Guyana','+592'),
('HT','Haiti','+509'),
('HM','Heard Island and McDonald Islands',''),
('HN','Honduras','+504'),
('HK','Hong Kong','+852'),
('HU','Hungary','+36'),
('IS','Iceland','+354'),
('IN','India','+91'),
('ID','Indonesia','+62'),
('IR','Iran','+98'),
('IQ','Iraq','+964'),
('IE','Ireland','+353'),
('IM','Isle of Man','+44'),
('IL','Israel','+972'),
('IT','Italy','+39'),
('CI','Ivory Coast','+225'),
('JM','Jamaica','+1876'),
('JP','Japan','+81'),
('JE','Jersey','+44'),
('JO','Jordan','+962'),
('KZ','Kazakhstan','+7'),
('KE','Kenya','+254'),
('KI','Kiribati','+686'),
('XK','Kosovo','+383'),
('KW','Kuwait','+965'),
('KG','Kyrgyzstan','+996'),
('LA','Laos','+856'),
('LV','Latvia','+371'),
('LB','Lebanon','+961'),
('LS','Lesotho','+266'),
('LR','Liberia','+231'),
('LY','Libya','+218'),
('LI','Liechtenstein','+423'),
('LT','Lithuania','+370'),
('LU','Luxembourg','+352'),
('MO','Macau','+853'),
('MG','Madagascar','+261'),
('MW','Malawi','+265'),
('MY','Malaysia','+60'),
('MV','Maldives','+960'),
('ML','Mali','+223'),
('MT','Malta','+356'),
('MH','Marshall Islands','+692'),
('MQ','Martinique','+596'),
('MR','Mauritania','+222'),
('MU','Mauritius','+230'),
('YT','Mayotte','+262'),
('MX','Mexico','+52'),
('FM','Micronesia','+691'),
('MD','Moldova','+373'),
('MC','Monaco','+377'),
('MN','Mongolia','+976'),
('ME','Montenegro','+382'),
('MS','Montserrat','+1664'),
('MA','Morocco','+212'),
('MZ','Mozambique','+258'),
('MM','Myanmar','+95'),
('NA','Namibia','+264'),
('NR','Nauru','+674'),
('NP','Nepal','+977'),
('NL','Netherlands','+31'),
('NC','New Caledonia','+687'),
('NZ','New Zealand','+64'),
('NI','Nicaragua','+505'),
('NE','Niger','+227'),
('NG','Nigeria','+234'),
('NU','Niue','+683'),
('NF','Norfolk Island','+672'),
('KP','North Korea','+850'),
('MK','North Macedonia','+389'),
('MP','Northern Mariana Islands','+1670'),
('NO','Norway','+47'),
('OM','Oman','+968'),
('PK','Pakistan','+92'),
('PW','Palau','+680'),
('PS','Palestine','+970'),
('PA','Panama','+507'),
('PG','Papua New Guinea','+675'),
('PY','Paraguay','+595'),
('PE','Peru','+51'),
('PH','Philippines','+63'),
('PN','Pitcairn Islands','+64'),
('PL','Poland','+48'),
('PT','Portugal','+351'),
('PR','Puerto Rico','+1'),
('QA','Qatar','+974'),
('RO','Romania','+40'),
('RU','Russia','+7'),
('RW','Rwanda','+250'),
('RE','Réunion','+262'),
('BL','Saint Barthélemy','+590'),
('SH','Saint Helena, Ascension and Tristan da Cunha','+2'),
('KN','Saint Kitts and Nevis','+1869'),
('LC','Saint Lucia','+1758'),
('MF','Saint Martin','+590'),
('PM','Saint Pierre and Miquelon','+508'),
('VC','Saint Vincent and the Grenadines','+1784'),
('WS','Samoa','+685'),
('SM','San Marino','+378'),
('SA','Saudi Arabia','+966'),
('SN','Senegal','+221'),
('RS','Serbia','+381'),
('SC','Seychelles','+248'),
('SL','Sierra Leone','+232'),
('SG','Singapore','+65'),
('SX','Sint Maarten','+1721'),
('SK','Slovakia','+421'),
('SI','Slovenia','+386'),
('SB','Solomon Islands','+677'),
('SO','Somalia','+252'),
('ZA','South Africa','+27'),
('GS','South Georgia','+500'),
('KR','South Korea','+82'),
('SS','South Sudan','+211'),
('ES','Spain','+34'),
('LK','Sri Lanka','+94'),
('SD','Sudan','+249'),
('SR','Suriname','+597'),
('SJ','Svalbard and Jan Mayen','+4779'),
('SE','Sweden','+46'),
('CH','Switzerland','+41'),
('SY','Syria','+963'),
('ST','São Tomé and Príncipe','+239'),
('TW','Taiwan','+886'),
('TJ','Tajikistan','+992'),
('TZ','Tanzania','+255'),
('TH','Thailand','+66'),
('TL','Timor-Leste','+670'),
('TG','Togo','+228'),
('TK','Tokelau','+690'),
('TO','Tonga','+676'),
('TT','Trinidad and Tobago','+1868'),
('TN','Tunisia','+216'),
('TM','Turkmenistan','+993'),
('TC','Turks and Caicos Islands','+1649'),
('TV','Tuvalu','+688'),
('TR','Türkiye','+90'),
('UG','Uganda','+256'),
('UA','Ukraine','+380'),
('AE','United Arab Emirates','+971'),
('GB','United Kingdom','+44'),
('US','United States','+1'),
('UM','United States Minor Outlying Islands','+1808'),
('VI','United States Virgin Islands','+1340'),
('UY','Uruguay','+598'),
('UZ','Uzbekistan','+998'),
('VU','Vanuatu','+678'),
('VA','Vatican City','+3'),
('VE','Venezuela','+58'),
('VN','Vietnam','+84'),
('WF','Wallis and Futuna','+681'),
('EH','Western Sahara','+2'),
('YE','Yemen','+967'),
('ZM','Zambia','+260'),
('ZW','Zimbabwe','+263'),
('AX','Åland Islands','+35818');
insert into public.verification_application_categories(applicant_type,label) values
('individual','Actor / Actress'),
('individual','Artist'),
('individual','Athlete'),
('individual','Author / Writer'),
('individual','Chef'),
('individual','Content Creator'),
('individual','Digital Creator'),
('individual','Doctor / Health Professional'),
('individual','Educator'),
('individual','Entrepreneur'),
('individual','Fashion Model'),
('individual','Film Director / Producer'),
('individual','Journalist'),
('individual','Lawyer'),
('individual','Musician'),
('individual','Photographer'),
('individual','Politician / Public Official'),
('individual','Public Figure'),
('individual','Researcher / Scientist'),
('individual','Other Professional'),
('business','Agriculture'),
('business','Automotive'),
('business','Beauty & Wellness'),
('business','Construction & Real Estate'),
('business','Education'),
('business','Entertainment & Media'),
('business','Finance'),
('business','Food & Beverage'),
('business','Healthcare'),
('business','Hospitality & Travel'),
('business','Legal & Professional Services'),
('business','Manufacturing'),
('business','Retail & E-commerce'),
('business','Sports & Fitness'),
('business','Technology'),
('business','Transport & Logistics'),
('business','Other Business'),
('brand','Beauty & Cosmetics'),
('brand','Consumer Goods'),
('brand','Entertainment'),
('brand','Fashion & Clothing'),
('brand','Food & Beverage'),
('brand','Lifestyle'),
('brand','Media & Publishing'),
('brand','Music'),
('brand','Sports'),
('brand','Technology'),
('brand','Travel'),
('brand','Other Brand'),
('entity','Embassy / Consulate'),
('entity','Government Agency'),
('entity','Government Department'),
('entity','Local Government'),
('entity','Public Authority'),
('entity','Public Service'),
('entity','Other Public Entity'),
('organisation','Charity / Foundation'),
('organisation','Community Organisation'),
('organisation','Educational Institution'),
('organisation','International Organisation'),
('organisation','Non-governmental Organisation'),
('organisation','Political Organisation'),
('organisation','Professional Association'),
('organisation','Religious Organisation'),
('organisation','Research Institution'),
('organisation','Sports Organisation'),
('organisation','Other Organisation');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('verification-selfies','verification-selfies',false,26214400,array['video/mp4'])
on conflict(id) do nothing;
create policy verification_selfie_capture_insert on storage.objects for insert to authenticated
with check(bucket_id='verification-selfies' and (storage.foldername(name))[1]=auth.uid()::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.mp4$');
create policy verification_selfie_private_read on storage.objects for select to authenticated
using(bucket_id='verification-selfies' and (storage.foldername(name))[1]=auth.uid()::text);

create function public.submit_verification_application_v2(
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
revoke all on function public.submit_verification_application_v2(text,text,text,text,jsonb,jsonb,text,boolean,text,text,text,text,boolean,text,boolean) from public,anon;
grant execute on function public.submit_verification_application_v2(text,text,text,text,jsonb,jsonb,text,boolean,text,text,text,text,boolean,text,boolean) to authenticated;
commit;
