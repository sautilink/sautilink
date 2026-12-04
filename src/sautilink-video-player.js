import { rememberHomeVideoAudio } from './home-video-audio-session.js';
import { enhanceSautiStreamPlayback, streamQualityState, setSautiStreamBuffering } from './sauti-stream-web-player.js';
import { bindVideoBuffering } from './video-buffering-state.js';

const SAUTILINK_VIDEO_PLAYER_STYLESHEET = '/app/assets/sautilink-video-player.css?v=20260925-video-quality1';
const SAUTILINK_VIDEO_PLAYER_STYLESHEET_ID = 'sautilink-video-player-style';
const SAUTILINK_VIDEO_SELECTOR = '.sauti-media-tile video, #sauti-media-viewer-content > video';
const VIDEO_CONTROLS_IDLE_MS = 4000;
const VIDEO_DOUBLE_TAP_WINDOW_MS = 320;
const VIDEO_SEEK_SECONDS = 5;
const VIDEO_RATES = Object.freeze([0.5, 1, 1.5, 2]);
const MAX_VIDEO_METADATA_DURATION_MS = 180000;
const SVG_NS = 'http://www.w3.org/2000/svg';

function ensureSautiLinkVideoPlayerStylesheet() {
  if (document.getElementById(SAUTILINK_VIDEO_PLAYER_STYLESHEET_ID)) return;
  const link = document.createElement('link');
  link.id = SAUTILINK_VIDEO_PLAYER_STYLESHEET_ID;
  link.rel = 'stylesheet';
  link.href = SAUTILINK_VIDEO_PLAYER_STYLESHEET;
  link.dataset.sautilinkVideoPlayer = 'true';
  document.head.append(link);
}

function videoIcon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');

  const path = (d, className = '') => {
    const node = document.createElementNS(SVG_NS, 'path');
    node.setAttribute('d', d);
    if (className) node.setAttribute('class', className);
    return node;
  };

  if (name === 'play') {
    svg.append(path('M8 5v14l11-7Z', 'sauti-video-icon-fill'));
  } else if (name === 'pause') {
    svg.append(path('M8 5v14M16 5v14'));
  } else if (name === 'replay') {
    svg.append(path('M7.5 8H3.8V4.3'));
    svg.append(path('M4 8a8 8 0 1 1-.4 7'));
  } else if (name === 'volume-muted') {
    svg.append(path('M5 10v4h3l4 3V7l-4 3H5Z'));
    svg.append(path('m16 9 5 6M21 9l-5 6'));
  } else if (name === 'volume') {
    svg.append(path('M5 10v4h3l4 3V7l-4 3H5Z'));
    svg.append(path('M15.5 9.5a3.6 3.6 0 0 1 0 5M18.3 7a7 7 0 0 1 0 10'));
  } else if (name === 'fullscreen') {
    svg.append(path('M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4'));
  } else if (name === 'pip') {
    svg.append(path('M4 6h16v12H4Z'));
    svg.append(path('M12.5 11.5h6v4.5h-6Z'));
  } else {
    svg.append(path('M12 5v14'));
  }
  return svg;
}

function makeVideoControl(className, label, iconName) {
  const control = document.createElement('span');
  control.className = className;
  control.setAttribute('role', 'button');
  control.setAttribute('tabindex', '0');
  control.setAttribute('aria-label', label);
  control.setAttribute('title', label);
  control.append(videoIcon(iconName));
  return control;
}

function runControlAction(control, action) {
  const activate = (event) => {
    event.preventDefault();
    event.stopPropagation();
    action(event);
  };
  control.addEventListener('pointerdown', (event) => event.stopPropagation());
  control.addEventListener('pointerup', (event) => event.stopPropagation());
  control.addEventListener('click', activate);
  control.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    activate(event);
  });
}

function formatVideoTime(seconds) {
  const value = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = value % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

function setVideoControlAttribute(node, name, value) {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

function setVideoControlText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function nativeVideoDuration(video) {
  return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
}

function displayVideoDuration(video, host) {
  const duration = nativeVideoDuration(video);
  if (duration) return duration;
  const value = host?.dataset?.mediaDurationMs || '';
  const milliseconds = /^\d+$/.test(value) ? Number(value) : 0;
  return Number.isSafeInteger(milliseconds) && milliseconds > 0 && milliseconds <= MAX_VIDEO_METADATA_DURATION_MS
    ? milliseconds / 1000 : 0;
}

function clampVideoTime(video, seconds) {
  const duration = nativeVideoDuration(video);
  if (!duration) return Math.max(0, seconds);
  return Math.max(0, Math.min(duration, seconds));
}

function seekVideoBy(video, seconds) {
  if (!nativeVideoDuration(video)) return;
  video.currentTime = clampVideoTime(video, (Number(video.currentTime) || 0) + seconds);
}

function playerHostFor(video) {
  const tile = video.closest('.sauti-media-tile');
  if (tile) return { host: tile, mode: 'feed' };
  const viewer = video.parentElement?.id === 'sauti-media-viewer-content' ? video.parentElement : null;
  return viewer ? { host: viewer, mode: 'viewer' } : null;
}

function enhanceSautiLinkVideo(video) {
  if (!(video instanceof HTMLVideoElement) || video.dataset.sautiVideoPlayerReady === 'true') return;
  const context = playerHostFor(video);
  if (!context) return;

  const { host, mode } = context;
  const rememberAudio = () => {
    if (mode === 'feed' && video.dataset.homeAutoplayVideo !== undefined) {
      rememberHomeVideoAudio(video.muted, video.volume, video);
      video.dataset.sautiAudioPreference = video.muted ? 'muted' : 'unmuted';
    }
  };
  const qualityContext = host.closest('#sauti-short-videos') ? 'short' : 'home';
  video.dataset.sautiVideoPlayerReady = 'true';
  video.controls = false;
  video.removeAttribute('controls');
  host.classList.add('has-sauti-video-player');
  enhanceSautiStreamPlayback(video);
  window.SautiLinkVideoQuality?.enhance?.(video, { context: qualityContext });

  if (mode === 'feed') {
    host.querySelectorAll(':scope > .sauti-video-audio-toggle').forEach((node) => node.remove());
  }

  const player = document.createElement('span');
  player.className = `sauti-video-player sauti-video-player-${mode}`;
  player.dataset.videoPlayer = mode;
  player.setAttribute('aria-label', 'SautiLink video player');

  const gesture = document.createElement('span');
  gesture.className = 'sauti-video-gesture-surface';
  gesture.setAttribute('role', 'button');
  gesture.setAttribute('tabindex', '0');
  gesture.setAttribute('aria-label', 'Video controls. Double tap left or right to seek 5 seconds.');

  const leftHint = document.createElement('span');
  leftHint.className = 'sauti-video-seek-feedback left';
  leftHint.setAttribute('aria-hidden', 'true');
  leftHint.textContent = '−5';

  const rightHint = document.createElement('span');
  rightHint.className = 'sauti-video-seek-feedback right';
  rightHint.setAttribute('aria-hidden', 'true');
  rightHint.textContent = '+5';

  const spinner = document.createElement('span');
  spinner.className = 'sauti-video-buffering';
  spinner.setAttribute('aria-hidden', 'true');

  const center = makeVideoControl('sauti-video-center-control', 'Pause video', 'pause');

  const chrome = document.createElement('span');
  chrome.className = 'sauti-video-chrome';

  const timeline = document.createElement('span');
  timeline.className = 'sauti-video-timeline';
  timeline.setAttribute('role', 'slider');
  timeline.setAttribute('tabindex', '0');
  timeline.setAttribute('aria-label', 'Video progress');
  timeline.setAttribute('aria-valuemin', '0');
  timeline.setAttribute('aria-valuemax', '0');
  timeline.setAttribute('aria-valuenow', '0');

  const buffered = document.createElement('span');
  buffered.className = 'sauti-video-buffered';
  const played = document.createElement('span');
  played.className = 'sauti-video-played';
  const thumb = document.createElement('span');
  thumb.className = 'sauti-video-thumb';
  timeline.append(buffered, played, thumb);

  const row = document.createElement('span');
  row.className = 'sauti-video-control-row';

  const playPause = makeVideoControl('sauti-video-control play-pause', 'Pause video', 'pause');
  const audio = makeVideoControl('sauti-video-control audio', 'Unmute video', 'volume-muted');

  const volume = document.createElement('span');
  volume.className = 'sauti-video-volume';
  volume.setAttribute('role', 'slider');
  volume.setAttribute('tabindex', '0');
  volume.setAttribute('aria-label', 'Volume');
  volume.setAttribute('aria-valuemin', '0');
  volume.setAttribute('aria-valuemax', '100');

  const volumeFill = document.createElement('span');
  volumeFill.className = 'sauti-video-volume-fill';
  const volumeThumb = document.createElement('span');
  volumeThumb.className = 'sauti-video-volume-thumb';
  volume.append(volumeFill, volumeThumb);

  const time = document.createElement('span');
  time.className = 'sauti-video-time';
  time.textContent = '0:00 / 0:00';
  time.setAttribute('aria-live', 'off');

  const rate = document.createElement('span');
  rate.className = 'sauti-video-rate';
  rate.setAttribute('role', 'button');
  rate.setAttribute('tabindex', '0');
  rate.setAttribute('aria-label', 'Change playback speed');
  rate.setAttribute('title', 'Playback speed');
  rate.textContent = '1×';

  const hasQualityControl = qualityContext === 'home' && video.dataset.sautiBlobFallback !== 'true';
  const quality = hasQualityControl ? document.createElement('span') : null;
  const qualityMenu = hasQualityControl ? document.createElement('span') : null;
  if (quality && qualityMenu) {
    const mediaId = video.dataset.sautiMediaId || host.dataset.openMediaId || '';
    const variants = window.SautiLinkVideoQuality?.availableFor?.(mediaId) || [];
    const source = window.SautiLinkVideoQuality?.metadataFor?.(mediaId);
    const sourceEdge = Math.min(Number(source?.width), Number(source?.height));
    quality.className = 'sauti-video-quality';
    quality.setAttribute('role', 'button');
    quality.setAttribute('tabindex', '0');
    quality.setAttribute('aria-label', 'Change video quality');
    quality.setAttribute('aria-haspopup', 'menu');
    quality.setAttribute('aria-expanded', 'false');
    qualityMenu.className = 'sauti-video-quality-menu';
    qualityMenu.setAttribute('role', 'menu');
    qualityMenu.hidden = true;
    [
      ['auto', 'Auto'],
      ...(variants.length ? [['data-saver', 'Data Saver']] : []),
      ...variants.map((value) => [String(value), `${value}p`]),
      ['original', sourceEdge > 0 ? `Original (${sourceEdge}p)` : 'Original'],
    ].forEach(([value, label]) => {
      const option = document.createElement('span');
      option.className = 'sauti-video-quality-option';
      option.dataset.videoQualityOption = value;
      option.setAttribute('role', 'menuitemradio');
      option.setAttribute('tabindex', '0');
      option.textContent = label;
      qualityMenu.append(option);
    });
    quality.append(qualityMenu);
  }

  const pip = makeVideoControl('sauti-video-control pip', 'Picture in Picture', 'pip');
  const fullscreen = makeVideoControl('sauti-video-control fullscreen', 'Fullscreen', 'fullscreen');

  row.append(playPause, audio, volume, time, rate);
  if (quality) row.append(quality);
  if ('pictureInPictureEnabled' in document && document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
    row.append(pip);
  } else {
    pip.hidden = true;
  }
  row.append(fullscreen);
  chrome.append(timeline, row);

  player.append(gesture, leftHint, rightHint, spinner, center, chrome);
  host.append(player);

  let controlsTimer = 0;
  let seekFeedbackTimer = 0;
  let lastTapAt = 0;
  let lastTapRegion = '';

  const showControls = ({ hold = false } = {}) => {
    window.clearTimeout(controlsTimer);
    if (!player.classList.contains('controls-visible')) player.classList.add('controls-visible');
    if (!hold && !video.paused && !video.ended) {
      controlsTimer = window.setTimeout(() => {
        player.classList.remove('controls-visible');
      }, VIDEO_CONTROLS_IDLE_MS);
    }
  };

  const syncPlayState = () => {
    const ended = video.ended && !video.loop;
    const paused = video.paused || ended;
    const label = ended ? 'Replay video' : paused ? 'Play video' : 'Pause video';
    const icon = ended ? 'replay' : paused ? 'play' : 'pause';
    [center, playPause].forEach((control) => {
      const changed = control.getAttribute('aria-label') !== label;
      setVideoControlAttribute(control, 'aria-label', label);
      setVideoControlAttribute(control, 'title', label);
      if (changed) control.replaceChildren(videoIcon(icon));
    });
    player.classList.toggle('is-paused', paused);
    player.classList.toggle('is-ended', ended);
    if (video.dataset.sautiUserPaused === 'true' || ended) showControls({ hold: true });
  };

  const syncAudio = () => {
    const muted = video.muted || video.volume === 0;
    const label = muted ? 'Unmute video' : 'Mute video';
    const changed = audio.getAttribute('aria-label') !== label;
    setVideoControlAttribute(audio, 'aria-label', label);
    setVideoControlAttribute(audio, 'title', label);
    setVideoControlAttribute(audio, 'aria-pressed', muted ? 'false' : 'true');
    if (changed) audio.replaceChildren(videoIcon(muted ? 'volume-muted' : 'volume'));
    const level = muted ? 0 : Math.max(0, Math.min(1, Number(video.volume) || 0));
    const fill = `scaleX(${level})`, left = `${level * 100}%`;
    if (volumeFill.style.transform !== fill) volumeFill.style.transform = fill;
    if (volumeThumb.style.left !== left) volumeThumb.style.left = left;
    setVideoControlAttribute(volume, 'aria-valuenow', String(Math.round(level * 100)));
    setVideoControlAttribute(volume, 'aria-valuetext', `${Math.round(level * 100)} percent`);
  };

  const syncRate = () => {
    const value = Number(video.playbackRate) || 1;
    setVideoControlText(rate, `${Number.isInteger(value) ? value : value.toFixed(1)}×`);
    setVideoControlAttribute(rate, 'aria-label', `Playback speed ${rate.textContent}. Activate to change.`);
  };

  const syncQuality = () => {
    if (!quality || !qualityMenu) return;
    const stream = streamQualityState(video);
    if (stream) {
      const signature = stream.levels.join(',');
      if (qualityMenu.dataset.streamLevels !== signature) {
        qualityMenu.dataset.streamLevels = signature;
        qualityMenu.replaceChildren();
        const choices = [['auto', 'Auto'], ...(stream.levels.length ? [['data-saver', 'Data Saver']] : []),
          ...stream.levels.map((value) => [String(value), `${value}p`])];
        choices.forEach(([value, text]) => {
          const option = document.createElement('span');
          option.className = 'sauti-video-quality-option';
          option.dataset.videoQualityOption = value;
          option.setAttribute('role', 'menuitemradio'); option.setAttribute('tabindex', '0');
          option.textContent = text;
          runControlAction(option, () => {
            window.SautiLinkVideoQuality?.setPreference?.(value, { streamLevels: stream.levels });
            qualityMenu.hidden = true; quality.setAttribute('aria-expanded', 'false');
            syncQuality(); showControls();
          });
          qualityMenu.append(option);
        });
      }
      let labelNode = quality.querySelector(':scope > .sauti-video-quality-label');
      if (!labelNode) { labelNode = document.createElement('span'); labelNode.className = 'sauti-video-quality-label'; quality.prepend(labelNode); }
      const label = stream.preference === 'auto' ? `Auto${stream.actual ? ` · ${stream.actual}p` : ''}`
        : stream.preference === 'data-saver' ? `Saver${stream.actual ? ` · ${stream.actual}p` : ''}`
          : stream.actual ? `${stream.actual}p` : 'Quality';
      setVideoControlText(labelNode, label); setVideoControlAttribute(quality, 'title', `Video quality: ${label}`);
      qualityMenu.querySelectorAll('[data-video-quality-option]').forEach((option) => {
        setVideoControlAttribute(option, 'aria-checked', String(option.dataset.videoQualityOption === stream.preference));
      });
      return;
    }
    if (qualityMenu.dataset.streamLevels !== undefined) {
      delete qualityMenu.dataset.streamLevels;
      qualityMenu.replaceChildren();
      const mediaId = video.dataset.sautiMediaId || host.dataset.openMediaId || '';
      const variants = window.SautiLinkVideoQuality?.availableFor?.(mediaId) || [];
      const source = window.SautiLinkVideoQuality?.metadataFor?.(mediaId);
      const sourceEdge = Math.min(Number(source?.width), Number(source?.height));
      [['auto', 'Auto'], ...(variants.length ? [['data-saver', 'Data Saver']] : []),
        ...variants.map((value) => [String(value), `${value}p`]),
        ['original', sourceEdge > 0 ? `Original (${sourceEdge}p)` : 'Original']].forEach(([value, text]) => {
        const option = document.createElement('span');
        option.className = 'sauti-video-quality-option'; option.dataset.videoQualityOption = value;
        option.setAttribute('role', 'menuitemradio'); option.setAttribute('tabindex', '0'); option.textContent = text;
        runControlAction(option, () => {
          window.SautiLinkVideoQuality?.setPreference?.(value); qualityMenu.hidden = true;
          quality.setAttribute('aria-expanded', 'false'); syncQuality(); showControls();
        });
        qualityMenu.append(option);
      });
    }
    const preference = window.SautiLinkVideoQuality?.getPreference?.() || 'auto';
    const requested = video.dataset.sautiQuality || 'original';
    const applied = window.SautiLinkVideoQuality?.deliveredQuality?.(
      requested, video.videoWidth, video.videoHeight,
    ) || requested;
    const appliedLabel = applied === 'original' ? 'Original' : `${applied}p`;
    const available = [...(window.SautiLinkVideoQuality?.availableFor?.(video.dataset.sautiMediaId || host.dataset.openMediaId) || []).map(String), 'original'];
    const effectivePreference = available.includes(preference) || preference === 'auto' || (preference === 'data-saver' && available.length > 1)
      ? preference : 'original';
    const label = effectivePreference === 'auto'
      ? `Auto · ${appliedLabel}`
      : effectivePreference === 'data-saver'
        ? `Saver · ${appliedLabel}`
        : effectivePreference === 'original' ? 'Original'
          : appliedLabel;
    let labelNode = quality.querySelector(':scope > .sauti-video-quality-label');
    if (!labelNode) {
      labelNode = document.createElement('span');
      labelNode.className = 'sauti-video-quality-label';
      quality.prepend(labelNode);
    }
    setVideoControlText(labelNode, label);
    setVideoControlAttribute(quality, 'title', `Video quality: ${label}`);
    qualityMenu.querySelectorAll('[data-video-quality-option]').forEach((option) => {
      setVideoControlAttribute(option, 'aria-checked', String(option.dataset.videoQualityOption === effectivePreference));
    });
  };

  const syncTimeline = () => {
    const duration = nativeVideoDuration(video);
    const current = Math.max(0, Number(video.currentTime) || 0);
    const ratio = duration > 0 ? Math.min(1, current / duration) : 0;
    const fill = `scaleX(${ratio})`, left = `${ratio * 100}%`;
    if (played.style.transform !== fill) played.style.transform = fill;
    if (thumb.style.left !== left) thumb.style.left = left;
    setVideoControlAttribute(timeline, 'aria-valuemax', String(Math.round(duration)));
    setVideoControlAttribute(timeline, 'aria-valuenow', String(Math.round(current)));
    setVideoControlAttribute(timeline, 'aria-valuetext', `${formatVideoTime(current)} of ${formatVideoTime(duration)}`);
    setVideoControlAttribute(timeline, 'aria-disabled', duration > 0 ? 'false' : 'true');
    // Authorized row metadata decorates the label only. Seeking, buffers and
    // playback readiness continue to use the actual media element metadata.
    setVideoControlText(time, `${formatVideoTime(current)} / ${formatVideoTime(displayVideoDuration(video, host))}`);
  };

  const syncBuffered = () => {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (!duration || !video.buffered?.length) {
      if (buffered.style.transform !== 'scaleX(0)') buffered.style.transform = 'scaleX(0)';
      return;
    }
    let end = 0;
    for (let index = 0; index < video.buffered.length; index += 1) {
      end = Math.max(end, video.buffered.end(index));
    }
    const fill = `scaleX(${Math.min(1, end / duration)})`;
    if (buffered.style.transform !== fill) buffered.style.transform = fill;
  };

  const togglePlayback = () => {
    if (video.paused || video.ended) {
      delete video.dataset.sautiUserPaused;
      video.dataset.sautiManualPlay = 'true';
      if (video.ended && !video.loop) video.currentTime = 0;
      // Keep play inside the actual gesture for browsers with transient audio
      // activation. Ready HLS reuses its controller; an unprepared manual first
      // tap may start the existing MP4 while the play listener attaches Stream.
      void video.play().catch(() => {});
    } else {
      video.dataset.sautiUserPaused = 'true';
      delete video.dataset.sautiManualPlay;
      video.pause();
    }
    showControls({ hold: video.paused });
  };

  const flashSeek = (direction) => {
    window.clearTimeout(seekFeedbackTimer);
    const node = direction === 'left' ? leftHint : rightHint;
    leftHint.classList.remove('is-visible');
    rightHint.classList.remove('is-visible');
    void node.offsetWidth;
    node.classList.add('is-visible');
    seekFeedbackTimer = window.setTimeout(() => node.classList.remove('is-visible'), 620);
  };

  const seekFromTimelinePointer = (event) => {
    const duration = nativeVideoDuration(video);
    if (!duration) return;
    const rect = timeline.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    video.currentTime = ratio * duration;
    syncTimeline();
    showControls();
  };

  const requestFullscreen = () => {
    const target = mode === 'viewer' ? host : host;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
      return;
    }
    if (typeof target.requestFullscreen === 'function') {
      target.requestFullscreen().catch?.(() => {});
      return;
    }
    if (typeof video.webkitEnterFullscreen === 'function') video.webkitEnterFullscreen();
  };

  runControlAction(center, togglePlayback);
  runControlAction(playPause, togglePlayback);
  runControlAction(audio, () => {
    video.muted = !video.muted;
    if (!video.muted && video.volume === 0) video.volume = 1;
    video.defaultMuted = video.muted;
    rememberAudio();
    syncAudio();
    showControls();
  });
  runControlAction(rate, () => {
    const current = Number(video.playbackRate) || 1;
    const index = VIDEO_RATES.findIndex((value) => Math.abs(value - current) < 0.01);
    video.playbackRate = VIDEO_RATES[(index + 1 + VIDEO_RATES.length) % VIDEO_RATES.length];
    syncRate();
    showControls();
  });
  if (quality && qualityMenu) {
    runControlAction(quality, () => {
      const open = qualityMenu.hidden;
      qualityMenu.hidden = !open;
      quality.setAttribute('aria-expanded', String(open));
      if (open) qualityMenu.querySelector('[aria-checked="true"]')?.focus();
      showControls({ hold: open });
    });
    qualityMenu.querySelectorAll('[data-video-quality-option]').forEach((option) => {
      runControlAction(option, () => {
        window.SautiLinkVideoQuality?.setPreference?.(option.dataset.videoQualityOption);
        qualityMenu.hidden = true;
        quality.setAttribute('aria-expanded', 'false');
        syncQuality();
        showControls();
      });
    });
  }
  runControlAction(pip, async () => {
    try {
      if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      // Picture in Picture is optional and may be rejected by browser policy.
    }
    showControls();
  });

  runControlAction(fullscreen, requestFullscreen);

  const setVolumeFromPointer = (event) => {
    const rect = volume.getBoundingClientRect();
    if (!rect.width) return;
    const level = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    video.volume = level;
    video.muted = level === 0;
    video.defaultMuted = video.muted;
    rememberAudio();
    syncAudio();
    showControls();
  };

  const stopVolumeEvent = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  volume.addEventListener('pointerdown', (event) => {
    stopVolumeEvent(event);
    volume.setPointerCapture?.(event.pointerId);
    setVolumeFromPointer(event);
  });
  volume.addEventListener('pointermove', (event) => {
    if (!volume.hasPointerCapture?.(event.pointerId)) return;
    stopVolumeEvent(event);
    setVolumeFromPointer(event);
  });
  volume.addEventListener('pointerup', (event) => {
    stopVolumeEvent(event);
    volume.releasePointerCapture?.(event.pointerId);
  });
  volume.addEventListener('click', stopVolumeEvent);
  volume.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Home') video.volume = 0;
    else if (event.key === 'End') video.volume = 1;
    else {
      const delta = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -0.1 : 0.1;
      video.volume = Math.max(0, Math.min(1, video.volume + delta));
    }
    video.muted = video.volume === 0;
    video.defaultMuted = video.muted;
    rememberAudio();
    syncAudio();
    showControls();
  });

  const stopTimelineEvent = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  timeline.addEventListener('pointerdown', (event) => {
    stopTimelineEvent(event);
    timeline.classList.add('is-seeking');
    timeline.setPointerCapture?.(event.pointerId);
    seekFromTimelinePointer(event);
  });
  timeline.addEventListener('pointermove', (event) => {
    if (!timeline.hasPointerCapture?.(event.pointerId)) return;
    stopTimelineEvent(event);
    seekFromTimelinePointer(event);
  });
  timeline.addEventListener('pointerup', (event) => {
    stopTimelineEvent(event);
    timeline.classList.remove('is-seeking');
    timeline.releasePointerCapture?.(event.pointerId);
  });
  timeline.addEventListener('pointercancel', () => timeline.classList.remove('is-seeking'));
  timeline.addEventListener('click', stopTimelineEvent);
  timeline.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!nativeVideoDuration(video)) return;
    if (event.key === 'ArrowLeft') seekVideoBy(video, -VIDEO_SEEK_SECONDS);
    else if (event.key === 'ArrowRight') seekVideoBy(video, VIDEO_SEEK_SECONDS);
    else if (event.key === 'Home') video.currentTime = 0;
    else if (event.key === 'End' && Number.isFinite(video.duration)) video.currentTime = video.duration;
    syncTimeline();
    showControls();
  });

  gesture.addEventListener('pointerdown', (event) => {
    if (event.isPrimary === false) return;
    event.stopPropagation();
  });
  gesture.addEventListener('pointerup', (event) => {
    if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation();
    showControls();
    if (qualityMenu && !qualityMenu.hidden) {
      qualityMenu.hidden = true;
      quality?.setAttribute('aria-expanded', 'false');
    }

    const rect = gesture.getBoundingClientRect();
    const ratio = rect.width ? (event.clientX - rect.left) / rect.width : 0.5;
    const region = ratio < 0.42 ? 'left' : ratio > 0.58 ? 'right' : 'center';
    const now = Date.now();
    const isSeekDoubleTap = region !== 'center'
      && region === lastTapRegion
      && now - lastTapAt <= VIDEO_DOUBLE_TAP_WINDOW_MS;

    if (isSeekDoubleTap) {
      seekVideoBy(video, region === 'left' ? -VIDEO_SEEK_SECONDS : VIDEO_SEEK_SECONDS);
      flashSeek(region);
      syncTimeline();
      lastTapAt = 0;
      lastTapRegion = '';
      return;
    }
    lastTapAt = now;
    lastTapRegion = region;
  });
  gesture.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  gesture.addEventListener('dblclick', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  gesture.addEventListener('keydown', (event) => {
    if (!['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'm', 'M', 'f', 'F', 'p', 'P'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter' || event.key === ' ') togglePlayback();
    else if (event.key === 'ArrowLeft') {
      seekVideoBy(video, -VIDEO_SEEK_SECONDS);
      flashSeek('left');
    } else if (event.key === 'ArrowRight') {
      seekVideoBy(video, VIDEO_SEEK_SECONDS);
      flashSeek('right');
    } else if (event.key === 'm' || event.key === 'M') {
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) video.volume = 1;
      video.defaultMuted = video.muted;
      rememberAudio();
      syncAudio();
    } else if (event.key === 'f' || event.key === 'F') {
      requestFullscreen();
    } else if ((event.key === 'p' || event.key === 'P') && !pip.hidden) {
      if (document.pictureInPictureElement === video) document.exitPictureInPicture?.().catch?.(() => {});
      else video.requestPictureInPicture?.().catch?.(() => {});
    }
    syncTimeline();
    showControls();
  });

  ['pointermove', 'pointerenter', 'touchstart'].forEach((eventName) => {
    player.addEventListener(eventName, () => showControls(), { passive: true });
  });

  video.addEventListener('play', () => {
    syncPlayState();
    showControls();
  });
  video.addEventListener('pause', syncPlayState);
  video.addEventListener('ended', syncPlayState);
  video.addEventListener('volumechange', syncAudio);
  video.addEventListener('ratechange', syncRate);
  video.addEventListener('loadedmetadata', () => {
    syncQuality();
    syncTimeline();
    syncBuffered();
  });
  video.addEventListener('durationchange', syncTimeline);
  video.addEventListener('timeupdate', syncTimeline);
  video.addEventListener('progress', syncBuffered);
  bindVideoBuffering(video, (waiting, shown) => {
    player.classList.toggle('is-buffering', shown);
    setSautiStreamBuffering(video, waiting);
  });
  video.addEventListener('sautilink:video-quality-applied', syncQuality);
  video.addEventListener('sautilink:video-blob-fallback', () => {
    quality?.remove();
    syncPlayState();
  });
  document.addEventListener('sautilink:video-quality-preference', syncQuality);

  syncPlayState();
  syncAudio();
  syncRate();
  syncQuality();
  syncTimeline();
  syncBuffered();
  showControls({ hold: video.paused });
}

function scanSautiLinkVideos(root = document) {
  root.querySelectorAll?.(SAUTILINK_VIDEO_SELECTOR).forEach(enhanceSautiLinkVideo);
  if (root.matches?.(SAUTILINK_VIDEO_SELECTOR)) enhanceSautiLinkVideo(root);
}

function installSautiLinkVideoPlayer() {
  ensureSautiLinkVideoPlayerStylesheet();
  scanSautiLinkVideos();

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches?.('.sauti-video-audio-toggle')) {
          const legacyHost = node.closest?.('.sauti-media-tile');
          if (legacyHost?.querySelector?.('video[data-sauti-video-player-ready="true"]')) {
            node.remove();
            continue;
          }
        }
        scanSautiLinkVideos(node);
      }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', installSautiLinkVideoPlayer, { once: true });
} else {
  installSautiLinkVideoPlayer();
}
