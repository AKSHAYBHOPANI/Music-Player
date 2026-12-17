// Offscreen document: owns the <audio> element so the songs keep playing
// after the popup closes. The popup talks to it over a runtime port named
// "player"; this page sends back the player state and live audio levels.
import { TRACKS, trackIndexAt } from './js/tracks.js';

const POS_KEY = 'carvaan:position';
const VOL_KEY = 'carvaan:volume';
const audio = document.getElementById('audio');
const ports = new Set();
let resumed = false;

audio.volume = Math.min(1, Math.max(0, Number(localStorage.getItem(VOL_KEY) ?? 0.9)));

// Chrome closes an idle offscreen page, so the place in the CD is saved and
// restored when the page opens again.
const saved = Number(localStorage.getItem(POS_KEY));
function resume() {
  if (saved > 5 && saved < audio.duration - 5) {
    audio.currentTime = saved;
    resumed = true;
  }
}
if (audio.readyState >= 1) resume();
else audio.addEventListener('loadedmetadata', resume, { once: true });

let lastSave = 0;
function savePosition(force) {
  const now = Date.now();
  if (!force && now - lastSave < 4000) return;
  lastSave = now;
  if (audio.currentTime > 0) localStorage.setItem(POS_KEY, String(audio.currentTime));
}

function snapshot(event) {
  return {
    type: 'state',
    event,
    currentTime: audio.currentTime,
    duration: audio.duration,
    paused: audio.paused,
    ended: audio.ended,
    volume: audio.volume,
    readyState: audio.readyState,
    resumed,
  };
}

function broadcast(msg) {
  ports.forEach((p) => {
    try {
      p.postMessage(msg);
    } catch {
      ports.delete(p);
    }
  });
}

['play', 'pause', 'ended', 'volumechange', 'timeupdate', 'loadedmetadata', 'durationchange', 'seeked'].forEach((ev) =>
  audio.addEventListener(ev, () => {
    if (ev === 'timeupdate') savePosition(false);
    if (ev === 'pause' || ev === 'seeked') savePosition(true);
    if (ev === 'volumechange') localStorage.setItem(VOL_KEY, String(audio.volume));
    if (ev === 'play' || ev === 'seeked' || ev === 'loadedmetadata') updateMediaSession();
    broadcast(snapshot(ev));
  })
);

// ----- Songs -----

function tracks() {
  const d = audio.duration;
  return isFinite(d) && d > 0 ? TRACKS.filter((t) => t.start < d - 1) : TRACKS.slice(0, 1);
}

function seekTo(t) {
  if (!isFinite(audio.duration)) return;
  audio.currentTime = Math.min(Math.max(0, t), audio.duration - 0.5);
}

function nextSong() {
  const list = tracks();
  const i = trackIndexAt(list, audio.currentTime);
  if (list[i + 1]) seekTo(list[i + 1].start + 0.05);
}

function prevSong() {
  const list = tracks();
  const i = trackIndexAt(list, audio.currentTime);
  const into = audio.currentTime - list[i].start;
  seekTo(into > 4 || i === 0 ? list[i].start + 0.05 : list[i - 1].start + 0.05);
}

// Media keys and Chrome's media controls work while the popup is closed.
let lastSong = -1;
function updateMediaSession() {
  if (!('mediaSession' in navigator) || !window.MediaMetadata || !isFinite(audio.duration)) return;
  const list = tracks();
  const i = trackIndexAt(list, audio.currentTime);
  if (i === lastSong) return;
  lastSong = i;
  const t = list[i];
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title || `Song ${i + 1} of ${list.length}`,
    artist: t.film || 'Evergreen Hindi classics',
    album: 'Retro Saregama Carvaan Songs',
    artwork: [{ src: new URL('logo.png', location.href).href, sizes: '128x128', type: 'image/png' }],
  });
}
audio.addEventListener('timeupdate', updateMediaSession);
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('previoustrack', prevSong);
  navigator.mediaSession.setActionHandler('nexttrack', nextSong);
}

// ----- Live levels for the 3D radio -----

let analyser = null;
let freq = null;
let wave = null;
function ensureAnalyser() {
  if (analyser) return;
  try {
    const ctx = new AudioContext();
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
  }
}

setInterval(() => {
  if (!analyser || audio.paused || !ports.size) return;
  analyser.getByteFrequencyData(freq);
  analyser.getByteTimeDomainData(wave);
  let sum = 0;
  for (let i = 0; i < wave.length; i++) {
    const v = (wave[i] - 128) / 128;
    sum += v * v;
  }
  let bass = 0;
  for (let i = 1; i < 8; i++) bass += freq[i];
  let treble = 0;
  for (let i = 40; i < 90; i++) treble += freq[i];
  broadcast({
    type: 'levels',
    rms: Math.min(1, Math.sqrt(sum / wave.length) * 2.6),
    bass: bass / (7 * 255),
    treble: treble / (50 * 255),
  });
}, 50);

// ----- Commands from the popup -----

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'player') return;
  ports.add(port);
  port.onDisconnect.addListener(() => ports.delete(port));
  port.onMessage.addListener(async (msg) => {
    if (msg.cmd === 'play') {
      ensureAnalyser();
      try {
        await audio.play();
      } catch (err) {
        console.warn('Playback was blocked', err);
        port.postMessage(snapshot('pause'));
      }
    }
    if (msg.cmd === 'pause') audio.pause();
    if (msg.cmd === 'seek' && isFinite(msg.time)) audio.currentTime = msg.time;
    if (msg.cmd === 'volume' && isFinite(msg.volume)) audio.volume = Math.min(1, Math.max(0, msg.volume));
  });
  port.postMessage(snapshot('connect'));
});
