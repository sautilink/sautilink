import {createSoundControlClock,setSoundControlIcon} from './media-sound-control.js';
import {homeVideoAudioPreference,rememberHomeVideoAudio} from './home-video-audio-session.js';
import { audioClipUrl } from './social-presentation.js';
import { getActivePlaybackVideo } from './video-playback-coordinator.js';
import { createAudioClipCache, soundtrackClock } from './audio-clip-cache.js';
let settings = null, audio = null, active = null, generation = 0, observer = null, commentsOpen = false;
const clipCache = createAudioClipCache();
let audioLease = null;
const records = new Map();
const ratios = new Map();

function stop() {
  generation++; active?.soundClock?.pause(); audio?.pause();
  if (audio) { audio.removeAttribute('src'); audio.load(); }
  audioLease?.release(); audioLease = null;
  audio = null; active = null;
}
function allowed(record) {
  const gallery = record.card.querySelector('.sauti-media-gallery');
  if (gallery?.classList.contains('loading')) return false;
  if (gallery) {
    const tiles = [...gallery.children].filter(node => node.classList.contains('sauti-media-tile'));
    const index = gallery.classList.contains('is-carousel') && gallery.clientWidth ? Math.round(gallery.scrollLeft / gallery.clientWidth) : 0;
    const selected = tiles[index];
    if (selected?.dataset.mediaKind === 'video' && !selected.querySelector('video')) return false;
  }
  return record.card.isConnected && !document.hidden && !commentsOpen && !record.card.closest('[hidden]')
    && !record.card.closest('dialog:not([open])') && !document.querySelector('dialog[open]')
    && (ratios.get(record.card) || 0) >= .52;
}
function sourceVideo(record) {
  const gallery = record.card.querySelector('.sauti-media-gallery.is-carousel');
  if (gallery?.clientWidth) {
    const tiles = [...gallery.children].filter(node => node.classList.contains('sauti-media-tile'));
    const index = Math.max(0, Math.min(tiles.length - 1, Math.round(gallery.scrollLeft / gallery.clientWidth)));
    return tiles[index]?.querySelector('video') || null;
  }
  const playing = getActivePlaybackVideo();
  return playing && record.card.contains(playing) ? playing : record.card.querySelector('video');
}
function needsGesture(record) {
  if (active !== record) return;
  record.button.dataset.needsPlay = 'true';
  if(record.muteButton)setSoundControlIcon(record.muteButton,true,{needsPlay:true});
}
function soundStarted(record) {
  if (active !== record) return;
  delete record.button.dataset.needsPlay;
  if (!record.muteButton) return;
  const muted = sourceVideo(record)?.muted ?? record.muted;
  setSoundControlIcon(record.muteButton,muted);record.soundClock?.start();

}
function afterVideoFrame(record, callback) {
  const video = sourceVideo(record), epoch = (record.frameEpoch || 0) + 1;
  record.frameEpoch = epoch; record.presented = false;
  const ready = () => {
    if (record !== active || epoch !== record.frameEpoch || !allowed(record) || video.paused || video.seeking) return;
    record.presented = true; callback();
  };
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(ready); else requestAnimationFrame(ready);
}
function syncVideo(record, force = false) {
  const video = sourceVideo(record);
  if (record !== active || !audio || !video) return;
  if (!record.presented || !allowed(record) || video.paused || video.seeking || video.readyState < 2) { audio.pause(); return; }
  const duration = record.selection.durationMs / 1000;
  const clock = soundtrackClock(video.currentTime, audio.currentTime, duration, video.playbackRate || 1, force);
  if (Number.isFinite(audio.duration) && clock.seek) audio.currentTime = Math.min(clock.position, Math.max(0, audio.duration - .01));
  audio.volume = record.selection.musicVolume ?? 1; audio.muted = video.muted;
  audio.playbackRate = clock.playbackRate;
  const originalVolume = record.selection.originalVolume ?? 0;
  if (video.volume !== originalVolume) video.volume = originalVolume;
  if (audio.paused) void audio.play().then(() => soundStarted(record)).catch(() => needsGesture(record));
  else soundStarted(record);
}
function begin(record, { gesture = false } = {}) {
  if (!allowed(record)) return;
  const video = sourceVideo(record);
  if (video && (video.paused || video.seeking || video.readyState < 2 || !video.videoWidth)) return;
  if (active === record && audio) {
    if (video && record.presented) syncVideo(record);
    else if (video) afterVideoFrame(record, () => syncVideo(record, true));
    else if (audio.paused) void audio.play().then(() => soundStarted(record)).catch(() => needsGesture(record));
    return;
  }
  stop(); const own = generation; active = record;
  audio = new Audio(); audio.preload = 'auto'; audio.loop = true;
  audio.volume = record.selection.musicVolume ?? 1;
  audio.muted = video?video.muted:record.muted;
  audio.addEventListener('loadedmetadata', () => { if (own === generation && video) syncVideo(record, true); }, { once: true });
  audio.addEventListener('error', () => { if (active === record) { record.button.dataset.unavailable = 'true'; stop(); } });
  const play = () => {
    if (own !== generation || !allowed(record)) return;
    if (video) syncVideo(record, true);
    else void audio.play().then(() => soundStarted(record)).catch(() => needsGesture(record));
  };
  const clip = { ...record.selection };
  if (video && Number.isFinite(video.duration) && video.duration >= 1)
    clip.durationMs = Math.min(clip.durationMs, Math.floor(video.duration * 1000));
  void clipCache.acquire(audioClipUrl(clip)).then(lease => {
    if (own !== generation || active !== record || !allowed(record)) { lease.release(); return; }
    audioLease = lease; audio.src = lease.url;
    // The clip may arrive after buffering: recheck a real presented video frame.
    if (video) afterVideoFrame(record, play);
    else if (gesture || !video) play(); else requestAnimationFrame(play);
  }).catch(() => { if (own === generation) { record.button.dataset.unavailable = 'true'; stop(); } });
}
function choosePhoto() {
  if (document.hidden || document.querySelector('dialog[open]')) { stop(); return; }
  if (active && sourceVideo(active) && !sourceVideo(active).paused) return;
  if (getActivePlaybackVideo() && !getActivePlaybackVideo().paused) return;
  const candidates = [...records.values()].filter(row => allowed(row) && !sourceVideo(row));
  const selected = candidates.sort((a, b) => (ratios.get(b.card) || 0) - (ratios.get(a.card) || 0))[0];
  if (selected) begin(selected); else if (active && !allowed(active)) stop();
}

export function configurePostMusic(value) {
  settings = value;
  if (observer) return;
  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const record = records.get(entry.target); if (record && entry.target.isConnected) record.connected = true;
      const visible = entry.intersectionRect.height / Math.max(1, Math.min(entry.boundingClientRect.height, entry.rootBounds?.height || innerHeight));
      ratios.set(entry.target, entry.isIntersecting ? Math.min(1, visible) : 0);
    }
    if (active && !allowed(active)) stop();
    const playing = getActivePlaybackVideo();
    const record = playing && records.get(playing.closest('.sauti-card, .sauti-short-video-slide, .profile-activity-card'));
    if (record) begin(record); else choosePhoto();
  }, { threshold: [0, .05, .1, .15, .2, .3, .4, .5, .6, .7, .8, .9, 1] });
  document.addEventListener('playing', event => {
    if (event.target.nodeName === 'AUDIO') { stop(); return; }
    if (event.target.nodeName !== 'VIDEO') return;
    const card = event.target.closest('.sauti-card, .sauti-short-video-slide, .profile-activity-card'); const record = records.get(card);
    if (record) begin(record); else stop();
  }, true);
  for (const name of ['pause', 'waiting', 'seeking', 'ended']) document.addEventListener(name, event => {
    if (active && sourceVideo(active) === event.target) { active.presented = false; active.frameEpoch = (active.frameEpoch || 0) + 1; audio?.pause(); }
  }, true);
  for (const name of ['timeupdate', 'seeked', 'volumechange']) document.addEventListener(name, event => {
    if (active && sourceVideo(active) === event.target) {
      if (name === 'seeked') { const record = active; afterVideoFrame(record, () => syncVideo(record, true)); }
      else syncVideo(active);
    }
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else choosePhoto(); });
  document.addEventListener('sautilink:music-dialog-toggle', () => { if (document.querySelector('dialog[open]')) { getActivePlaybackVideo()?.pause(); stop(); } else choosePhoto(); });
  document.addEventListener('sautilink:comment-sheet-toggle', event => { commentsOpen = Boolean(event.detail?.open); if (commentsOpen) stop(); else choosePhoto(); });
  window.addEventListener('pagehide', stop);
  let mediaFrame = 0;
  new MutationObserver(changes => {
    if (!changes.some(change => change.target.closest?.('.sauti-media-gallery')
        || [...change.removedNodes].some(node => node.matches?.('.sauti-media-gallery')))) return;
    if (mediaFrame) return;
    mediaFrame = requestAnimationFrame(() => {
      mediaFrame = 0;
      if (active && !allowed(active)) stop();
      choosePhoto();
    });
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('scroll', event => {
    if (!event.target.matches?.('.sauti-media-gallery.is-carousel')) return;
    const record = records.get(event.target.closest('.sauti-card'));
    if (!record) return;
    const index = Math.round(event.target.scrollLeft / Math.max(1, event.target.clientWidth));
    if (record.carouselIndex === index) return;
    record.carouselIndex = index;
    const playing = getActivePlaybackVideo(), selected = sourceVideo(record);
    if (playing && record.card.contains(playing) && playing !== selected) playing.pause();
    if (active === record) stop();
    if (selected && !selected.paused) begin(record); else choosePhoto();
  }, { capture: true, passive: true });
}

export function installPostAudio(card, post, { identity, profileLink, time, short = false } = {}) {
  const selection = post?.audio_selection;
  if (!audioClipUrl(selection) || !identity || !settings) return;
  const slot = document.createElement('div'); slot.className = 'post-music-slot';
  const metadata = document.createElement('div'); metadata.className = 'post-music-username';
  metadata.append(profileLink); if (time) metadata.append(time);
  const button = document.createElement('button'); button.type = 'button'; button.className = 'post-music-title';
  button.textContent = `♫ ${selection.artist} · ${selection.title}`;
  button.setAttribute('aria-label', `Audio: ${selection.title} by ${selection.artist}. View audio details`);
  button.addEventListener('click', () => settings.details(selection));
  slot.append(metadata, button); identity.append(slot); card.dataset.audioSelection = JSON.stringify(selection);
  const record = { card, selection, button, short, muted: homeVideoAudioPreference().muted, connected: false }; records.set(card, record); observer.observe(card);
  if(!short){
   const mute=document.createElement('button');mute.type='button';mute.className='media-sound-control';record.muteButton=mute;record.soundClock=createSoundControlClock(mute);setSoundControlIcon(mute,record.muted);
   mute.addEventListener('pointerdown',event=>event.stopPropagation());
   mute.addEventListener('click',event=>{
    event.preventDefault();event.stopPropagation();const video=sourceVideo(record),needsPlay=record.button.dataset.needsPlay==='true';record.muted=needsPlay?false:video?!video.muted:!record.muted;
    if(video){video.muted=record.muted;video.defaultMuted=record.muted;video.dataset.sautiAudioPreference=record.muted?'muted':'unmuted';delete video.dataset.autoplayMutedFallback;}
    rememberHomeVideoAudio(record.muted,1,video);setSoundControlIcon(mute,record.muted);delete record.button.dataset.needsPlay;
    if(active===record&&audio){audio.muted=record.muted;if(needsPlay)void audio.play().then(()=>soundStarted(record)).catch(()=>needsGesture(record));}else begin(record,{gesture:true});
   });
   queueMicrotask(()=>{const gallery=card.querySelector('.sauti-media-gallery');let host=gallery?.closest('.post-media-frame');if(gallery&&!host){host=document.createElement('div');host.className='post-media-frame';gallery.before(host);host.append(gallery);}host ||= card.querySelector('.sauti-caption');if(host){host.classList.add('has-sound-control');host.append(mute);}});
  }
  for (const [old, oldRecord] of records) if (old !== card && oldRecord.connected && !old.isConnected) {
    observer.unobserve(old); oldRecord.soundClock?.destroy(); records.delete(old); ratios.delete(old); if (active === oldRecord) stop();
  }
}

export function installShortPostAudio(slide, card, identity, username) {
  let selection; try { selection = JSON.parse(card.dataset.audioSelection || 'null'); } catch { return; }
  installPostAudio(slide, { audio_selection: selection }, { identity, profileLink: username, short: true });
}
