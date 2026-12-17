// Popup entry: the same deck and 3D radio as the website, with three.js
// bundled in the extension (Manifest V3 doesn't allow code from a CDN).
// A popup closes when you click away, so the place in the CD is saved and
// the next open picks up from there.
import { createDeck } from './js/deck.js';

const POS_KEY = 'carvaan:position';
const audio = document.getElementById('audio');
const deck = createDeck({ audio });

const saved = Number(localStorage.getItem(POS_KEY));
function resume() {
  if (saved > 5 && saved < audio.duration - 5) {
    audio.currentTime = saved;
    document.querySelector('.resume-note').hidden = false;
  }
}
// The MP3's length may already be known by the time this module runs.
if (audio.readyState >= 1) resume();
else audio.addEventListener('loadedmetadata', resume, { once: true });

let lastSave = 0;
function savePosition(force) {
  const now = Date.now();
  if (!force && now - lastSave < 4000) return;
  lastSave = now;
  if (audio.currentTime > 0) localStorage.setItem(POS_KEY, String(audio.currentTime));
}
audio.addEventListener('timeupdate', () => savePosition(false));
audio.addEventListener('pause', () => savePosition(true));
window.addEventListener('pagehide', () => savePosition(true));

// Space bar plays or pauses, unless a control has focus.
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  if (e.target.closest('input, textarea, select, button, a, [contenteditable]')) return;
  e.preventDefault();
  deck.toggle();
});

const stage = document.getElementById('stage');
const canvas = document.getElementById('recorder-canvas');

import('./js/recorder3d.js')
  .then(({ webglAvailable, createRecorderScene }) => {
    if (!webglAvailable()) {
      stage.classList.add('is-failed');
      return;
    }
    createRecorderScene({ canvas, stage, deck, onReady: () => stage.classList.add('is-ready') });
  })
  .catch((err) => {
    console.warn('3D recorder could not load.', err);
    stage.classList.add('is-failed');
  });
