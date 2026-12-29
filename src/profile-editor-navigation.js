/** Keep an unsaved editor local when browser Back is used; do not reload the feed. */
export function createProfileEditorNavigation(browser,onBack){
 let opened=false,closingBack=false;
 const key='sautilinkProfileEditor';
 browser.addEventListener('popstate',event=>{
  if(closingBack){closingBack=false;event.stopImmediatePropagation();return;}
  if(!opened||browser.history.state?.[key])return;
  opened=false;event.stopImmediatePropagation();onBack();
 },true);
 return {
  open(){if(opened)return;opened=true;browser.history.pushState({...browser.history.state,[key]:true},'',browser.location.href);},
  close({back=false}={}){
   if(!opened)return;opened=false;
   if(!browser.history.state?.[key])return;
   if(back){closingBack=true;browser.history.back();}
   else{const state={...browser.history.state};delete state[key];browser.history.replaceState(state,'',browser.location.href);}
  },
 };
}
