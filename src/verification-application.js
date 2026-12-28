import {verificationCountries,verificationProfessions,verificationSocials,verificationHandleError,verificationFormPayload} from './verification-form-policy.js';
import {captureVerificationSelfie} from './verification-selfie-camera.js';
import {uploadVerificationSelfie} from './verification-selfie-upload.js';
import {memberIcon} from './member61-icons.js';
const el=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
const action=(text,run,cls='text-action')=>{const b=el('button',cls,text);b.type='button';b.onclick=run;return b;};
export function verificationApplicationError(error){
 const message=String(error?.message||'');
 if(message.includes('VERIFICATION_REAPPLY_COOLDOWN'))return 'Please wait until your 30-day reapplication period ends. Your previous application and review date remain in Settings.';
 if(/VERIFICATION_(?:ARTICLE|ARTICLES)_REQUIRED/.test(message))return 'Add at least one independent news or blog article about this applicant.';
 if(message.includes('VERIFICATION_'))return 'Please check your contact details, public evidence and required video selfie. Your application was not submitted.';
 return 'Could not submit your request. Your entries are still here; please try again.';
}
export function createVerificationApplication({client,owner,profile,email,editProfile,home}){
 let dialog=null,camera=null,uploadController=null,generation=0;
 function close(){generation++;uploadController?.abort();camera?.close();const previous=dialog;dialog=null;previous?.close();previous?.remove();}
 function notice(onEdit){const popup=el('dialog','sauti-glass verification-photo-notice');popup.append(el('h2','','Before you apply'),el('p','','Your profile picture must clearly show your real face. Applications that do not meet this requirement will be declined.'));
  popup.append(action('I Understand',()=>popup.close(),'primary-action'),action('Edit Profile',()=>{popup.close();onEdit();}));popup.addEventListener('close',()=>popup.remove(),{once:true});document.body.append(popup);popup.showModal();}
 async function open(){
  const identity=owner(),person=profile();if(!identity||!person||person.is_verified)return;close();const version=generation;
  dialog=el('dialog','sauti-glass verification-application');dialog.id='verification-request-dialog';dialog.setAttribute('aria-labelledby','verification-request-title');
  const form=el('form','verification-application-form');form.id='verification-request-form';form.noValidate=true;
  const header=el('header','verification-application-header'),title=el('h2','','Verification');title.id='verification-request-title';const cancel=action('Close',close,'member-icon-button');cancel.setAttribute('aria-label','Close verification request');cancel.replaceChildren(memberIcon('close'));header.append(title,cancel);form.append(header,el('p','verification-intro','Our team will review your application and respond within 14 calendar days.'));
  const inputs={},field=(key,label,{type='text',required=true,maxLength=200,value='',area=false,options=null}={})=>{
   const wrap=el('label','verification-field'),text=el('span','',label);const input=el(options?'select':area?'textarea':'input','');input.name=key;input.id='verification-'+key;input.setAttribute('aria-label',label);input.required=required;
   if(options){for(const [val,name]of options){const option=el('option','',name);option.value=val;input.append(option);}}else{if(!area)input.type=type;input.maxLength=maxLength;}
   input.value=value;inputs[key]=input;wrap.append(text,input);form.append(wrap);return wrap;
  };
  field('type','Applicant type',{value:'individual',options:Object.keys(verificationProfessions).map(key=>[key,key[0].toUpperCase()+key.slice(1)])});
  field('legal','Full legal name',{value:person.display_name||'',maxLength:200});field('publicName','Public name',{value:person.display_name||person.username,maxLength:200});
  const profession=field('profession','Profession / Category',{options:[['','Choose a profession or category']]});
  field('country','Country',{options:[['','Choose country'],...verificationCountries.toSorted((a,b)=>a.name.localeCompare(b.name,'en')).map(row=>[row.code,row.name])]});
  const address=field('address','Business / Organisation address',{area:true,maxLength:500,required:false});
  field('email','Contact email',{type:'email',maxLength:254,value:email()||''});
  const phoneGroup=el('div','verification-phone'),dialWrap=field('dial','Country code',{value:verificationCountries.find(row=>row.code==='TZ')?.dial||'+255',options:verificationCountries.filter(row=>row.dial).toSorted((a,b)=>a.name.localeCompare(b.name,'en')).map(row=>[row.dial,`${row.dial} · ${row.name}`])}),phoneWrap=field('phone','Phone number',{type:'tel',maxLength:14});
  inputs.phone.inputMode='numeric';inputs.phone.placeholder='712345678';phoneGroup.append(dialWrap,phoneWrap);form.append(phoneGroup,el('small','verification-field-note','Enter the number without the country code or leading 0.'));
  const evidence=el('fieldset','verification-evidence'),legend=el('legend','','Public evidence links (At least 2)');evidence.append(legend,el('p','','Accounts must be public, with at least 1,000 followers and 3 published posts.'));
  for(const [key,name,prefix]of verificationSocials){const label=el('label','verification-social-field');const icon=el('img','');icon.src=`/app/assets/verification-${key}.svg`;icon.alt=name;icon.width=22;icon.height=22;const fixed=el('span','verification-handle-prefix',prefix),input=el('input','');input.name=key;input.type='text';input.placeholder='username';input.maxLength=80;input.autocomplete='off';input.spellcheck=false;input.setAttribute('aria-label',`${name} username`);inputs[key]=input;
   input.addEventListener('input',()=>input.setCustomValidity(verificationHandleError(key,input.value)));label.append(icon,fixed,input);evidence.append(label);}
  form.append(evidence);const articleWrap=field('articles','Independent article URLs (optional, up to 5)',{area:true,required:false,maxLength:5000});inputs.articles.placeholder='https://example.com/article';
  const check=(key,text)=>{const label=el('label','verification-check'),input=el('input','');input.type='checkbox';input.name=key;inputs[key]=input;label.append(input,el('span','',text));form.append(label);return label;};
  check('proof','I confirm the evidence accounts are public and meet the follower and posting requirements.');
  const photo=check('photo','My profile picture shows my real face.');
  const selfie=el('section','verification-selfie-section'),selfieTitle=el('strong','','Video selfie (required)'),selfieStatus=el('p','verification-field-note','Record with your camera. Recording stops automatically after 5 seconds.'),selfieActions=el('div','verification-selfie-actions');selfieStatus.setAttribute('role','status');
  let record=null,selfiePath='',uploadBusy=false;
  const recordButton=action('Record video selfie',()=>{camera=captureVerificationSelfie({owner,onReady:result=>{record=result;selfiePath='';retry.hidden=false;void upload();}});},'secondary-action'),retry=action('Upload',()=>void upload(),'primary-action');retry.hidden=true;
  async function upload(){if(!record||uploadBusy||owner()!==identity)return;uploadBusy=true;uploadController?.abort();uploadController=new AbortController();retry.disabled=true;recordButton.disabled=true;
   try{const path=await uploadVerificationSelfie({client,owner:identity,record,signal:uploadController.signal,progress:fraction=>{if(version===generation)selfieStatus.textContent=`Uploading… ${Math.round(fraction*100)}%`;}});if(version!==generation||owner()!==identity)return;selfiePath=path;retry.hidden=true;selfieStatus.textContent='Video selfie uploaded.';}
   catch(error){if(version===generation){selfieStatus.textContent=error.name==='AbortError'?'Upload cancelled. Tap Upload to retry.':error.message;retry.hidden=false;}}
   finally{uploadBusy=false;retry.disabled=false;recordButton.disabled=false;}
  }
  selfieActions.append(recordButton,retry);selfie.append(selfieTitle,selfieStatus,selfieActions);form.append(selfie);
  field('reason','Why should this account be verified?',{area:true,maxLength:1000});
  const terms=check('terms','');terms.lastChild.replaceChildren(document.createTextNode('I agree to the SautiLink '));for(const [name,path]of [['Privacy Policy','/privacy'],['Terms','/terms']]){const link=el('a','',name);link.href=path;link.target='_blank';link.rel='noopener noreferrer';terms.lastChild.append(link,document.createTextNode(name==='Privacy Policy'?' and ':'.'));}
  const status=el('p','verification-status');status.setAttribute('role','alert');status.hidden=true;const submit=el('button','primary-action','Submit application');submit.type='submit';form.append(status,submit);dialog.append(form);
  function setType(showNotice=true){const individual=inputs.type.value==='individual';inputs.legal.previousSibling.textContent=individual?'Full legal name':'Registered or public entity name';
   inputs.profession.replaceChildren(new Option('Choose a profession or category',''),...verificationProfessions[inputs.type.value].map(label=>new Option(label,label)));address.hidden=individual;inputs.address.required=!individual;photo.hidden=!individual;selfie.hidden=!individual;
   articleWrap.firstChild.textContent=individual?'Independent article URLs (optional, up to 5)':'Independent article URLs (1–5, one per line)';inputs.articles.required=!individual;
   if(!individual){uploadController?.abort();camera?.close();record=null;selfiePath='';selfieStatus.textContent='Record with your camera. Recording stops automatically after 5 seconds.';retry.hidden=true;}
   if(individual&&showNotice)notice(()=>{close();editProfile();});
  }
  inputs.type.addEventListener('change',()=>setType());setType(false);
  form.onsubmit=async event=>{
   event.preventDefault();if(owner()!==identity||uploadBusy)return;status.hidden=true;
   if(!form.checkValidity()){form.reportValidity();return;}
   let payload;try{payload=verificationFormPayload(Object.fromEntries([...Object.entries(inputs).map(([key,input])=>[key,input.type==='checkbox'?input.checked:input.value]),['owner',identity],['selfie',selfiePath]]));}
   catch(error){status.textContent=error.message;status.hidden=false;return;}
   submit.disabled=true;for(const input of Object.values(inputs))input.disabled=true;
   try{const result=await client.rpc('submit_verification_application_v2',payload);if(result.error)throw result.error;if(version!==generation||owner()!==identity)return;
    const data=result.data;if(!['submitted','resubmitted'].includes(data?.status)){status.textContent=data?.status==='pending'?'You already have an application under review. Please wait for our response.':'Your application could not be submitted. Please check the details and try again.';status.hidden=false;return;}
    const tracking=data.case_number||data.case_id;close();const confirmation=el('dialog','sauti-glass verification-submitted');confirmation.append(el('h2','','Request submitted'),el('p','','We will respond within 14 calendar days by email and in-app notifications. Keep using SautiLink and stay active.'),el('p','',`Application ID: ${tracking}`));confirmation.append(action('Home',()=>{confirmation.close();home();},'primary-action'),action('Okay',()=>confirmation.close()));confirmation.addEventListener('close',()=>confirmation.remove(),{once:true});document.body.append(confirmation);confirmation.showModal();
   }catch(error){if(version===generation){status.hidden=false;status.textContent=verificationApplicationError(error);}}
   finally{submit.disabled=false;for(const input of Object.values(inputs))input.disabled=false;}
  };
  const opened=dialog;opened.addEventListener('close',()=>{if(dialog!==opened)return;generation++;uploadController?.abort();camera?.close();dialog=null;opened.remove();},{once:true});document.body.append(dialog);dialog.showModal();notice(()=>{close();editProfile();});
 }
 return {open,close};
}
