export const OFFICIAL_APP_URL = 'https://app.sautilink.com/';
const socialFeatures = new Set(['Messages','Create Story','Rooms']);
let returnPath = '';
export function appOnlyFeatureForPath(value) {
  const path=String(value||'').split(/[?#]/,1)[0];
  if (/^\/(?:app\/)?messages(?:\/|$)/i.test(path)) return 'Messages';
  if (/^\/(?:app\/)?(?:rooms|circles|sautify)(?:\/|$)/i.test(path)) return 'Rooms';
  if (/^\/(?:app\/)?stories\/(?:create|new)\/?$/i.test(path)) return 'Create Story';
  return '';
}
export function rememberAppOnlyReturnPath(path) {
  if (typeof path==='string' && !/[\\\r\n]/.test(path) && /^\/(?:app(?:\/|$)|(?:home|discover|saved|appeals|moderation|notifications|settings|menu|compose|videos)(?:[/?#]|$)|(?:u|post|stories)\/[^/?#]+(?:[/?#]|$))/i.test(path)
    && !appOnlyFeatureForPath(path)) returnPath=path;
}
export function appOnlyReturnPath(){return returnPath||'/home';}

export function openAppOnlyFeature(feature = 'Verification', {onClose} = {}) {
  const previous = document.querySelector('.app-only-notice');
  if (previous?.open) return;
  previous?.remove();
  const dialog = document.createElement('dialog');
  dialog.className = 'sauti-glass app-only-notice';
  dialog.setAttribute('aria-labelledby', 'app-only-title');
  const title = document.createElement('h2'); title.id = 'app-only-title';
  const appOnly=socialFeatures.has(feature);
  title.textContent = appOnly ? 'Available in the app' : `${feature} is available in the app`;
  const message = document.createElement('p');
  message.textContent = feature === 'Verification'
    ? 'Since 28 December 2026, verification applications are available only in the official SautiLink app. You cannot apply on the web.'
    : feature === 'Create Story' ? 'Creating stories is currently available only in the SautiLink app.'
    : appOnly ? `${feature} are currently available only in the SautiLink app.`
    : `${feature} is not available on the web. Open the official SautiLink app to use this feature.`;
  const actions = document.createElement('div'); actions.className = 'app-only-actions';
  const download = document.createElement('a'); download.href = OFFICIAL_APP_URL;
  download.className = 'app-only-download'; download.textContent='Download App';
  const close = document.createElement('button'); close.type = 'button'; close.textContent = appOnly ? 'Back' : 'Close';
  const previousFocus=document.activeElement;
  close.onclick = () => dialog.close(); actions.append(close, download);
  dialog.append(title, message, actions); document.body.append(dialog);
  dialog.addEventListener('close', () => {dialog.remove();if(previousFocus?.isConnected)previousFocus.focus?.({preventScroll:true});onClose?.();}, {once:true}); dialog.showModal();
}

/** Intercept before routing or feature handlers; the originating page stays mounted. */
export function installAppOnlyFeatureGate(doc=document,win=window){
  doc.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0)return;
    const target=event.target.closest?.('a[href],[data-member-view],#profile-message-button,[data-notification-route]');
    if(!target)return;
    let feature='';
    if(target.matches('a[href]')){
      try{const url=new URL(target.href,win.location.origin);if(![win.location.origin,'https://sautilink.com','https://www.sautilink.com'].includes(url.origin))return;feature=appOnlyFeatureForPath(url.pathname);}catch{return;}
    }else if(target.id==='profile-message-button'||target.dataset.memberView==='messages')feature='Messages';
    else if(['circles','rooms'].includes(target.dataset.memberView))feature='Rooms';
    else if(target.dataset.notificationRoute)feature=appOnlyFeatureForPath(target.dataset.notificationRoute);
    if(!feature)return;
    event.preventDefault();event.stopImmediatePropagation();openAppOnlyFeature(feature);
  },true);
  const remember=()=>rememberAppOnlyReturnPath(win.location.pathname+win.location.search+win.location.hash);
  win.addEventListener('sautilink:routechange',remember);
  remember();
}
if(typeof document!=='undefined'&&document.body)installAppOnlyFeatureGate();
