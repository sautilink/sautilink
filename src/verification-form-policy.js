import {verificationCountries,verificationProfessions} from './verification-catalog.js';
export {verificationCountries,verificationProfessions};
export const verificationSocials=[
 ['facebook','Facebook','/','https://www.facebook.com/'],['instagram','Instagram','/','https://www.instagram.com/'],
 ['tiktok','TikTok','/@','https://www.tiktok.com/@'],['youtube','YouTube','/@','https://www.youtube.com/@']
];
export function verificationHandleError(platform,value){
 if(!value)return '';if(value.startsWith('@'))return 'Enter your username without @.';
 if(/^(?:https?|www\.)/i.test(value)||/[/:\\?#\s]/u.test(value))return 'Enter only your username, without a website URL.';
 const valid={facebook:()=>/^[A-Za-z0-9.]{5,50}$/.test(value),instagram:()=>/^[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?$/.test(value)&&!value.includes('..'),tiktok:()=>/^[A-Za-z0-9_.]{2,24}$/.test(value)&&!value.endsWith('.'),youtube:()=>/^[\p{L}\p{N}_.-]{3,30}$/u.test(value)};
 return valid[platform]?.()?'':`Enter a valid ${verificationSocials.find(row=>row[0]===platform)?.[1]||''} username.`;
}
export function verificationFormPayload(values){
 const kind=values.type,individual=kind==='individual';
 if(!verificationProfessions[kind]?.includes(values.profession))throw Error('Choose a profession or category for this applicant type.');
 if(!verificationCountries.some(row=>row.code===values.country))throw Error('Choose your country.');
 if(!/^\S+@[^\s@]+\.[^\s@]+$/.test(values.email))throw Error('Enter a valid contact email.');
 if(!/^[1-9][0-9]{5,13}$/.test(values.phone)||!/^\+[1-9][0-9]{6,14}$/.test(values.dial+values.phone))throw Error('Enter your phone number without the country code or leading 0.');
 if(!verificationCountries.some(row=>row.dial===values.dial))throw Error('Choose a country calling code.');
 if(!individual&&values.address.trim().length<5)throw Error('Enter the address of your business or organisation.');
 const social={};for(const [key,,,origin]of verificationSocials){const value=String(values[key]||'').trim(),error=verificationHandleError(key,value);if(error)throw Error(error);if(value)social[key]=origin+encodeURIComponent(value);}
 const articles=[...new Set(String(values.articles||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];
 if(articles.length>5||articles.some(value=>{try{const u=new URL(value);return !['https:','http:'].includes(u.protocol)||!!u.username||!!u.password||value.length>1000;}catch{return true;}}))throw Error('Use up to five complete article URLs, one per line.');
 if(!individual&&!articles.length)throw Error('Add at least one independent article about this applicant.');
 if(new Set([...Object.values(social),...articles]).size<2)throw Error('Add at least two public evidence links.');
 if(!values.proof)throw Error('Confirm the public evidence account requirements.');
 if(individual&&!values.photo)throw Error('Confirm your profile picture shows your real face.');
 if(individual&&!new RegExp(`^${values.owner}/[0-9a-f-]{36}\\.mp4$`).test(values.selfie||''))throw Error('Record and upload your video selfie before submitting.');
 if(!values.terms)throw Error('Please read and accept the terms before submitting.');
 if(values.reason.trim().length<20)throw Error('Please describe your public role in at least 20 characters.');
 return {p_legal_name:values.legal.trim(),p_public_name:values.publicName.trim(),p_account_category:values.profession,p_country_code:values.country,p_social_links:social,p_article_links:articles,p_reason:values.reason.trim(),p_terms_accepted:true,p_account_type:kind,p_contact_email:values.email.trim(),p_contact_phone:values.dial+values.phone,p_address:individual?'':values.address.trim(),p_profile_photo_confirmed:individual&&values.photo,p_selfie_path:individual?values.selfie:'',p_social_proof_confirmed:true};
}
