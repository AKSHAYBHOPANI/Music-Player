// Home page entry: the player works first; the 3D recorder loads after the
// first paint so it never delays the content or the static image.
import { createDeck } from './deck.js';

const audio = document.getElementById('audio');
const deck = createDeck({ audio });

// Text below the radio fades in as it scrolls into view.
const reveals = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && reveals.length) {
  document.documentElement.classList.add('js-reveal');
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible');
          io.unobserve(e.target);
        }
      }),
    { threshold: 0.15 }
  );
  reveals.forEach((el) => io.observe(el));
}

// While the radio fills the screen, the space bar plays or pauses it.
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || window.scrollY > window.innerHeight / 2) return;
  if (e.target.closest('input, textarea, select, button, a, [contenteditable]')) return;
  e.preventDefault();
  deck.toggle();
});

const stage = document.getElementById('stage');
const canvas = document.getElementById('recorder-canvas');

function loadRecorder() {
  import('./recorder3d.js')
    .then(({ webglAvailable, createRecorderScene }) => {
      if (!webglAvailable()) {
        stage.classList.add('is-failed');
        return;
      }
      createRecorderScene({
        canvas,
        stage,
        deck,
        onReady: () => stage.classList.add('is-ready'),
      });
    })
    .catch((err) => {
      console.warn('3D recorder could not load.', err);
      stage.classList.add('is-failed');
    });
}

const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
if (document.readyState === 'complete') idle(loadRecorder);
else window.addEventListener('load', () => idle(loadRecorder), { once: true });
