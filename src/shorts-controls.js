import {memberIcon} from './member61-icons.js';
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
  const choice = (label, icon, action, { value, subtitle, trailing, disabled = false } = {}) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'short-option';
    button.append(memberIcon(icon));
    const copy = document.createElement('span'); copy.className = 'short-option-copy'; copy.textContent = label;
    if (subtitle) { const detail = document.createElement('small'); detail.textContent = subtitle; copy.append(detail); }
    button.append(copy);
    if (value) { const detail = document.createElement('span'); detail.className = 'short-option-value'; detail.textContent = value; button.append(detail); }
    if (trailing) button.append(trailing);
    button.disabled = disabled; button.addEventListener('click', action); body.append(button); return button;
  };
  trigger.addEventListener('click', () => {
    const slide = root.querySelector('.sauti-short-video-slide.active');
    const video = slide?.querySelector('video'); if (!video) return;
    const card = sourceCardForPost(slide.dataset.postId);
    returnVideo = video; resume = !video.paused; video.pause();
    const render = (qualityPage = false) => {
      body.replaceChildren();
      const rates = document.createElement('div'); rates.className = 'short-options-rates';
      rates.setAttribute('role', 'group'); rates.setAttribute('aria-label', 'Playback speed'); body.append(rates);
      for (const value of [.5, 1, 1.25, 1.5, 2]) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = `${value}x`;
        button.setAttribute('aria-pressed', String(Math.abs(video.playbackRate - value) < .01));
        button.addEventListener('click', () => { video.playbackRate = value;
          for (const item of rates.children) item.setAttribute('aria-pressed', String(item === button));
        }); rates.append(button);
      }
      if (qualityPage) {
        choice('Quality', 'arrow-left-0-2', () => render());
        // Keep the established adaptive playback choices; do not invent resolutions.
        for (const [value, label] of [['auto', 'Auto'], ['data-saver', 'Data saver']]) {
          const radio = document.createElement('span'); radio.className = 'short-option-radio';
          radio.classList.toggle('selected', (video.dataset.sautiShortQuality || 'auto') === value);
          const option = choice(label, 'settings', () => {
            window.SautiLinkVideoQuality?.setShortPreference?.(video, value); render();
          }, { trailing: radio }); option.setAttribute('aria-pressed', String(radio.classList.contains('selected')));
        }
        return;
      }
      choice('Quality', 'tune', () => render(true), {
        value: video.dataset.sautiShortQuality === 'data-saver' ? 'Data saver' : 'Auto', trailing: memberIcon('chevron-right') });
      const tracks = [...(video.textTracks || [])];
      const toggle = document.createElement('span'); toggle.className = 'short-option-switch'; toggle.setAttribute('role', 'switch');
      toggle.setAttribute('aria-label', 'Captions'); toggle.setAttribute('aria-disabled', String(!tracks.length));
      toggle.setAttribute('aria-checked', String(tracks.some(track => track.mode === 'showing')));
      choice('Captions', 'captions', () => {
        const on = tracks.some(track => track.mode === 'showing');
        tracks.forEach(track => { track.mode = on ? 'disabled' : 'showing'; }); render();
      }, { subtitle: tracks.length ? '' : 'Not available for this video', trailing: toggle, disabled: !tracks.length });
      choice('Go to Post', 'post-view', () => { resume = false; close(); navigate(`/post/${encodeURIComponent(slide.dataset.postId)}?view=post`); });
      choice('Download video', 'download', () => {
        resume=false;close();
        let audioSelection=null;try{audioSelection=JSON.parse(card?.dataset.audioSelection||'null');}catch{}
        void window.__sautilinkDownloadShort?.({mediaId:slide.dataset.mediaId,postId:slide.dataset.postId,username:card?.dataset.authorUsername,audioSelection});
      });
      // Offline playback is native-only; the row leads to the official app.
      choice('Add to Offline', 'add-0-1', () => { resume=false; close(); window.open('https://app.sautilink.com/', '_blank', 'noopener,noreferrer'); }, { subtitle: 'Available in the SautiLink app' });
      for (const [action, label, icon] of [['not-interested', 'Not interested in this', 'not-interested'], ['report', 'Report post', 'flag-0-1']]) {
        const source = card?.querySelector(`[data-home-post-action="${action}"]`);
        if (source && !source.disabled) choice(label, icon, () => { resume = false; close(); source.click(); });
      }
    };
    render(); sheet.showModal();
  });
  sheet.addEventListener('click', event => { if (event.target === sheet) close(); });
  sheet.addEventListener('close', () => {
    trigger.focus({ preventScroll: true });
    if (resume && !root.hidden && returnVideo?.closest('.active') && !document.hidden)
      void returnVideo.play().catch(() => {});
  });
}
