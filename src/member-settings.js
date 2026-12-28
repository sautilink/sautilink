import {profileSummaryCard} from './member-menu.js';
import {memberIcon} from './member61-icons.js';
/** Keep existing preference controls and their save handlers; presentation is shared with Menu. */
export function renderSettingsIdentity(profile,options){
 const root=document.getElementById('settings-surface');if(!root||!profile)return;
 root.querySelector('.settings-profile-card')?.remove();
 const card=profileSummaryCard(profile,options);root.querySelector('.settings-toolbar')?.after(card);
 if(!root.querySelector('.settings-appearance')){
  const section=document.createElement('section');section.className='settings-panel settings-appearance';
  const title=document.createElement('h3');title.className='settings-section-title';title.textContent='Appearance';
  const group=document.createElement('article');group.className='settings-card';
  const row=document.createElement('button');row.type='button';row.className='native-menu-row';
  const name=document.createElement('span');name.textContent='Theme';
  const value=document.createElement('small');const sync=()=>{value.textContent=document.documentElement.dataset.theme==='dark'?'Dark Mode':'Light Mode';};sync();
  row.append(memberIcon('palette'),name,value,memberIcon('chevron-right'));row.onclick=()=>{options.onTheme();sync();};
  group.append(row);section.append(title,group);card.after(section);
 }
 for(const panel of root.querySelectorAll('[data-settings-panel]'))panel.hidden=false;
 root.querySelector('.settings-tabs')?.remove();
}
