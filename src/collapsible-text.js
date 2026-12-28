export function createCollapsibleText(value,{className='',limit=180,render=(node,text)=>{node.textContent=text;}}={}){
 const full=String(value||'').trim(),paragraph=document.createElement('p');paragraph.className=className;
 const letters=Array.from(full),truncated=letters.length>limit;let preview=truncated?letters.slice(0,limit).join(''):full;
 if(truncated){const space=preview.lastIndexOf(' ');if(space>limit*.65)preview=preview.slice(0,space);preview=preview.trimEnd()+'…';}
 const text=document.createElement('span');text.className='collapsible-text-content';render(text,preview);paragraph.append(text);
 if(truncated){const more=document.createElement('button');more.type='button';more.className='sauti-caption-toggle';more.textContent='...see more';more.setAttribute('aria-expanded','false');let expanded=false;more.onclick=event=>{event.preventDefault();event.stopPropagation();expanded=!expanded;text.replaceChildren();render(text,expanded?full:preview);more.textContent=expanded?'See less':'...see more';more.setAttribute('aria-expanded',String(expanded));};paragraph.append(more);}
 return paragraph;
}
