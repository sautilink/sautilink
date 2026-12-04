const bursts = new WeakMap();
export function showLikeFeedback(host) {
  if (!host) return;
  const count = (bursts.get(host) || 0) + 1; bursts.set(host, count);
  const feedback = document.createElement('span'); feedback.className = 'sauti-double-tap-heart member57-heart';
  feedback.setAttribute('aria-hidden', 'true');
  feedback.style.setProperty('--heart-tilt', `${[-10, 8, -4, 12][count % 4]}deg`);
  feedback.style.setProperty('--heart-drift', `${[-22, 18, 8, -12][count % 4]}px`);
  feedback.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 21 3.4 12.7C-2 7.2 5.5-.4 12 6.1 18.5-.4 26 7.2 20.6 12.7Z"/></svg>';
  for (const old of [...host.querySelectorAll(':scope > .member57-heart')].slice(0, -2)) old.remove();
  host.append(feedback); window.setTimeout(() => feedback.remove(), 1000);
}

export function installShortLikeFeedback(track, sourceCardForPost) {
  let down = null, previous = null;
  track.addEventListener('pointerdown', event => {
    if (event.isPrimary === false || event.target.closest('button,a,[role="slider"],.sauti-video-chrome')) return;
    const slide = event.target.closest('.sauti-short-video-slide.active');
    down = slide ? { slide, x: event.clientX, y: event.clientY } : null;
  }, true);
  track.addEventListener('pointerup', event => {
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 12) { down = previous = null; return; }
    const time = Date.now(), slide = down.slide; down = null;
    if (previous?.slide === slide && time - previous.time < 320) {
      previous = null; event.preventDefault(); event.stopImmediatePropagation();
      const card = sourceCardForPost(slide.dataset.postId);
      const button = card?.querySelector('[data-sauti-action="like"], [data-profile-activity-action="like"]');
      if (!button || button.disabled) return;
      showLikeFeedback(slide.querySelector('.sauti-short-video-frame'));
      if (button.dataset.active !== 'true') button.click();
    } else previous = { slide, time };
  }, true);
  track.addEventListener('pointercancel', () => { down = previous = null; }, true);
}
