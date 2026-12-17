// Stands in for an <audio> element inside the popup. The real <audio> lives in
// the offscreen document (offscreen.js) so the music keeps playing after the
// popup closes; this object mirrors its state and forwards commands, so the
// website's deck.js can drive it unchanged.

const EVENTS = ['play', 'pause', 'ended', 'volumechange', 'timeupdate', 'loadedmetadata', 'durationchange', 'seeked'];

export class PlayerProxy extends EventTarget {
  constructor(port) {
    super();
    this.port = port;
    this.state = { currentTime: 0, duration: NaN, paused: true, ended: false, volume: 0.9, readyState: 0, resumed: false };
    this.levels = { rms: 0, bass: 0, treble: 0 };
    this.levelsAt = 0;
    this.waiters = [];
    this.ready = new Promise((resolve) => (this.markReady = resolve));
    port.onMessage.addListener((msg) => this.receive(msg));
  }

  receive(msg) {
    if (msg.type === 'levels') {
      this.levels = { rms: msg.rms, bass: msg.bass, treble: msg.treble };
      this.levelsAt = performance.now();
      return;
    }
    if (msg.type !== 'state') return;
    const { type, event, ...state } = msg;
    this.state = state;
    if (!state.paused) this.waiters.splice(0).forEach((fn) => fn());
    this.markReady(state);
    if (EVENTS.includes(event)) this.dispatchEvent(new Event(event));
    if (event === 'connect') {
      if (isFinite(state.duration)) this.dispatchEvent(new Event('loadedmetadata'));
      this.dispatchEvent(new Event(state.paused ? 'pause' : 'play'));
    }
  }

  // ----- The parts of HTMLMediaElement that deck.js uses -----

  get paused() { return this.state.paused; }
  get ended() { return this.state.ended; }
  get duration() { return this.state.duration; }
  get readyState() { return this.state.readyState; }
  // Not a web address, so deck.js never puts its own analyser on the proxy.
  get currentSrc() { return 'offscreen:player'; }

  get currentTime() { return this.state.currentTime; }
  set currentTime(t) {
    this.state.currentTime = t; // show the new place straight away
    this.port.postMessage({ cmd: 'seek', time: t });
  }

  get volume() { return this.state.volume; }
  set volume(v) {
    this.state.volume = v;
    this.port.postMessage({ cmd: 'volume', volume: v });
  }

  play() {
    this.port.postMessage({ cmd: 'play' });
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      setTimeout(resolve, 2000);
    });
  }

  pause() {
    this.port.postMessage({ cmd: 'pause' });
  }

  removeAttribute() {}
  querySelector() { return null; }
}

// Opens (or finds) the offscreen player and connects to it.
export async function connectPlayer() {
  const existing = chrome.runtime.getContexts
    ? await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })
    : [];
  if (!existing.length) {
    try {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Keeps the songs playing after the popup closes.',
      });
    } catch (err) {
      if (!/single offscreen/i.test(String(err && err.message))) throw err;
    }
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const port = chrome.runtime.connect({ name: 'player' });
    const proxy = new PlayerProxy(port);
    const state = await Promise.race([proxy.ready, new Promise((r) => setTimeout(() => r(null), 600))]);
    if (state) return proxy;
    port.disconnect();
  }
  throw new Error('The offscreen player did not answer');
}
