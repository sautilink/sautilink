// Keep mounted feeds in place while dialogs, sheets and floating menus are open.
// Do not fix/reparent the body: doing so moves sticky headers and media viewports.
const candidates = 'dialog,[aria-modal="true"],[role="menu"],[role="listbox"],[popover],#profile-more-popover,.creation-choices,.messages-wa-thread-menu';

export function installOverlayScrollLock(doc = document, win = window) {
  const known = new Set(doc.querySelectorAll(candidates));
  let active = [], saved = null, touch = null;
  const visible = node => node.isConnected && !node.closest('[hidden],dialog:not([open])')
    && (node.tagName !== 'DIALOG' || node.open)
    && (node.tagName !== 'DETAILS' || node.open)
    && (!node.hasAttribute('popover') || node.matches(':popover-open'))
    && node.getClientRects().length > 0 && win.getComputedStyle(node).visibility !== 'hidden';
  const remember = node => {
    if (node.nodeType !== 1) return false;
    const before = known.size;
    if (node.matches(candidates)) known.add(node);
    node.querySelectorAll(candidates).forEach(item => known.add(item));
    return known.size !== before;
  };
  function sync() {
    for (const node of known) if (!node.isConnected) known.delete(node);
    const shown = [...known].filter(visible);
    // Keep opening order even when a persistent dialog sits early in the DOM.
    active = [...active.filter(node => shown.includes(node)), ...shown.filter(node => !active.includes(node))];
    if (active.length && !saved) {
      const root = doc.documentElement;
      saved = {padding: root.style.getPropertyValue('padding-right'), priority: root.style.getPropertyPriority('padding-right')};
      const before = root.clientWidth;
      root.classList.add('sauti-overlay-scroll-locked');
      const gap = root.clientWidth - before;
      if (gap > 0) root.style.setProperty('padding-right', `${parseFloat(win.getComputedStyle(root).paddingRight || 0) + gap}px`);
    } else if (!active.length && saved) {
      doc.documentElement.classList.remove('sauti-overlay-scroll-locked');
      if (saved.padding) doc.documentElement.style.setProperty('padding-right', saved.padding, saved.priority);
      else doc.documentElement.style.removeProperty('padding-right');
      saved = null;
    }
  }
  function canScroll(target, dx, dy) {
    const surface = active.at(-1);
    if (!surface?.contains(target)) return false;
    for (let node = target; node && surface.contains(node); node = node.parentElement) {
      const style = win.getComputedStyle(node);
      if (dy && /auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1
        && (dy < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1)) return true;
      if (dx && /auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1
        && (dx < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth - 1)) return true;
      if (node === surface) break;
    }
    return false;
  }
  const wheel = event => { sync(); if (active.length && !event.ctrlKey && !canScroll(event.target, event.deltaX, event.deltaY)) event.preventDefault(); };
  const start = event => { sync(); touch = event.touches.length === 1 ? {x:event.touches[0].clientX,y:event.touches[0].clientY} : null; };
  const move = event => {
    if (!active.length || !touch || event.touches.length !== 1) return;
    const point = event.touches[0], dx = touch.x - point.clientX, dy = touch.y - point.clientY;
    touch = {x:point.clientX,y:point.clientY};
    // Native sliders keep their drag/seek behaviour; pinch zoom is untouched.
    if (active.at(-1)?.contains(event.target) && event.target.closest('input[type="range"],[role="slider"]')) return;
    if (!canScroll(event.target, dx, dy)) event.preventDefault();
  };
  const observer = new MutationObserver(changes => {
    let relevant = false;
    for (const change of changes) {
      if (change.type === 'childList') {
        for (const node of change.addedNodes) relevant = remember(node) || relevant;
        relevant ||= [...change.removedNodes].some(removed => [...known].some(node => removed === node || removed.contains?.(node)));
      } else if (change.target.matches(candidates)) {known.add(change.target);relevant = true;}
      else if ([...known].some(node => change.target.contains(node))) relevant = true;
    }
    if (relevant) sync();
  });
  observer.observe(doc.body, {subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','aria-modal','popover','class','style']});
  doc.addEventListener('wheel', wheel, {capture:true,passive:false});
  doc.addEventListener('touchstart', start, {capture:true,passive:true});
  doc.addEventListener('touchmove', move, {capture:true,passive:false});
  doc.addEventListener('toggle', sync, true);
  doc.addEventListener('close', sync, true);
  sync();
  return {sync, destroy() {observer.disconnect();doc.removeEventListener('wheel',wheel,true);doc.removeEventListener('touchstart',start,true);doc.removeEventListener('touchmove',move,true);doc.removeEventListener('toggle',sync,true);doc.removeEventListener('close',sync,true);known.clear();sync();}};
}

if (typeof document !== 'undefined' && document.body) installOverlayScrollLock();
