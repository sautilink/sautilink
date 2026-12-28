import {memberIcon} from './member61-icons.js';
const element=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
export function profileSummaryCard(profile,{avatar,badge,onOpen,email}={}){
 const card=element('button','settings-profile-card');card.type='button';card.onclick=onOpen;
 const photo=element('span','avatar');avatar(photo,profile);const copy=element('span','profile-summary-copy');const name=element('strong','',profile.display_name||profile.username);
 const mark=profile.is_verified&&badge?.(profile);if(mark)name.append(mark);copy.append(name,element('small','',`@${profile.username}`));if(email)copy.append(element('small','',email));
 card.append(photo,copy,memberIcon('chevron-right'));return card;
}
export function renderNativeMenu(root,profile,{avatar,badge,onProfile,onView,onSection,onVerify,onTheme,onSignOut}={}){
 root.replaceChildren();root.append(profileSummaryCard(profile,{avatar,badge,onOpen:onProfile}));
 const groups=[['Account',[
  ['Settings','settings',()=>onView('settings')],['Verification','id-verified',onVerify],['Privacy','shield-check',()=>onSection('privacy')],
  ['Notifications','notifications',()=>onView('notifications')],['Language','globe-0-2',()=>onSection('language')]]],
  ['Discover',[
   ['Marketplace','store-0-1',()=>document.querySelector('.primary-rail [data-marketplace-preview]')?.click()],
   ['Live','live',()=>document.querySelector('.primary-rail [data-live-preview]')?.click()],['Saved','save',()=>onView('saved')]]],
  ['Preferences', [['Theme','moon-0-1',onTheme]]],
  ['Support', [['Help & Support','help-circle','/help'],['WhatsApp Support · 24/7','chat-circle','https://wa.me/255629145502'],['About SautiLink','information-circle','/about'],['Contact Us','mail-0-1','/contact'],['Report a Problem','flag-0-1','/contact'],['Appeals','sautilink:justice-scale',()=>onView('appeals')]]],
  ['Legal', [['Terms of Service','file-0-1','/terms'],['Privacy Policy','shield-check','/privacy'],['Community Guidelines','shield-check','/community-guidelines'],['Upload Guidelines','upload-0-1','/upload-guidelines']]]];
 for(const [title,items]of groups){root.append(element('h3','menu-native-section-title',title));const card=element('section','menu-native-section');
  for(const [label,icon,run]of items){const row=element(typeof run==='string'?'a':'button','native-menu-row');if(typeof run==='string'){row.href=run;if(run.startsWith('https://')){row.target='_blank';row.rel='noopener noreferrer';}}else{row.type='button';row.onclick=run;}
   row.append(memberIcon(icon),element('span','',label));const value=label==='Theme'?(document.documentElement.dataset.theme==='dark'?'Dark Mode':'Light Mode'):'';if(value)row.append(element('small','',value));row.append(memberIcon('chevron-right'));card.append(row);
  }root.append(card);
 }
 const out=element('button','menu-signout','Sign out');out.type='button';out.onclick=onSignOut;out.prepend(memberIcon('logout-0-1'));root.append(out);
}
