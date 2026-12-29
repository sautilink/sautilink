import {memberIcon} from './member61-icons.js';

// Presentation only: retain the original fields, draft editor and submit handlers.
export function enhanceNativeComposer(form, {room = false} = {}) {
  if (!form) return;
  const input = form.querySelector(room ? '#circle-sauti-body' : '#conversation-reply-body');
  const send = form.querySelector(room ? '#circle-sauti-submit' : '#conversation-reply-submit');
  const row = form.querySelector(room ? '.circle-sauti-actions' : '.conversation-reply-compose');
  if (!input || !send || !row) return;
  if (send.getAttribute('aria-busy') !== 'true' && !send.querySelector('svg')) {
    send.replaceChildren(memberIcon('send'));
  }
  if (!room) {
    const label = /reply/i.test(input.placeholder) ? 'Post reply' : 'Post comment';
    if(send.getAttribute('aria-label') !== label) send.setAttribute('aria-label', label);
  }
  const sticker = form.querySelector('.sl-sticker-open');
  if (sticker && !sticker.querySelector('svg')) sticker.replaceChildren(memberIcon('sticker-face'));
  if (!room) {
    if(sticker && row.firstElementChild !== sticker) row.prepend(sticker);
    return;
  }
  let field = row.querySelector('.room-compose-field');
  if (!field) { field = document.createElement('div'); field.className = 'room-compose-field'; row.insertBefore(field, send); }
  const editor = form.querySelector('.sl-sticker-draft-editor');
  if (input.parentElement !== field) field.append(input);
  if (editor && editor.parentElement !== field) field.insertBefore(editor, input);
  if (sticker && sticker.parentElement !== field) field.prepend(sticker);
  let tools = field.querySelector('.room-message-options');
  if (!tools) {
    tools = document.createElement('button'); tools.type = 'button'; tools.className = 'room-message-options';
    tools.setAttribute('aria-label','Message options'); tools.setAttribute('aria-expanded','false'); tools.append(memberIcon('settings'));
    const note = document.createElement('p'); note.className = 'room-compose-help'; note.hidden = true;
    note.textContent = 'Up to 500 characters per message. Press Enter to send; Shift + Enter for a new line.';
    tools.onclick = () => { note.hidden = !note.hidden; tools.setAttribute('aria-expanded',String(!note.hidden)); };
    field.append(tools); form.append(note);
  }
}

export function watchNativeCommentComposer(form) {
  if (!form || form.dataset.nativeComposer) return;
  form.dataset.nativeComposer = 'true';
  const sync = () => enhanceNativeComposer(form);
  new MutationObserver(sync).observe(form,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy','placeholder']});
  sync();
}
