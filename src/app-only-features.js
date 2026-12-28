import {memberIcon} from './member61-icons.js';

export const OFFICIAL_APP_URL = 'https://app.sautilink.com/';
export function openAppOnlyFeature(feature = 'Verification') {
  const previous = document.querySelector('.app-only-notice');
  if (previous?.open) return;
  previous?.remove();
  const dialog = document.createElement('dialog');
  dialog.className = 'sauti-glass app-only-notice';
  dialog.setAttribute('aria-labelledby', 'app-only-title');
  const title = document.createElement('h2'); title.id = 'app-only-title';
  title.textContent = `${feature} is available in the app`;
  const message = document.createElement('p');
  message.textContent = feature === 'Verification'
    ? 'Since 28 December 2026, verification applications are available only in the official SautiLink app. You cannot apply on the web.'
    : `${feature} is not available on the web. Open the official SautiLink app to use this feature.`;
  const actions = document.createElement('div'); actions.className = 'app-only-actions';
  const download = document.createElement('a'); download.href = OFFICIAL_APP_URL;
  download.className = 'app-only-download'; download.append(memberIcon('download'), document.createTextNode('Download App'));
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close';
  close.onclick = () => dialog.close(); actions.append(close, download);
  dialog.append(title, message, actions); document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), {once:true}); dialog.showModal();
}
