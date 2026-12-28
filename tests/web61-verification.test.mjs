import test from 'node:test';import assert from 'node:assert/strict';
import {verificationFormPayload,verificationHandleError,verificationCountries,verificationProfessions} from '../src/verification-form-policy.js';
import {verificationTusLocation,uploadVerificationSelfie} from '../src/verification-selfie-upload.js';
const owner='11111111-1111-4111-8111-111111111111',key='22222222-2222-4222-8222-222222222222';
const valid=()=>({owner,type:'individual',legal:'Test Creator',publicName:'Test Creator',profession:'Artist',country:'TZ',email:'test@example.com',dial:'+255',phone:'712345678',address:'',facebook:'testcreator',instagram:'testcreator',articles:'',proof:true,photo:true,terms:true,selfie:`${owner}/${key}.mp4`,reason:'A public creator sharing original work.'});
test('verification preserves per-type categories and all native country calling codes',()=>{
 assert.equal(Object.keys(verificationProfessions).length,5);assert.ok(verificationCountries.length>=240);
 assert.equal(verificationCountries.find(row=>row.code==='TZ').dial,'+255');
 const payload=verificationFormPayload(valid());assert.equal(payload.p_contact_phone,'+255712345678');assert.equal(payload.p_selfie_path,`${owner}/${key}.mp4`);
 assert.equal(payload.p_social_links.facebook,'https://www.facebook.com/testcreator');
});
test('handles reject pasted URLs and @ while preserving each platform grammar',()=>{
 for(const platform of ['facebook','instagram','tiktok','youtube'])for(const value of ['@creator','https://example.com/user','www.example.com/user','other/user'])assert.ok(verificationHandleError(platform,value));
 assert.equal(verificationHandleError('youtube','Mwenyekiti_2026'),'');assert.ok(verificationHandleError('instagram','two..dots'));assert.ok(verificationHandleError('tiktok','trailing.'));
});
test('required evidence is distinct and an individual cannot bypass selfie or photo confirmation',()=>{
 assert.throws(()=>verificationFormPayload({...valid(),instagram:''}),/at least two/);
 assert.throws(()=>verificationFormPayload({...valid(),selfie:''}),/video selfie/);
 assert.throws(()=>verificationFormPayload({...valid(),photo:false}),/real face/);
 assert.throws(()=>verificationFormPayload({...valid(),proof:false}),/requirements/);
 assert.throws(()=>verificationFormPayload({...valid(),phone:'0712345678'}),/leading 0/);
});
test('business applications need the matching category, an address and an independent article',()=>{
 const value={...valid(),type:'business',profession:'Technology',address:'Dar es Salaam, Tanzania'};
 assert.throws(()=>verificationFormPayload(value),/independent article/);
 assert.throws(()=>verificationFormPayload({...value,articles:'https://example.com/report',address:''}),/address/);
 const payload=verificationFormPayload({...value,articles:'https://example.com/report'});assert.equal(payload.p_selfie_path,'');assert.equal(payload.p_profile_photo_confirmed,false);
 assert.throws(()=>verificationFormPayload({...value,profession:'Artist',articles:'https://example.com/report'}),/profession/);
});
test('TUS never follows a foreign upload location or re-labels another recording format as MP4',async()=>{
 const endpoint='https://example.storage.supabase.co/storage/v1/upload/resumable';
 assert.equal(verificationTusLocation('https://attacker.example/storage/v1/upload/resumable/one',endpoint),null);
 assert.equal(verificationTusLocation('/storage/v1/upload/resumable/one',endpoint),endpoint+'/one');
 await assert.rejects(uploadVerificationSelfie({client:{},owner,record:{key,blob:new Blob(['test'],{type:'video/webm'})}}),/record/);
});
test('a resumed private selfie uses the confirmed offset and sends only remaining bytes',async()=>{
 const calls=[],client={supabaseUrl:'https://example.supabase.co',supabaseKey:'public-anon-key',auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:'test-token'}}})}};
 const record={key,blob:new Blob(['0123456789'],{type:'video/mp4'}),uploadUrl:'https://example.storage.supabase.co/storage/v1/upload/resumable/one'};
 const path=await uploadVerificationSelfie({client,owner,record,fetcher:async(url,options)=>{calls.push({url,options});if(options.method==='HEAD')return new Response(null,{status:200,headers:{'Upload-Offset':'4'}});assert.equal(options.method,'PATCH');assert.equal(options.headers['Upload-Offset'],'4');assert.equal(await options.body.text(),'456789');return new Response(null,{status:204,headers:{'Upload-Offset':'10'}});}});
 assert.equal(path,`${owner}/${key}.mp4`);assert.equal(calls.length,2);assert.ok(calls.every(call=>call.options.redirect==='error'&&call.options.credentials==='omit'));
});
test('an account switch prevents a private upload request before any bytes are sent',async()=>{
 let sent=false;await assert.rejects(uploadVerificationSelfie({client:{supabaseUrl:'https://example.supabase.co',supabaseKey:'public',auth:{getSession:async()=>({data:{session:{user:{id:key},access_token:'other'}}})}},owner,record:{key,blob:new Blob(['data'],{type:'video/mp4'})},signal:AbortSignal.timeout(20),fetcher:async()=>{sent=true;return new Response();}}));assert.equal(sent,false);
});
