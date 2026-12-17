// Popup entry: the same deck and 3D radio as the website, with three.js
// bundled in the extension (Manifest V3 doesn't allow code from a CDN).
// The music plays in an offscreen document, so it keeps going after the
// popup closes; the popup is a remote control that shows the current song.
import { createDeck } from './js/deck.js';
import { connectPlayer } from './player-proxy.js';

const localAudio = document.getElementById('audio');
const volumeInput = document.querySelector('.deck-volume input');

async function openPlayer() {
  if (globalThis.chrome?.offscreen && chrome.runtime?.connect) {
    try {
      const proxy = await connectPlayer();
      // deck.js copies the slider into the player on start, so show the
      // player's real volume first.
      volumeInput.value = String(proxy.volume);
      const deck = createDeck({ audio: proxy });
      if (proxy.state.resumed) document.querySelector('.resume-note').hidden = false;
      // The 3D radio reacts to the levels measured in the offscreen page.
      const levels = { rms: 0, bass: 0, treble: 0 };
      deck.getLevels = () => {
        const fresh = !proxy.paused && performance.now() - proxy.levelsAt < 500;
        const k = fresh ? 0.5 : 0.1;
        const target = fresh ? proxy.levels : { rms: 0, bass: 0, treble: 0 };
        levels.rms += (target.rms - levels.rms) * k;
        levels.bass += (target.bass - levels.bass) * k;
        levels.treble += (target.treble - levels.treble) * k;
        return levels;
      };
      return deck;
    } catch (err) {
      console.warn('Background player unavailable, playing in the popup.', err);
    }
  }
  // Fallback: play inside the popup (stops when it closes).
  localAudio.preload = 'metadata';
  localAudio.load();
  return createDeck({ audio: localAudio });
}

const deck = await openPlayer();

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
