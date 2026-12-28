import { memberIcon } from './member61-icons.js';
const NS = 'http://www.w3.org/2000/svg';
const names = { like: 'heart', heart: 'heart', comments: 'chat-circle', comment: 'chat-circle',
  share: 'paper-plane-tilt', notifications: 'bell', profile: 'user' };

export function createPostActionIcon(action) {
  const svg = memberIcon(action === 'comments' ? 'comment' : action);
  svg.dataset.icon = action;
  if (['heart', 'like', 'save'].includes(action)) {
    const outline = document.createElementNS(NS, 'g'); outline.classList.add('icon-outline');
    outline.append(...svg.childNodes);
    const filled = memberIcon(action, { filled: true });
    const group = document.createElementNS(NS, 'g'); group.classList.add('icon-filled');
    group.setAttribute('fill', 'currentColor');
    group.append(...filled.childNodes); svg.append(outline, group);
  }
  return svg;
}

export function installSocialIcons(root = document) {
  function update(node) {
    const selector = '[data-sauti-action], [data-short-action], [data-profile-activity-action], [data-member-view="notifications"], [data-member-view="profile"]';
    const controls = [...node.querySelectorAll?.(selector) || []];
    if (node.matches?.(selector)) controls.unshift(node);
    for (const button of controls) {
      const action = button.dataset.sautiAction || button.dataset.shortAction || button.dataset.profileActivityAction || button.dataset.memberView;
      if (!names[action] && !['repost', 'save'].includes(action)) continue;
      const host = button.querySelector('.sauti-short-action-icon') || button;
      const old = host.querySelector('svg');
      if (old?.classList.contains('sauti-canonical-icon') && (!['like','save'].includes(action) || old.querySelector('.icon-filled'))) continue;
      const icon = createPostActionIcon(action); if (old) old.replaceWith(icon); else host.prepend(icon);
    }
  }
  update(root);
  new MutationObserver(changes => {
    for (const change of changes) for (const node of change.addedNodes) if (node.nodeType === 1) update(node);
  }).observe(root.body, { childList: true, subtree: true });
  root.addEventListener('click', event => {
    const icon = event.target.closest?.('[data-sauti-action], [data-short-action], [data-profile-activity-action]')?.querySelector('.sauti-canonical-icon');
    if (!icon || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    icon.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.13)' }, { transform: 'scale(1)' }],
      { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }, { passive: true });
}
