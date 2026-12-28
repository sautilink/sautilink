// Keep the presentation change independent of media authorization and routing.
export function transferVideoPosition(source, destination) {
  if (!source || !destination || source === destination || !Number.isFinite(source.currentTime)) return;
  const position = globalThis.window?.SautiLinkStreamPlayback?.position?.(source) ?? source.currentTime;
  globalThis.window?.SautiLinkStreamPlayback?.setPosition?.(destination,position);
  destination.muted = source.muted; destination.volume = source.volume;
  destination.playbackRate = source.playbackRate;
  const apply = () => {
    try { destination.currentTime = Math.min(position, Number.isFinite(destination.duration)
      ? Math.max(0, destination.duration - .03) : position); } catch { /* Metadata may still be pending. */ }
  };
  if (destination.readyState >= 1) apply();
  else destination.addEventListener('loadedmetadata', apply, { once: true });
}

export function installShortOptions(root, { sourceCardForPost, leave, navigate }) {
  const trigger = root.querySelector('.sauti-short-more');
  if (!trigger) return;
  const sheet = document.createElement('dialog'); sheet.className = 'short-options';
  sheet.setAttribute('aria-label', 'Video options');
  const body = document.createElement('div'); body.className = 'short-options-body'; sheet.append(body);
  document.body.append(sheet);
  let returnVideo = null, resume = false;
  const close = () => sheet.close();
  const choice = (label, action, { disabled = false } = {}) => {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    button.disabled = disabled; button.addEventListener('click', action); body.append(button); return button;
  };
  trigger.addEventListener('click', () => {
    const slide = root.querySelector('.sauti-short-video-slide.active');
    const video = slide?.querySelector('video'); if (!video) return;
    const card = sourceCardForPost(slide.dataset.postId);
    returnVideo = video; resume = !video.paused; video.pause(); body.replaceChildren();
    const rates = document.createElement('div'); rates.className = 'short-options-rates';
    rates.setAttribute('role', 'group'); rates.setAttribute('aria-label', 'Playback speed'); body.append(rates);
    for (const value of [.5, 1, 1.25, 1.5, 2]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = `${value}x`;
      button.setAttribute('aria-pressed', String(Math.abs(video.playbackRate - value) < .01));
      button.addEventListener('click', () => { video.playbackRate = value; close(); }); rates.append(button);
    }
    const quality = document.createElement('label'); quality.className = 'short-options-quality';
    quality.append(document.createTextNode('Quality'));
    const select = document.createElement('select'); select.setAttribute('aria-label', 'Video quality');
    for (const [value, label] of [['auto', 'Auto'], ['data-saver', 'Data saver']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
    }
    select.value = video.dataset.sautiShortQuality || 'auto';
    select.addEventListener('change', () => { window.SautiLinkVideoQuality?.setShortPreference?.(video, select.value); close(); });
    quality.append(select); body.append(quality);
    const tracks = [...(video.textTracks || [])];
    choice(tracks.length ? 'Captions' : 'Captions · unavailable for this video', () => {
      const on = tracks.some(track => track.mode === 'showing');
      tracks.forEach(track => { track.mode = on ? 'disabled' : 'showing'; }); close();
    }, { disabled: !tracks.length });
    const manual = document.createElement('p'); manual.className = 'short-options-manual';
    manual.textContent = 'Auto-advance is off. Swipe to watch the next video.'; body.append(manual);
    choice('Go to Post', () => { resume = false; close(); navigate(`/post/${encodeURIComponent(slide.dataset.postId)}?view=post`); });
    choice('Download video', () => {
      resume=false;close();
      let audioSelection=null;try{audioSelection=JSON.parse(card?.dataset.audioSelection||'null');}catch{}
      void window.__sautilinkDownloadShort?.({mediaId:slide.dataset.mediaId,postId:slide.dataset.postId,username:card?.dataset.authorUsername,audioSelection});
    });
    for (const [action, label] of [['not-interested', 'Not interested in this'], ['report', 'Report post']]) {
      const source = card?.querySelector(`[data-home-post-action="${action}"]`);
      if (source && !source.disabled) choice(label, () => { resume = false; close(); source.click(); });
    }
    choice('Close', close); sheet.showModal();
  });
  sheet.addEventListener('click', event => { if (event.target === sheet) close(); });
  sheet.addEventListener('close', () => {
    trigger.focus({ preventScroll: true });
    if (resume && !root.hidden && returnVideo?.closest('.active') && !document.hidden)
      void returnVideo.play().catch(() => {});
  });
}
