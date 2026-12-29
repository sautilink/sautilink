import {installNativeDmComposer,openNativeNewMessage,messageInboxRowHidden} from './native-messages-presentation.js';
import {memberIcon} from './member61-icons.js';
const messagesSurface = document.getElementById('messages-surface');
let messagesWhatsAppUiInitialized = false;
let messagesReturnView = 'stream';
const MESSAGE_WALLPAPERS = Object.freeze([
  ['classic', 'Classic'], ['linen', 'Linen'], ['sage', 'Sage'], ['sky', 'Sky'],
  ['lavender', 'Lavender'], ['blush', 'Blush'], ['sand', 'Sand'], ['slate', 'Slate'],
  ['midnight', 'Midnight'], ['ocean', 'Ocean'], ['sunset', 'Sunset'], ['dots', 'Dots'],
  ['custom', 'Custom color'],
]);
const MESSAGE_BUBBLES = Object.freeze([
  ['classic', 'Classic'], ['rounded', 'Rounded'], ['compact', 'Compact'],
  ['square', 'Square'], ['outline', 'Outline'],
]);
const MESSAGE_APPEARANCE_PREFIX = 'sautilink.messages.appearance.v1.';
const MESSAGE_APPEARANCE_DEFAULT = Object.freeze({ wallpaper: 'classic', bubble: 'classic', color: '#e9e5df', bubbleColor:'blue', compact:false });
let messagesAppearanceAccount = '';
let messagesAppearance = { ...MESSAGE_APPEARANCE_DEFAULT };
let messagesAppearanceDialog = null;

function messagesAppearanceKey() {
  const account = String(window.__sautilinkMessagesUserId?.() || '');
  return account ? `${MESSAGE_APPEARANCE_PREFIX}${account}` : '';
}

function normalizeMessagesAppearance(value) {
  return {
    wallpaper: MESSAGE_WALLPAPERS.some(([id]) => id === value?.wallpaper) ? value.wallpaper : 'classic',
    bubble: MESSAGE_BUBBLES.some(([id]) => id === value?.bubble) ? value.bubble : 'classic',
    bubbleColor:['blue','teal','neutral'].includes(value?.bubbleColor)?value.bubbleColor:'blue',compact:value?.compact===true,
    color: /^#[0-9a-fA-F]{6}$/.test(value?.color || '') ? value.color : MESSAGE_APPEARANCE_DEFAULT.color,
  };
}

function syncMessagesAppearanceControls() {
  if (!messagesAppearanceDialog) return;
  messagesAppearanceDialog.querySelectorAll('[data-message-wallpaper]').forEach((button) => {
    const selected = button.dataset.messageWallpaper === messagesAppearance.wallpaper;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('is-selected', selected);
  });
  messagesAppearanceDialog.querySelectorAll('[data-message-bubble]').forEach((button) => {
    const selected = button.dataset.messageBubble === messagesAppearance.bubble;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('is-selected', selected);
  });
  for(const button of messagesAppearanceDialog.querySelectorAll('[data-message-bubble-color]'))button.setAttribute('aria-pressed',String(button.dataset.messageBubbleColor===messagesAppearance.bubbleColor));
  const compact=messagesAppearanceDialog.querySelector('#messages-compact');if(compact)compact.checked=messagesAppearance.compact;
  const colorInput = messagesAppearanceDialog.querySelector('#messages-custom-color');
  if (colorInput && colorInput.value !== messagesAppearance.color) colorInput.value = messagesAppearance.color;
  const preview = messagesAppearanceDialog.querySelector('.messages-appearance-preview');
  if (preview) {
    preview.dataset.messagesWallpaper = messagesAppearance.wallpaper;
    preview.dataset.messagesBubbles = messagesAppearance.bubble;
    preview.style.setProperty('--messages-custom-color', messagesAppearance.color);
  }
}

function applyMessagesAppearance() {
  if (!messagesSurface) return;
  messagesSurface.dataset.messagesWallpaper = messagesAppearance.wallpaper;
  messagesSurface.dataset.messagesBubbles = messagesAppearance.bubble;
  messagesSurface.dataset.messagesBubbleColor=messagesAppearance.bubbleColor;messagesSurface.dataset.messagesCompact=String(messagesAppearance.compact);
  messagesSurface.style.setProperty('--messages-custom-color', messagesAppearance.color);
  syncMessagesAppearanceControls();
}

function loadMessagesAppearance() {
  const key = messagesAppearanceKey();
  if (key !== messagesAppearanceAccount) {
    messagesAppearanceAccount = key;
    let saved = null;
    try { saved = key ? JSON.parse(window.localStorage.getItem(key) || 'null') : null; } catch { /* Browser storage may be unavailable. */ }
    messagesAppearance = normalizeMessagesAppearance(saved);
  }
  applyMessagesAppearance();
}

function saveMessagesAppearance() {
  applyMessagesAppearance();
  const key = messagesAppearanceKey();
  if (!key) return;
  try { window.localStorage.setItem(key, JSON.stringify(messagesAppearance)); } catch { /* Keep the current view usable. */ }
}

function ensureMessagesWhatsAppStyles() {
  const styles = [
    ['data-messages-whatsapp-style', '/app/assets/messages-whatsapp.css?v=20261009-appearance1'],
    ['data-messages-composer-style', '/app/assets/messages-composer.css?v=20260914-messagesui1'],
    ['data-messages-header-polish-style', '/app/assets/messages-header-polish.css?v=20261009-appearance1'],
    ['data-messages-appearance-style', '/app/assets/messages-appearance.css?v=20261009-appearance1'],
  ];

  for (const [attribute, href] of styles) {
    if (document.querySelector(`link[${attribute}]`)) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute(attribute, 'true');
    document.head.append(link);
  }
}

function currentMemberView() {
  const active = document.querySelector('.app-nav [data-member-view].active')
    || document.querySelector('.mobile-nav [data-member-view].active')
    || document.querySelector('[data-member-view][aria-current="page"]');
  return active?.dataset?.memberView || '';
}

function rememberMessagesOrigin(view = currentMemberView()) {
  if (view && view !== 'messages') messagesReturnView = view;
}

function captureMessagesNavigationOrigin(event) {
  const clicked = event.target instanceof Element ? event.target : null;
  if (!clicked) return;

  if (clicked.closest('#profile-message-button')) {
    rememberMessagesOrigin('profile');
    return;
  }

  const target = clicked.closest('[data-member-view]');
  if (!target) return;
  const nextView = target.dataset.memberView || '';
  if (nextView === 'messages') rememberMessagesOrigin();
  else if (nextView) rememberMessagesOrigin(nextView);
}

document.addEventListener('click', captureMessagesNavigationOrigin, true);
rememberMessagesOrigin();

function returnFromMessages() {
  const preferred = document.querySelector(`.app-nav [data-member-view="${messagesReturnView}"]`)
    || document.querySelector(`.mobile-nav [data-member-view="${messagesReturnView}"]`)
    || document.querySelector('.app-nav [data-member-view="stream"]')
    || document.querySelector('.mobile-nav [data-member-view="stream"]');
  if (preferred instanceof HTMLButtonElement && !preferred.disabled) preferred.click();
}

function createMessagesBackButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'messages-wa-app-back';
  button.setAttribute('aria-label', 'Back to previous section');
  button.title = 'Back';

  const chevron = document.createElement('span');
  chevron.className = 'messages-wa-app-back-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.append(memberIcon('arrow-left-0-2'));

  const label = document.createElement('span');
  label.className = 'messages-wa-app-back-label';
  label.textContent = 'Back';

  button.append(chevron, label);
  button.addEventListener('click', returnFromMessages);
  return button;
}

function createMessagesPlaceholder() {
  const placeholder = document.createElement('section');
  placeholder.className = 'messages-wa-placeholder';
  placeholder.setAttribute('aria-label', 'Choose a conversation');

  const mark = document.createElement('span');
  mark.className = 'messages-wa-placeholder-mark';
  mark.setAttribute('aria-hidden', 'true');

  const title = document.createElement('h3');
  title.textContent = 'SautiLink Messages';

  const copy = document.createElement('p');
  copy.textContent = 'Select a conversation to start messaging privately.';

  const privacy = document.createElement('small');
  privacy.textContent = 'Messages are private to conversation participants and are not end-to-end encrypted.';

  placeholder.append(mark, title, copy, privacy);
  return placeholder;
}

function createMessagesAppearanceDialog() {
  if (messagesAppearanceDialog) return messagesAppearanceDialog;
  const dialog = document.createElement('dialog');
  dialog.className = 'messages-appearance-dialog';
  dialog.setAttribute('aria-labelledby', 'messages-appearance-title');

  const header = document.createElement('header');
  const heading = document.createElement('h2');
  heading.id = 'messages-appearance-title';
  heading.textContent = 'Chat settings';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'messages-appearance-close';
  close.setAttribute('aria-label', 'Close chat appearance');
  close.replaceChildren(memberIcon('arrow-left-0-2'));
  close.addEventListener('click', () => dialog.close());
  header.append(close, heading);

  const description = document.createElement('p');
  description.className = 'messages-appearance-description';
  description.textContent = 'Chat wallpapers and outgoing bubble colours are saved on this device.';

  const wallpaperSection = document.createElement('fieldset');
  wallpaperSection.className = 'messages-appearance-section';
  const wallpaperLegend = document.createElement('legend');
  wallpaperLegend.textContent = 'Wallpaper';
  const wallpaperGrid = document.createElement('div');
  wallpaperGrid.className = 'messages-wallpaper-grid';
  for (const [id] of MESSAGE_WALLPAPERS.filter(([key])=>['classic','linen','sky','midnight'].includes(key))) {
    const label={classic:'Auto',linen:'Warm',sky:'Blue',midnight:'Dark'}[id];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'messages-wallpaper-option';
    button.dataset.messageWallpaper = id;
    button.setAttribute('aria-pressed', 'false');
    const caption = document.createElement('span');
    caption.textContent = label;
    button.append(caption);
    button.addEventListener('click', () => {
      messagesAppearance = { ...messagesAppearance, wallpaper: id };
      saveMessagesAppearance();
    });
    wallpaperGrid.append(button);
  }
  wallpaperSection.append(wallpaperLegend, wallpaperGrid);

  const bubbleSection=document.createElement('fieldset');bubbleSection.className='messages-appearance-section';
  const bubbleLegend=document.createElement('legend');bubbleLegend.textContent='Chat bubble';
  const bubbleGrid=document.createElement('div');bubbleGrid.className='messages-bubble-grid';
  for(const [id,label] of [['blue','Blue'],['teal','Teal'],['neutral','Neutral']]){
    const button=document.createElement('button');button.type='button';button.dataset.messageBubbleColor=id;button.textContent=label;
    button.onclick=()=>{messagesAppearance={...messagesAppearance,bubbleColor:id};saveMessagesAppearance();};bubbleGrid.append(button);
  }
  const compactLabel=document.createElement('label');compactLabel.className='messages-compact-row';
  const compact=document.createElement('input');compact.type='checkbox';compact.id='messages-compact';compact.checked=messagesAppearance.compact;
  compact.onchange=()=>{messagesAppearance={...messagesAppearance,compact:compact.checked};saveMessagesAppearance();};
  const compactText=document.createElement('span');compactText.textContent='Compact conversations';const compactHint=document.createElement('small');compactHint.textContent='Reduce spacing between message bubbles';compactText.append(compactHint);compactLabel.append(compactText,compact);
  bubbleSection.append(bubbleLegend,bubbleGrid,compactLabel);
  const privacy=document.createElement('button');privacy.type='button';privacy.className='messages-privacy-settings';privacy.textContent='Privacy and safety';privacy.onclick=()=>{dialog.close();window.SautiLinkPostMedia?.navigate('/settings');};
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'messages-appearance-reset';
  reset.textContent = 'Restore defaults';
  reset.addEventListener('click', () => {
    messagesAppearance = { ...MESSAGE_APPEARANCE_DEFAULT };
    saveMessagesAppearance();
  });
  const appearanceTitle=document.createElement('h3');appearanceTitle.className='messages-appearance-heading';appearanceTitle.textContent='Appearance';
  dialog.append(header, appearanceTitle, description, wallpaperSection, bubbleSection, privacy, reset);
  messagesSurface.append(dialog);
  messagesAppearanceDialog = dialog;
  syncMessagesAppearanceControls();
  return dialog;
}

function openMessagesAppearance() {
  loadMessagesAppearance();
  const dialog = createMessagesAppearanceDialog();
  if (!dialog.open) dialog.show();
}

function navigateFromMessagesMenu(view) {
  const button = document.querySelector(`.mobile-nav [data-member-view="${view}"]`)
    || document.querySelector(`.app-nav [data-member-view="${view}"]`);
  button?.click();
}

function configureMessagesTitle(toolbar) {
  const toolbarTitle = toolbar?.querySelector('h2');
  if (!toolbarTitle) return;

  toolbarTitle.textContent = 'Chats';
  const titleRow = toolbarTitle.parentElement;
  if (!titleRow) return;
  titleRow.classList.add('messages-wa-title-row');
  titleRow.querySelector('.messages-wa-brand-logo')?.remove();
}

function messageUnreadCount() {
  const badgeCounts = Array.from(document.querySelectorAll('[data-message-badge]'), (badge) => {
    const count = Number.parseInt(String(badge.textContent || '').trim(), 10);
    return Number.isFinite(count) ? count : 0;
  });
  const inboxUnread = document.querySelectorAll('#messages-inbox-list .message-inbox-item.unread').length;
  return Math.max(inboxUnread, ...badgeCounts, 0);
}

function syncThreadBackUnreadCount(back) {
  if (!back) return;
  const count = messageUnreadCount();
  const countNode = back.querySelector('.message-thread-back-count');
  if (!countNode) return;
  countNode.textContent = count > 99 ? '99+' : String(count);
  countNode.hidden = count < 1;
  back.setAttribute('aria-label', count > 0
    ? `Back to chats, ${count} unread message${count === 1 ? '' : 's'}`
    : 'Back to chats');
}

function configureThreadBackButton(back) {
  if (!back) return;

  const chevron = document.createElement('span');
  chevron.className = 'message-thread-back-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.append(memberIcon('arrow-left-0-2'));

  const count = document.createElement('span');
  count.className = 'message-thread-back-count';
  count.hidden = true;

  back.replaceChildren(chevron, count);
  back.title = 'Back to chats';
  syncThreadBackUnreadCount(back);

  document.querySelectorAll('[data-message-badge]').forEach((badge) => {
    new MutationObserver(() => syncThreadBackUnreadCount(back)).observe(badge, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

  const list = document.getElementById('messages-inbox-list');
  if (list) {
    new MutationObserver(() => syncThreadBackUnreadCount(back)).observe(list, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ['class'],
    });
  }
}

function createInboxEndNote(inbox) {
  const list = document.getElementById('messages-inbox-list');
  if (!inbox || !list || inbox.querySelector('.messages-wa-list-end')) return;

  const note = document.createElement('div');
  note.className = 'messages-wa-list-end';
  note.hidden = true;

  const label = document.createElement('span');
  label.textContent = 'No more chats';

  const copy = document.createElement('small');
  copy.textContent = "You're all caught up.";

  note.append(label, copy);
  inbox.append(note);

  const sync = () => {
    note.hidden = !list.querySelector('.message-inbox-item');
  };
  new MutationObserver(sync).observe(list, { childList: true });
  sync();
}

function configureMessageSendButton(send) {
  if (!send) return;
  send.dataset.messagesBrand = 'sautilink';
  send.setAttribute('aria-label', 'Send message');send.title = 'Send message';
  send.replaceChildren(memberIcon('send-up'));send.dataset.nativeGlyph='up';
}

function createConversationMenu(controls) {
  if (!controls || controls.closest('.messages-wa-thread-menu')) return;

  const menu = document.createElement('details');
  menu.className = 'messages-wa-thread-menu';

  const summary = document.createElement('summary');
  summary.setAttribute('aria-label', 'Conversation options');
  summary.title = 'Conversation options';
  summary.append(memberIcon('more'));

  const appearanceButton = document.createElement('button');
  appearanceButton.type = 'button';
  appearanceButton.className = 'secondary-action';
  appearanceButton.textContent = 'Chat theme';
  appearanceButton.addEventListener('click', openMessagesAppearance);
  controls.prepend(appearanceButton);
  menu.append(summary, controls);
  controls.addEventListener('click', (event) => {
    if (event.target.closest('button')) menu.open = false;
  });

  const header = document.querySelector('#message-thread .message-thread-header');
  if(header){
    for(const [label,icon] of [['Audio call','phone'],['Video call','video']]){
      const button=document.createElement('button');button.type='button';button.className='native-dm-call';button.setAttribute('aria-label',label);button.append(memberIcon(icon));
      button.onclick=()=>{let notice=messagesSurface.querySelector('.native-dm-notice');if(!notice){notice=document.createElement('p');notice.className='native-dm-notice';notice.setAttribute('role','status');messagesSurface.append(notice);}notice.textContent=label+'s are rolling out soon.';setTimeout(()=>notice.remove(),3500);};header.append(button);
    }
    header.append(menu);
    const privacy=document.createElement('button');privacy.type='button';privacy.textContent='Privacy and safety';privacy.onclick=()=>{
      const dialog=document.createElement('dialog');dialog.className='sauti-glass native-dm-privacy';dialog.setAttribute('aria-label','Privacy and safety');
      const title=document.createElement('h2');title.textContent='Privacy and safety';const copy=document.createElement('p');copy.textContent=document.getElementById('message-safety-note')?.textContent||'Private messages are not end-to-end encrypted.';
      const close=document.createElement('button');close.type='button';close.textContent='Okay';close.onclick=()=>dialog.close();dialog.append(title,copy,close);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
    };controls.append(privacy);
  }
}

function buildMessagesWhatsAppShell() {
  if (!messagesSurface || messagesWhatsAppUiInitialized) return;
  messagesWhatsAppUiInitialized = true;
  ensureMessagesWhatsAppStyles();
  messagesSurface.classList.add('messages-whatsapp-ui');
  messagesSurface.dataset.messagesUi = 'sautilink-reference-refresh';
  loadMessagesAppearance();

  const toolbar = messagesSurface.querySelector('.messages-toolbar');
  const newForm = document.getElementById('message-new-form');
  const search = messagesSurface.querySelector('.messages-search');
  const loading = document.getElementById('messages-loading');
  const error = document.getElementById('messages-error');
  const inbox = document.getElementById('messages-inbox');
  const thread = document.getElementById('message-thread');

  if (!toolbar || !newForm || !search || !inbox || !thread) return;

  const shell = document.createElement('div');
  shell.className = 'messages-wa-shell';

  const sidebar = document.createElement('aside');
  sidebar.className = 'messages-wa-sidebar';
  sidebar.setAttribute('aria-label', 'Messages');

  const stage = document.createElement('section');
  stage.className = 'messages-wa-stage';
  stage.setAttribute('aria-label', 'Conversation');

  configureMessagesTitle(toolbar);
  if (!toolbar.querySelector('.messages-wa-app-back')) toolbar.prepend(createMessagesBackButton());

  newForm.hidden = true;
  newForm.setAttribute('aria-hidden', 'true');

  const searchInput = document.getElementById('messages-search');
  if (searchInput) searchInput.placeholder = 'Search conversations';
  search.prepend(memberIcon('search'));
  search.setAttribute('aria-label', 'Search conversations');
  searchInput?.setAttribute('aria-label', 'Search conversations');

  const toolbarActions = document.createElement('div');
  toolbarActions.className = 'messages-wa-toolbar-actions';
  const appearance=document.createElement('button');appearance.type='button';appearance.className='member-icon-button';appearance.setAttribute('aria-label','Chat settings');appearance.append(memberIcon('settings'));appearance.onclick=openMessagesAppearance;
  const compose=document.createElement('button');compose.type='button';compose.className='member-icon-button';compose.setAttribute('aria-label','New chat');compose.append(memberIcon('edit'));
  compose.onclick=()=>openNativeNewMessage({surface:messagesSurface,sidebar,inbox,search,thread,filters:sidebar.querySelector('.native-chat-filters')});
  toolbarActions.append(appearance,compose);
  toolbar.append(toolbarActions);

  sidebar.append(toolbar, newForm, search);
  const filters=document.createElement('div');filters.className='native-chat-filters native-filter-bar';filters.setAttribute('role','tablist');filters.setAttribute('aria-label','Chats');let selected='all';
  const applyFilter=()=>{for(const row of document.querySelectorAll('#messages-inbox-list .message-inbox-item')){
    const hidden=messageInboxRowHidden({query:searchInput?.value,searchText:row.dataset.messageSearch,unreadOnly:selected==='unread',unread:row.classList.contains('unread'),accountResult:Boolean(row.dataset.messageAccountId)});
    if(row.hidden!==hidden)row.hidden=hidden;
  }};
  searchInput?.addEventListener('input',()=>queueMicrotask(applyFilter));
  for(const [key,label]of [['all','All'],['unread','Unread']]){const button=document.createElement('button');button.type='button';button.setAttribute('role','tab');button.setAttribute('aria-selected',String(key===selected));button.textContent=label;button.onclick=()=>{selected=key;for(const b of filters.children)b.setAttribute('aria-selected',String(b===button));applyFilter();};filters.append(button);}sidebar.append(filters);
  new MutationObserver(applyFilter).observe(document.getElementById('messages-inbox-list'),{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  if (loading) sidebar.append(loading);
  if (error) sidebar.append(error);
  sidebar.append(inbox);
  createInboxEndNote(inbox);

  stage.append(createMessagesPlaceholder(), thread);
  shell.append(sidebar, stage);
  messagesSurface.append(shell);

  configureThreadBackButton(document.getElementById('message-thread-back'));

  const messageBody = document.getElementById('message-body');
  if (messageBody) {
    messageBody.rows = 1;
    messageBody.placeholder = 'Message';
  }

  configureMessageSendButton(document.getElementById('message-send'));
  createConversationMenu(messagesSurface.querySelector('.message-thread-controls'));
  installNativeDmComposer(document.getElementById('message-composer'));
}

function startMessagesWhatsAppUiWhenVisible() {
  if (!messagesSurface) return;
  // Prepare the inert shell while hidden; opening Messages only reveals it.
  buildMessagesWhatsAppShell();
}

let messagesViewportFrame = 0;
function resizeMessagesComposer() {
  const body = document.getElementById('message-body');
  if (!body || messagesSurface?.hidden) return;
  body.style.height = 'auto';
  const cssMaximum = Number.parseFloat(getComputedStyle(body).maxHeight);
  const maximum = Math.max(44, Math.min(144, Number.isFinite(cssMaximum) ? cssMaximum : 144));
  body.style.height = `${Math.min(maximum, Math.max(44, body.scrollHeight))}px`;
  body.style.overflowY = body.scrollHeight > body.clientHeight ? 'auto' : 'hidden';
}

function updateMessagesViewport() {
  messagesViewportFrame = 0;
  if (!messagesSurface || messagesSurface.hidden) return;
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop || 0;
  const height = viewport?.height || window.innerHeight;
  const bottom = top + height;
  const surfaceTop = Math.max(top, messagesSurface.getBoundingClientRect().top);
  const navigation = document.querySelector('.mobile-nav');
  const navBounds = navigation?.getBoundingClientRect();
  const navVisible = navBounds && navBounds.height > 0 && navBounds.width > 0;
  const navigationOverlap = navVisible ? Math.max(0, bottom - Math.max(surfaceTop, navBounds.top)) : 0;
  messagesSurface.style.setProperty('--messages-viewport-height', `${height}px`);
  messagesSurface.style.setProperty('--messages-viewport-top', `${top}px`);
  messagesSurface.style.setProperty('--messages-shell-height', `${Math.max(0, bottom - surfaceTop - navigationOverlap)}px`);
  resizeMessagesComposer();
}

function scheduleMessagesViewport() {
  if (messagesViewportFrame) return;
  messagesViewportFrame = requestAnimationFrame(updateMessagesViewport);
}

window.addEventListener('resize', scheduleMessagesViewport, { passive: true });
window.visualViewport?.addEventListener('resize', scheduleMessagesViewport, { passive: true });
window.visualViewport?.addEventListener('scroll', scheduleMessagesViewport, { passive: true });
document.getElementById('message-body')?.addEventListener('input', resizeMessagesComposer);
document.getElementById('message-composer')?.addEventListener('submit', () => {
  // The existing sender clears the field asynchronously; its state observer below
  // also resizes it after delivery or attachment completion.
  scheduleMessagesViewport();
});
const messagesSendControl = document.getElementById('message-send');
if (messagesSendControl) {
  new MutationObserver(scheduleMessagesViewport).observe(messagesSendControl, {
    attributes: true, attributeFilter: ['disabled', 'aria-busy'],
  });
}

if (messagesSurface) {
  new MutationObserver(() => {
    if (messagesSurface.hidden) {
      rememberMessagesOrigin();
      if (messagesAppearanceDialog?.open) messagesAppearanceDialog.close();
    } else {
      loadMessagesAppearance();
      scheduleMessagesViewport();
    }
  }).observe(messagesSurface, {
    attributes: true,
    attributeFilter: ['hidden'],
  });
}

window.addEventListener('storage', (event) => {
  if (event.key !== messagesAppearanceKey()) return;
  messagesAppearanceAccount = '';
  loadMessagesAppearance();
});

startMessagesWhatsAppUiWhenVisible();
scheduleMessagesViewport();
