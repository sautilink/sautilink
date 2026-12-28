import {memberIcon} from './member61-icons.js';

/** A local glass listbox: the composer and its media never receive a blur overlay. */
export function installComposerPolicyMenu(select){
 if(!select||select.dataset.policyMenu)return;
 select.dataset.policyMenu='true';select.hidden=true;
 const button=document.createElement('button');button.type='button';button.className='native-policy-trigger';
 const label=document.createElement('span');button.append(label,memberIcon('chevron-down'));
 button.setAttribute('aria-label',select.getAttribute('aria-label')||select.closest('label')?.firstChild?.textContent?.trim()||'Choose an option');
 button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');
 const menu=document.createElement('div');menu.className='native-policy-menu';menu.id=`${select.id}-options`;menu.setAttribute('role','listbox');menu.setAttribute('aria-label',button.getAttribute('aria-label'));menu.hidden=true;button.setAttribute('aria-controls',menu.id);
 select.after(button,menu);
 const sync=()=>{label.textContent=select.selectedOptions?.[0]?.textContent||'';button.disabled=select.disabled||select.matches?.(':disabled')===true;if(button.disabled)close();};
 const close=()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');};
 const open=()=>{
  menu.replaceChildren();
  for(const option of select.options){if(option.hidden||(option.parentElement?.tagName==='OPTGROUP'&&option.parentElement.hidden))continue;const choice=document.createElement('button');choice.type='button';choice.setAttribute('role','option');choice.setAttribute('aria-selected',String(option.selected));choice.disabled=option.disabled||option.parentElement?.disabled||button.disabled;const group=option.parentElement?.tagName==='OPTGROUP'?option.parentElement.label:'';choice.append(document.createTextNode(group?`${group}: ${option.textContent}`:option.textContent));if(option.selected)choice.append(memberIcon('check'));choice.onclick=event=>{event.preventDefault();if(choice.disabled||select.disabled||select.matches?.(':disabled'))return;select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));sync();close();button.focus({preventScroll:true});};menu.append(choice);}
  menu.hidden=false;button.setAttribute('aria-expanded','true');const rect=button.closest('label')?.getBoundingClientRect()||button.getBoundingClientRect();const width=Math.min(240,Math.max(168,rect.width));menu.style.width=`${width}px`;menu.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-width-8))}px`;menu.style.top=`${Math.max(8,Math.min(rect.bottom+6,innerHeight-menu.offsetHeight-8))}px`;menu.querySelector('[aria-selected=true]')?.focus({preventScroll:true});
 };
 button.onclick=event=>{event.preventDefault();menu.hidden?open():close();};
 button.onkeydown=event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();open();}};
 menu.onkeydown=event=>{const choices=[...menu.querySelectorAll('button:not(:disabled)')];const index=choices.indexOf(document.activeElement);if(event.key==='Escape'){event.preventDefault();close();button.focus({preventScroll:true});}else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?choices.length-1:(index+(event.key==='ArrowDown'?1:-1)+choices.length)%choices.length;choices[next]?.focus();}else if(event.key==='Tab')close();};
 document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target)&&!button.contains(event.target))close();},{passive:true});
 addEventListener('resize',close);addEventListener('scroll',event=>{if(!menu.contains(event.target))close();},{passive:true,capture:true});
 // Draft restoration sets these properties without dispatching a change event.
 for(const name of ['value','selectedIndex']){const descriptor=Object.getOwnPropertyDescriptor(select,name)||(typeof HTMLSelectElement!=='undefined'?Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,name):null);if(!descriptor?.get||!descriptor.set||descriptor.configurable===false)continue;Object.defineProperty(select,name,{configurable:true,enumerable:descriptor.enumerable,get(){return descriptor.get.call(this);},set(value){descriptor.set.call(this,value);sync();}});}
 select.addEventListener('change',sync);new MutationObserver(sync).observe(select,{attributes:true,attributeFilter:['disabled','selected','label','value','hidden'],childList:true,characterData:true,subtree:true});select.form?.addEventListener('reset',()=>queueMicrotask(sync));select.closest('dialog')?.addEventListener('close',close);sync();
}
