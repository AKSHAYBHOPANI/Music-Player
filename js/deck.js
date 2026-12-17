// Audio deck: wires the <audio> element to the custom controls and exposes
// live levels (from a Web Audio analyser when the browser allows it) so the
// 3D recorder can react to the music.

import { TRACKS, trackIndexAt } from './tracks.js';

const SKIP_SECONDS = 15;
const RESTART_GRACE = 4; // seconds into a song before "previous" restarts it

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return '--:--';
  const s = Math.floor(sec % 60);
  const m = Math.floor((sec / 60) % 60);
  const h = Math.floor(sec / 3600);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function createDeck({ audio, root = document }) {
  const listeners = new Set();
  const deckEl = root.querySelector('#deck');
  const seek = root.querySelector('.deck-seek');
  const volume = root.querySelector('.deck-volume input');
  const currentEl = root.querySelector('[data-current]');
  const durationEl = root.querySelector('[data-duration]');
  const toggles = root.querySelectorAll('[data-action="toggle"]');
  const titleEl = root.querySelector('.deck-title');
  const defaultTitle = titleEl ? titleEl.textContent : '';

  let ctx = null;
  let analyser = null;
  let freq = null;
  let wave = null;
  let seeking = false;
  const levels = { rms: 0, bass: 0, treble: 0 };

  // The custom deck replaces the native controls once JS is running.
  audio.removeAttribute('controls');
  audio.volume = Number(volume.value);

  const emit = () => listeners.forEach((fn) => fn(state()));

  // Songs that start inside the loaded file (the preview uses a shorter cut).
  function tracks() {
    const d = audio.duration;
    return isFinite(d) && d > 0 ? TRACKS.filter((t) => t.start < d - 1) : TRACKS.slice(0, 1);
  }

  function track() {
    const list = tracks();
    const index = trackIndexAt(list, audio.currentTime || 0);
    const t = list[index];
    const next = list[index + 1];
    const end = next ? next.start : audio.duration || t.start;
    return {
      index,
      number: index + 1,
      total: list.length,
      title: t.title || '',
      film: t.film || '',
      elapsed: Math.max(0, (audio.currentTime || 0) - t.start),
      length: Math.max(0, end - t.start),
    };
  }

  function trackLabel(tr) {
    if (tr.title) return `${tr.number}. ${tr.title}${tr.film ? ` (${tr.film})` : ''}`;
    return `Song ${tr.number} of ${tr.total}`;
  }

  function state() {
    return {
      playing: !audio.paused && !audio.ended,
      progress: audio.duration ? audio.currentTime / audio.duration : 0,
      volume: audio.volume,
      started: (audio.currentTime || 0) > 0.05 || !audio.paused,
      track: track(),
    };
  }

  function sameOrigin() {
    try {
      const src = audio.currentSrc || audio.querySelector('source')?.src;
      return location.protocol.startsWith('http') && new URL(src, location.href).origin === location.origin;
    } catch {
      return false;
    }
  }

  // An analyser on a cross-origin (or file://) source would silence the
  // audio, so only attach one when the MP3 is served from this site.
  function ensureAnalyser() {
    if (ctx || !sameOrigin()) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      const source = ctx.createMediaElementSource(audio);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      freq = new Uint8Array(analyser.frequencyBinCount);
      wave = new Uint8Array(analyser.fftSize);
    } catch (err) {
      console.warn('Audio analyser unavailable', err);
      analyser = null;
    }
  }

  async function play() {
    ensureAnalyser();
    if (ctx && ctx.state === 'suspended') await ctx.resume().catch(() => {});
    try {
      await audio.play();
    } catch (err) {
      console.warn('Playback was blocked', err);
    }
  }

  function pause() {
    audio.pause();
  }

  function toggle() {
    return audio.paused ? play() : pause();
  }

  function stop() {
    audio.pause();
    audio.currentTime = 0;
  }

  function skip(seconds) {
    if (!isFinite(audio.duration)) return;
    audio.currentTime = Math.min(Math.max(0, audio.currentTime + seconds), audio.duration - 0.5);
  }

  function seekTo(time) {
    if (!isFinite(audio.duration)) return;
    audio.currentTime = Math.min(Math.max(0, time), audio.duration - 0.5);
  }

  function nextSong() {
    const list = tracks();
    const i = trackIndexAt(list, audio.currentTime || 0);
    if (list[i + 1]) seekTo(list[i + 1].start + 0.05);
  }

  function prevSong() {
    const list = tracks();
    const i = trackIndexAt(list, audio.currentTime || 0);
    const into = (audio.currentTime || 0) - list[i].start;
    seekTo(into > RESTART_GRACE || i === 0 ? list[i].start + 0.05 : list[i - 1].start + 0.05);
  }

  // Levels for the visuals. Without an analyser we fake a gentle signal.
  function getLevels(time) {
    const playing = !audio.paused;
    if (analyser && playing) {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(wave);
      let sum = 0;
      for (let i = 0; i < wave.length; i++) {
        const v = (wave[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / wave.length);
      let bass = 0;
      for (let i = 1; i < 8; i++) bass += freq[i];
      let treble = 0;
      for (let i = 40; i < 90; i++) treble += freq[i];
      levels.rms = Math.min(1, rms * 2.6);
      levels.bass = bass / (7 * 255);
      levels.treble = treble / (50 * 255);
    } else if (playing) {
      const n = Math.sin(time * 7.1) * 0.5 + Math.sin(time * 3.3 + 1) * 0.3 + Math.sin(time * 13.7) * 0.2;
      levels.rms = 0.45 + 0.3 * n;
      levels.bass = Math.max(0, Math.sin(time * 5.2)) ** 4;
      levels.treble = 0.3 + 0.2 * Math.sin(time * 9.1);
    } else {
      levels.rms *= 0.9;
      levels.bass *= 0.9;
      levels.treble *= 0.9;
    }
    return levels;
  }

  // ----- UI wiring -----

  function render() {
    const playing = !audio.paused && !audio.ended;
    document.body.classList.toggle('is-playing', playing);
    toggles.forEach((btn) => {
      const icon = btn.querySelector('i');
      if (icon) icon.className = playing ? 'fas fa-pause' : 'fas fa-play';
      const label = btn.querySelector('[data-label]');
      if (label) label.textContent = playing ? 'Pause' : 'Play now';
      if (btn.hasAttribute('aria-label')) btn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    });
  }

  let lastTrackKey = '';
  function renderTrack() {
    if (!isFinite(audio.duration)) return;
    const tr = track();
    const key = `${tr.number}/${tr.total}/${tr.title}`;
    if (key === lastTrackKey) return;
    lastTrackKey = key;
    if (titleEl) titleEl.textContent = audio.currentTime > 0.05 || !audio.paused ? trackLabel(tr) : defaultTitle;
    if ('mediaSession' in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: tr.title || `Song ${tr.number} of ${tr.total}`,
        artist: tr.film || 'Evergreen Hindi classics',
        album: 'Retro Carvaan CD',
        artwork: [{ src: new URL('favicon.jpg', location.href).href, sizes: '900x900', type: 'image/jpeg' }],
      });
    }
    emit();
  }

  function renderTime() {
    renderTrack();
    currentEl.textContent = formatTime(audio.currentTime);
    durationEl.textContent = formatTime(audio.duration);
    if (!seeking && audio.duration) {
      seek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
    }
  }

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle') toggle();
    if (action === 'rewind') prevSong();
    if (action === 'forward') nextSong();
  });

  seek.addEventListener('input', () => {
    seeking = true;
    if (audio.duration) currentEl.textContent = formatTime((seek.value / 1000) * audio.duration);
  });
  seek.addEventListener('change', () => {
    if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration;
    seeking = false;
  });

  volume.addEventListener('input', () => {
    audio.volume = Number(volume.value);
  });

  ['play', 'pause', 'ended', 'volumechange'].forEach((ev) =>
    audio.addEventListener(ev, () => {
      if (ev === 'play') lastTrackKey = '';
      renderTrack();
      render();
      emit();
    })
  );
  ['timeupdate', 'loadedmetadata', 'durationchange', 'seeked'].forEach((ev) => audio.addEventListener(ev, renderTime));

  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Retro Carvaan CD',
      artist: 'Evergreen Hindi classics',
      album: 'Retro Saregama Carvaan Songs',
      artwork: [{ src: new URL('favicon.jpg', location.href).href, sizes: '900x900', type: 'image/jpeg' }],
    });
    navigator.mediaSession.setActionHandler('play', play);
    navigator.mediaSession.setActionHandler('pause', pause);
    navigator.mediaSession.setActionHandler('seekbackward', () => skip(-SKIP_SECONDS));
    navigator.mediaSession.setActionHandler('seekforward', () => skip(SKIP_SECONDS));
    navigator.mediaSession.setActionHandler('previoustrack', prevSong);
    navigator.mediaSession.setActionHandler('nexttrack', nextSong);
  }

  render();
  renderTime();
  deckEl?.classList.add('is-enhanced');

  return {
    audio,
    play,
    pause,
    toggle,
    stop,
    skip,
    nextSong,
    prevSong,
    state,
    getLevels,
    setVolume(v) {
      audio.volume = Math.min(1, Math.max(0, v));
      volume.value = String(audio.volume);
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    SKIP_SECONDS,
  };
}
