import {memberIcon} from './member61-icons.js';

export const DESKTOP_WORKSPACE_QUERY = '(min-width: 1100px)';

/** Desktop presentation only. Reuses mounted navigation, feeds and media controllers. */
export function installDesktopWorkspace({navigate,openComposer,doc=document,win=window}={}) {
 const navigation=doc.querySelector('.mobile-nav');
 if(!navigation||doc.querySelector('.desktop-workspace-header'))return;
 const node=(tag,cls,text='')=>{const el=doc.createElement(tag);el.className=cls;el.textContent=text;return el;};
 const button=(label,icon,run)=>{const el=node('button','desktop-rail-action');el.type='button';el.setAttribute('aria-label',label);el.title=label;el.append(memberIcon(icon));el.onclick=run;return el;};
 const header=node('header','desktop-workspace-header');
 const brand=doc.querySelector('.desktop-brand')?.cloneNode(true);
 if(brand){brand.className='app-brand desktop-workspace-brand';header.append(brand);}
 const search=node('form','desktop-workspace-search');search.setAttribute('role','search');
 const input=node('input','');input.type='search';input.name='q';input.placeholder='Search SautiLink';input.setAttribute('aria-label','Search SautiLink');input.maxLength=160;
 const submit=button('Search','search',null);submit.type='submit';search.append(input,submit);
 search.onsubmit=event=>{event.preventDefault();navigate('/discover'+(input.value.trim()?'?q='+encodeURIComponent(input.value.trim()):''));};
 header.append(search);
 const menu=node('aside','desktop-workspace-menu');menu.setAttribute('aria-label','Desktop menu');menu.append(node('h2','','Menu'));
 const links=node('nav','');links.setAttribute('aria-label','SautiLink information');
 const row=(label,icon,href)=>{const link=node('a','desktop-menu-link');link.href=href;link.append(node('span','',label),memberIcon(icon));links.append(link);return link;};
 const trending=node('button','desktop-menu-link');trending.type='button';trending.append(node('span','','Trending'),memberIcon('analytics-0-1'));links.append(trending);
 trending.onclick=event=>{event.preventDefault();navigate('/home');doc.querySelector('[data-home-feed-tab="trending"]')?.click();};
 row('Settings','settings','/settings');row('Privacy','shield-check','/privacy');row('Support','help-circle','/help');row('About Us','information-circle','/about');row('Terms','file-0-1','/terms');
 const all=row('All options','menu','/menu');all.classList.add('desktop-menu-all');
 menu.append(links);
 const saved=button('Saved','save',()=>navigate('/saved'));saved.classList.add('desktop-navigation-extra');
 const compose=button('Create Post','add-0-1',openComposer);compose.classList.add('desktop-navigation-extra','desktop-create-post');
 navigation.append(saved,compose);doc.body.append(header,menu);
 // Layout changes do not unmount a post, re-fetch a feed or replace a player.
 const media=win.matchMedia(DESKTOP_WORKSPACE_QUERY);
 const change=()=>{doc.documentElement.classList.toggle('member-desktop',media.matches);win.dispatchEvent(new Event('sautilink:routechange'));};
 media.addEventListener('change',change);change();
 return {destroy(){media.removeEventListener('change',change);header.remove();menu.remove();saved.remove();compose.remove();doc.documentElement.classList.remove('member-desktop');win.dispatchEvent(new Event('sautilink:routechange'));}};
}
