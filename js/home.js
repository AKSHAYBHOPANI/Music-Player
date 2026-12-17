// Home page entry: the player works first; the 3D recorder loads after the
// first paint so it never delays the content or the static image.
import { createDeck } from './deck.js';

const audio = document.getElementById('audio');
const deck = createDeck({ audio });

const stage = document.getElementById('stage');
const canvas = document.getElementById('recorder-canvas');

function loadRecorder() {
  import('./recorder3d.js')
    .then(({ webglAvailable, createRecorderScene }) => {
      if (!webglAvailable()) return;
      createRecorderScene({
        canvas,
        stage,
        deck,
        onReady: () => stage.classList.add('is-ready'),
      });
    })
    .catch((err) => console.warn('3D recorder could not load; showing the image instead.', err));
}

const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
if (document.readyState === 'complete') idle(loadRecorder);
else window.addEventListener('load', () => idle(loadRecorder), { once: true });
