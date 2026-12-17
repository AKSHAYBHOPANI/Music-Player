// An original, fully procedural 3D vintage radio-cassette recorder built with
// three.js. No model files are downloaded: every part is generated here.
// The recorder reacts to the music (reels, VU meter, speaker, LED, notes)
// and its piano keys control the player.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const W = 4.2; // body width
const H = 2.3; // body height
const D = 1.2; // body depth
const FRONT = D / 2;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Canvas textures
// ---------------------------------------------------------------------------

function canvasTexture(width, height, draw, { srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function grilleTexture() {
  return canvasTexture(1024, 1024, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.4, h * 0.35, 40, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#f1d3ad');
    g.addColorStop(1, '#b98a5e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(26, 14, 8, 0.92)';
    const step = 30;
    for (let y = step / 2; y < h; y += step * 0.866) {
      const row = Math.round(y / (step * 0.866));
      for (let x = (row % 2 ? step / 2 : 0) + step / 2; x < w; x += step) {
        const dx = x - w / 2;
        const dy = y - h / 2;
        if (Math.hypot(dx, dy) > w / 2 - 34) continue;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // concentric brushed rings
    ctx.strokeStyle = 'rgba(255, 240, 215, 0.06)';
    for (let r = 20; r < w / 2; r += 6) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

function dialTexture() {
  return canvasTexture(1024, 112, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffcf86');
    g.addColorStop(1, '#f0a14e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3a1d0e';
    ctx.strokeStyle = '#3a1d0e';
    ctx.font = '600 26px Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('FM', 20, 36);
    const fm = [88, 92, 96, 100, 104, 108];
    ctx.font = '22px Georgia, serif';
    ctx.textAlign = 'center';
    fm.forEach((v, i) => ctx.fillText(String(v), 120 + i * 168, 34));
    ctx.lineWidth = 2;
    for (let x = 90; x < w - 40; x += 21) {
      const long = (x - 90) % 84 === 0;
      ctx.beginPath();
      ctx.moveTo(x, 80 - (long ? 16 : 8));
      ctx.lineTo(x, 80 + (long ? 16 : 8));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(80, 80);
    ctx.lineTo(w - 30, 80);
    ctx.stroke();
  });
}

// Amber display strip that shows the current song. Redrawn as it scrolls.
function createSongDisplay() {
  const width = 1024;
  const height = 72;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const FONT = '700 38px "Courier New", Courier, monospace';
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (sec) => `${Math.floor(sec / 60)}:${pad(Math.floor(sec % 60))}`;
  let lastKey = '';

  function draw({ number, text, right, offset, on }) {
    const key = `${number}|${text}|${right}|${Math.round(offset)}|${on}`;
    if (key === lastKey) return;
    lastKey = key;
    ctx.fillStyle = '#140904';
    ctx.fillRect(0, 0, width, height);
    // faint unlit segments, like a real display
    ctx.fillStyle = 'rgba(255, 170, 70, 0.05)';
    for (let x = 6; x < width; x += 8) ctx.fillRect(x, 8, 5, height - 16);
    const lit = on ? '#ffb347' : '#8a5a2a';
    ctx.font = FONT;
    ctx.textBaseline = 'middle';
    ctx.shadowColor = on ? 'rgba(255, 150, 40, 0.9)' : 'transparent';
    ctx.shadowBlur = on ? 14 : 0;
    ctx.fillStyle = lit;
    // song number
    ctx.textAlign = 'left';
    ctx.fillText(pad(number), 20, height / 2 + 2);
    // time on the right
    ctx.textAlign = 'right';
    ctx.fillText(right, width - 20, height / 2 + 2);
    // title, scrolling when it doesn't fit
    const left = 110;
    const boxW = width - left - 150;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, boxW, height);
    ctx.clip();
    ctx.textAlign = 'left';
    const tw = ctx.measureText(text).width;
    if (tw <= boxW) {
      ctx.fillText(text, left, height / 2 + 2);
    } else {
      const span = tw + 120;
      const x = left - (offset % span);
      ctx.fillText(text, x, height / 2 + 2);
      ctx.fillText(text, x + span, height / 2 + 2);
    }
    ctx.restore();
    ctx.shadowBlur = 0;
    tex.needsUpdate = true;
  }

  let offset = 0;
  function update(st, dt) {
    const tr = st.track;
    const text = (tr.title ? `${tr.title}${tr.film ? ` - ${tr.film}` : ''}` : `Song ${tr.number} of ${tr.total}`).toUpperCase();
    const textKey = text;
    if (textKey !== update.prevText) {
      update.prevText = textKey;
      offset = -60;
    }
    if (st.playing) offset += dt * 70;
    const shown = st.started ? text : 'PRESS PLAY';
    draw({
      number: tr.number,
      text: shown,
      right: st.playing ? fmt(tr.elapsed) : st.started ? 'PAUSE' : fmt(0),
      offset: Math.max(0, offset),
      on: st.playing || !st.started,
    });
  }

  return { texture: tex, update };
}

function vuTexture() {
  return canvasTexture(512, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h, 20, w / 2, h, w * 0.8);
    g.addColorStop(0, '#fff3cf');
    g.addColorStop(1, '#f6c87a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h + 40;
    const r = 220;
    const marks = [
      ['-20', -0.75], ['-10', -0.5], ['-7', -0.32], ['-5', -0.16], ['-3', 0.02], ['0', 0.36], ['+3', 0.68],
    ];
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#2c1a10';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 20, -Math.PI / 2 - 0.78, -Math.PI / 2 + 0.36);
    ctx.stroke();
    ctx.strokeStyle = '#c0301e';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 20, -Math.PI / 2 + 0.36, -Math.PI / 2 + 0.78);
    ctx.stroke();
    ctx.font = '600 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    marks.forEach(([label, a]) => {
      const ang = -Math.PI / 2 + a;
      ctx.fillStyle = a > 0.3 ? '#c0301e' : '#2c1a10';
      ctx.fillText(label, cx + Math.cos(ang) * (r + 8), cy + Math.sin(ang) * (r + 8));
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (r - 34), cy + Math.sin(ang) * (r - 34));
      ctx.lineTo(cx + Math.cos(ang) * (r - 8), cy + Math.sin(ang) * (r - 8));
      ctx.stroke();
    });
    ctx.fillStyle = '#2c1a10';
    ctx.font = 'italic 700 34px Georgia, serif';
    ctx.fillText('VU', cx, h - 50);
  });
}

function labelTexture() {
  return canvasTexture(1024, 560, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    roundRect(ctx, 0, 0, w, h, 26);
    ctx.fillStyle = '#f7ecd6';
    ctx.fill();
    // retro stripes
    const stripes = ['#e9b866', '#d98a4b', '#b9502f'];
    stripes.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, 384 + i * 34, w, 26);
    });
    ctx.fillStyle = '#2b1d17';
    ctx.font = 'italic 700 64px Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Evergreen Hits', 48, 72);
    ctx.font = '600 30px Arial, sans-serif';
    ctx.fillText('SIDE A', w - 170, 72);
    ctx.font = '28px Arial, sans-serif';
    ctx.fillStyle = '#6b5446';
    ctx.fillText('Golden era classics · 60 min · Type I normal', 48, 130);
    // reel window (transparent cut-out)
    ctx.globalCompositeOperation = 'destination-out';
    roundRect(ctx, 200, 170, w - 400, 180, 90);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#2b1d17';
    roundRect(ctx, 200, 170, w - 400, 180, 90);
    ctx.stroke();
  });
}

function hubTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.fillStyle = '#f4efe6';
    ctx.beginPath();
    ctx.arc(0, 0, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1c1410';
    ctx.beginPath();
    ctx.arc(0, 0, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4efe6';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i / 6) * Math.PI * 2);
      ctx.fillRect(-9, -72, 18, 26);
      ctx.restore();
    }
    ctx.strokeStyle = '#c9bfae';
    ctx.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i / 3) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, 78);
      ctx.lineTo(0, 116);
      ctx.stroke();
      ctx.restore();
    }
  });
}

function keyTopTexture(symbol, accent) {
  return canvasTexture(128, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f8f1e4');
    g.addColorStop(1, '#ddd0ba');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, h - 26, w, 26);
    ctx.fillStyle = '#2b1d17';
    ctx.translate(w / 2, h * 0.42);
    const s = 34;
    ctx.beginPath();
    if (symbol === 'play') {
      ctx.moveTo(-s * 0.7, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(-s * 0.7, s);
    } else if (symbol === 'stop') {
      ctx.rect(-s * 0.8, -s * 0.8, s * 1.6, s * 1.6);
    } else if (symbol === 'pause') {
      ctx.rect(-s * 0.8, -s, s * 0.55, s * 2);
      ctx.rect(s * 0.25, -s, s * 0.55, s * 2);
    } else if (symbol === 'rew' || symbol === 'ff') {
      const d = symbol === 'ff' ? 1 : -1;
      [-1, 0.15].forEach((o) => {
        ctx.moveTo(d * (o * s - s * 0.1), -s * 0.85);
        ctx.lineTo(d * (o * s + s * 0.95), 0);
        ctx.lineTo(d * (o * s - s * 0.1), s * 0.85);
      });
    }
    ctx.closePath();
    ctx.fill();
  });
}

function noteTexture(glyph) {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.shadowColor = 'rgba(255, 190, 110, 0.9)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffd48a';
    ctx.font = '96px Georgia, "Segoe UI Symbol", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, w / 2, h / 2 + 4);
  });
}

function glowTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255, 196, 120, 0.55)');
    g.addColorStop(0.5, 'rgba(255, 150, 80, 0.16)');
    g.addColorStop(1, 'rgba(255, 150, 80, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

function buildRecorder() {
  const m = {};
  const root = new THREE.Group();
  m.root = root;

  const shell = new THREE.MeshPhysicalMaterial({
    color: '#efdfc2', roughness: 0.36, clearcoat: 0.8, clearcoatRoughness: 0.22, sheen: 0.3, sheenColor: '#fff2dc',
  });
  const copper = new THREE.MeshStandardMaterial({ color: '#cf8250', metalness: 1, roughness: 0.27 });
  const champagne = new THREE.MeshStandardMaterial({ color: '#d8b48c', metalness: 0.85, roughness: 0.38 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e6e2dc', metalness: 1, roughness: 0.12 });
  const dark = new THREE.MeshStandardMaterial({ color: '#16100d', roughness: 0.45 });
  const plastic = new THREE.MeshStandardMaterial({ color: '#2a2628', roughness: 0.4, metalness: 0.1 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#0f0b0a', roughness: 0.9 });

  const cast = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Body
  const body = cast(new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 8, 0.24), shell));
  root.add(body);
  m.body = body;

  // Copper pin-stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W - 0.32, 0.028, 0.02), copper);
  stripe.position.set(0, 0.38, FRONT + 0.005);
  root.add(stripe);

  // Top band (champagne metal) with tuning dial and VU meter
  const band = cast(new THREE.Mesh(new RoundedBoxGeometry(W - 0.34, 0.62, 0.06, 4, 0.04), champagne));
  band.position.set(0, 0.74, FRONT);
  root.add(band);

  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTexture(), emissive: '#ffb25c', emissiveIntensity: 0.35, roughness: 0.4,
  });
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 0.246), dialMat);
  dial.position.set(-0.68, 0.875, FRONT + 0.035);
  root.add(dial);
  m.dialMat = dialMat;

  const dialNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.25, 0.01), new THREE.MeshStandardMaterial({ color: '#c0301e', emissive: '#ff3b1f', emissiveIntensity: 0.6 }));
  dialNeedle.position.set(-0.9, 0.875, FRONT + 0.045);
  root.add(dialNeedle);
  m.dialNeedle = dialNeedle;

  // Song display under the dial
  const lcdFrame = cast(new THREE.Mesh(new RoundedBoxGeometry(2.29, 0.21, 0.04, 3, 0.02), dark));
  lcdFrame.position.set(-0.68, 0.6, FRONT + 0.02);
  root.add(lcdFrame);
  const songDisplay = createSongDisplay();
  const lcd = new THREE.Mesh(
    new THREE.PlaneGeometry(2.21, 0.155),
    new THREE.MeshBasicMaterial({ map: songDisplay.texture, toneMapped: false })
  );
  lcd.position.set(-0.68, 0.6, FRONT + 0.042);
  root.add(lcd);
  m.songDisplay = songDisplay;

  const vuFrame = cast(new THREE.Mesh(new RoundedBoxGeometry(0.98, 0.5, 0.05, 3, 0.03), dark));
  vuFrame.position.set(1.25, 0.74, FRONT + 0.02);
  root.add(vuFrame);
  const vuMat = new THREE.MeshStandardMaterial({ map: vuTexture(), emissive: '#ffcf7a', emissiveIntensity: 0.3, roughness: 0.5 });
  const vu = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.42), vuMat);
  vu.position.set(1.25, 0.74, FRONT + 0.047);
  root.add(vu);
  m.vuMat = vuMat;

  const vuPivot = new THREE.Group();
  vuPivot.position.set(1.25, 0.56, FRONT + 0.052);
  const vuNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.34, 0.004), new THREE.MeshBasicMaterial({ color: '#1a0f09' }));
  vuNeedle.position.y = 0.17;
  vuPivot.add(vuNeedle);
  root.add(vuPivot);
  m.vuPivot = vuPivot;

  // Power LED
  const ledMat = new THREE.MeshStandardMaterial({ color: '#5a0d07', emissive: '#ff2a12', emissiveIntensity: 0.15 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 16), ledMat);
  led.position.set(1.86, 0.74, FRONT + 0.04);
  root.add(led);
  m.ledMat = ledMat;

  // Speaker
  const speaker = new THREE.Group();
  speaker.position.set(-1.1, -0.3, FRONT + 0.012);
  const grilleMat = new THREE.MeshStandardMaterial({ map: grilleTexture(), metalness: 0.55, roughness: 0.45 });
  const grille = new THREE.Mesh(new THREE.CircleGeometry(0.6, 96), grilleMat);
  speaker.add(grille);
  const bezel = cast(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 18, 120), copper));
  speaker.add(bezel);
  const cap = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.05, 48), copper));
  cap.rotation.x = Math.PI / 2;
  cap.position.z = 0.02;
  speaker.add(cap);
  root.add(speaker);
  m.speaker = speaker;

  // Cassette bay
  const bay = new THREE.Group();
  bay.position.set(0.98, -0.32, FRONT);
  const recess = cast(new THREE.Mesh(new RoundedBoxGeometry(1.8, 1.2, 0.06, 4, 0.06), dark));
  bay.add(recess);

  const zc = 0.075;
  const cassette = cast(new THREE.Mesh(new RoundedBoxGeometry(1.56, 1.0, 0.05, 4, 0.04), plastic));
  cassette.position.z = zc - 0.02;
  bay.add(cassette);

  const tapeMat = new THREE.MeshStandardMaterial({ color: '#3b2315', roughness: 0.35, metalness: 0.2 });
  const hubMat = new THREE.MeshStandardMaterial({ map: hubTexture(), alphaTest: 0.5, roughness: 0.5 });
  m.reels = [-0.27, 0.27].map((x) => {
    const pack = new THREE.Mesh(new THREE.CircleGeometry(1, 64), tapeMat);
    pack.position.set(x, 0.068, zc + 0.009);
    const hub = new THREE.Mesh(new THREE.CircleGeometry(0.1, 48), hubMat);
    hub.position.set(x, 0.068, zc + 0.015);
    bay.add(pack, hub);
    return { pack, hub };
  });

  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.78),
    new THREE.MeshStandardMaterial({ map: labelTexture(), alphaTest: 0.5, roughness: 0.7 })
  );
  label.position.set(0, 0.04, zc + 0.022);
  bay.add(label);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.74, 1.14),
    new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, depthWrite: false, roughness: 0.04, metalness: 0, clearcoat: 1 })
  );
  glass.position.z = zc + 0.05;
  bay.add(glass);
  root.add(bay);
  m.cassette = glass;

  // Piano keys on top
  const keyDefs = [
    { action: 'rewind', symbol: 'rew', accent: '#c8794a' },
    { action: 'play', symbol: 'play', accent: '#3f8f4f' },
    { action: 'forward', symbol: 'ff', accent: '#c8794a' },
    { action: 'stop', symbol: 'stop', accent: '#8a8178' },
    { action: 'pause', symbol: 'pause', accent: '#c8794a' },
  ];
  const keyW = 0.34;
  const gap = 0.04;
  const startX = 0.98 - ((keyDefs.length - 1) * (keyW + gap)) / 2;
  const keyGeo = new RoundedBoxGeometry(keyW, 0.18, 0.46, 2, 0.035);
  const keySide = new THREE.MeshPhysicalMaterial({ color: '#e9dcc4', roughness: 0.3, clearcoat: 0.6 });
  m.keys = keyDefs.map((def, i) => {
    const top = new THREE.MeshPhysicalMaterial({ map: keyTopTexture(def.symbol, def.accent), roughness: 0.32, clearcoat: 0.6, emissive: '#ffb25c', emissiveIntensity: 0 });
    const key = cast(new THREE.Mesh(keyGeo, [keySide, keySide, top, keySide, keySide, keySide]));
    const restY = H / 2 + 0.03;
    key.position.set(startX + i * (keyW + gap), restY, FRONT - 0.42);
    key.userData = { action: def.action, restY, press: 0, held: false, top };
    root.add(key);
    return key;
  });
  const keyWell = new THREE.Mesh(new RoundedBoxGeometry(keyDefs.length * (keyW + gap) + 0.08, 0.04, 0.56, 2, 0.02), dark);
  keyWell.position.set(0.98, H / 2 - 0.005, FRONT - 0.42);
  root.add(keyWell);

  // Carry handle
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.62, H / 2 - 0.02, -0.22),
    new THREE.Vector3(-1.55, H / 2 + 0.5, -0.22),
    new THREE.Vector3(-1.1, H / 2 + 0.78, -0.22),
    new THREE.Vector3(0, H / 2 + 0.84, -0.22),
    new THREE.Vector3(1.1, H / 2 + 0.78, -0.22),
    new THREE.Vector3(1.55, H / 2 + 0.5, -0.22),
    new THREE.Vector3(1.62, H / 2 - 0.02, -0.22),
  ]);
  root.add(cast(new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 120, 0.065, 20, false), chrome)));
  [-1.62, 1.62].forEach((x) => {
    const mount = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.12, 32), copper));
    mount.position.set(x, H / 2 + 0.03, -0.22);
    root.add(mount);
  });

  // Telescopic antenna
  const antenna = new THREE.Group();
  antenna.position.set(-1.86, H / 2 - 0.02, -0.42);
  antenna.rotation.set(-0.18, 0, 0.62);
  const swivel = cast(new THREE.Mesh(new THREE.SphereGeometry(0.07, 24, 24), chrome));
  antenna.add(swivel);
  let y = 0;
  [[0.032, 0.7], [0.025, 0.65], [0.019, 0.6]].forEach(([r, len]) => {
    const seg = cast(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), chrome));
    seg.position.y = y + len / 2;
    antenna.add(seg);
    y += len - 0.04;
  });
  const tip = cast(new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 16), chrome));
  tip.position.y = y + 0.02;
  antenna.add(tip);
  root.add(antenna);
  m.antenna = antenna;

  // Side knobs: volume (right) and tuning (left)
  const knobGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.16, 64);
  const makeKnob = (x) => {
    const g = new THREE.Group();
    g.position.set(x, 0.3, 0.05);
    const knob = cast(new THREE.Mesh(knobGeo, copper));
    knob.rotation.z = Math.PI / 2;
    g.add(knob);
    const ridges = cast(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 64), champagne));
    ridges.rotation.y = Math.PI / 2;
    g.add(ridges);
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.04), dark);
    dot.position.set(Math.sign(x) * 0.085, 0.14, 0);
    g.add(dot);
    root.add(g);
    return g;
  };
  m.volumeKnob = makeKnob(W / 2 + 0.07);
  m.tuneKnob = makeKnob(-W / 2 - 0.07);

  // Feet
  [[-1.7, -0.35], [1.7, -0.35], [-1.7, 0.35], [1.7, 0.35]].forEach(([x, z]) => {
    const foot = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.1, 24), rubber));
    foot.position.set(x, -H / 2 - 0.04, z);
    root.add(foot);
  });

  return m;
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

export function createRecorderScene({ canvas, stage, deck, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const lookAt = new THREE.Vector3(-0.15, 0.6, 0);

  const key = new THREE.DirectionalLight('#ffd9a8', 2.4);
  key.position.set(4, 7, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -5;
  key.shadow.radius = 6;
  key.shadow.bias = -0.0005;
  scene.add(key);

  const rim = new THREE.DirectionalLight('#ff9a5c', 2.2);
  rim.position.set(-6, 3, -5);
  scene.add(rim);

  const fill = new THREE.HemisphereLight('#fff1dc', '#3a1f14', 0.7);
  scene.add(fill);

  const recorder = buildRecorder();
  const rig = new THREE.Group();
  rig.add(recorder.root);
  scene.add(rig);

  const floorY = -H / 2 - 0.09;
  const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.45 }));
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = floorY;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(6.5, 6.5),
    new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, opacity: 0.8 })
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = floorY + 0.005;
  scene.add(glow);

  // Floating music notes
  const noteTextures = ['♪', '♫', '♩', '♬'].map(noteTexture);
  const notes = Array.from({ length: 26 }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTextures[0], transparent: true, depthWrite: false, opacity: 0 }));
    sprite.visible = false;
    sprite.userData = { life: 0, max: 1, vel: new THREE.Vector3(), spin: 0 };
    recorder.root.add(sprite);
    return sprite;
  });
  let noteCursor = 0;
  let noteBudget = 0;

  function spawnNote(power) {
    const s = notes[noteCursor];
    noteCursor = (noteCursor + 1) % notes.length;
    s.material.map = noteTextures[(Math.random() * noteTextures.length) | 0];
    s.material.needsUpdate = true;
    const a = Math.random() * Math.PI * 2;
    s.position.set(-1.1 + Math.cos(a) * 0.4, -0.3 + Math.sin(a) * 0.4, FRONT + 0.25);
    s.userData.vel.set((Math.random() - 0.6) * 0.9, 0.9 + Math.random() * 0.9 + power, 0.5 + Math.random() * 0.6);
    s.userData.life = 0;
    s.userData.max = 2.2 + Math.random() * 1.4;
    s.userData.spin = (Math.random() - 0.5) * 1.6;
    s.userData.size = 0.24 + Math.random() * 0.2;
    s.visible = true;
  }

  // ----- Sizing -----
  // Frame the radio inside the stage's focus box (set in CSS), so the canvas
  // can fill the whole hero while the radio sits beside or above the text.
  const focusEl = stage.querySelector('.stage-focus');
  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    let fx = w / 2;
    let fy = h / 2;
    let fw = w;
    let fh = h;
    if (focusEl) {
      const s = stage.getBoundingClientRect();
      const f = focusEl.getBoundingClientRect();
      if (f.width > 40 && f.height > 40) {
        fx = f.left - s.left + f.width / 2;
        fy = f.top - s.top + f.height / 2;
        fw = f.width;
        fh = f.height;
      }
    }
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const fitH = (4.5 / 2 / tanHalf) * (h / fh);
    // on tall phone screens, frame a little tighter so the radio reads bigger
    const span = fw / fh < 0.9 ? 5.0 : 5.7;
    const fitW = (span / 2 / (tanHalf * camera.aspect)) * (w / fw);
    const dist = Math.max(fitH, fitW);
    camera.position.set(0, dist * 0.16 + 0.4, dist);
    camera.lookAt(lookAt);
    // shift the picture so the radio lands in the middle of the focus box
    camera.setViewOffset(w, h, w / 2 - fx, h / 2 - fy, w, h);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  if (focusEl) ro.observe(focusEl);
  resize();

  // ----- Interaction -----
  const REST_YAW = -0.42;
  const REST_PITCH = 0.08;
  let yaw = reducedMotion ? REST_YAW : REST_YAW - 2.6;
  let pitch = REST_PITCH;
  let targetYaw = REST_YAW;
  let targetPitch = REST_PITCH;
  let introScale = reducedMotion ? 1 : 0.82;
  let lastInteraction = -10;
  let dragging = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let moved = 0;
  let clock = 0;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const clickables = [...recorder.keys, recorder.cassette];
  let hovered = null;

  function pick(ev) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(clickables, false)[0];
    return hit ? hit.object : null;
  }

  function pressKey(obj) {
    const action = obj === recorder.cassette ? 'toggle' : obj.userData.action;
    if (obj.userData.restY !== undefined) obj.userData.press = 1;
    if (action === 'play') deck.play();
    if (action === 'pause') deck.pause();
    if (action === 'toggle') deck.toggle();
    if (action === 'stop') deck.stop();
    if (action === 'rewind') {
      deck.prevSong();
      reelBoost = -6;
    }
    if (action === 'forward') {
      deck.nextSong();
      reelBoost = 6;
    }
  }

  canvas.addEventListener('pointerdown', (ev) => {
    dragging = true;
    moved = 0;
    downX = lastX = ev.clientX;
    downY = lastY = ev.clientY;
    canvas.setPointerCapture(ev.pointerId);
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (dragging) {
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      moved = Math.max(moved, Math.hypot(ev.clientX - downX, ev.clientY - downY));
      if (moved > 4) {
        targetYaw += dx * 0.011;
        targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.005, -0.2, 0.55);
        lastInteraction = clock;
        stage.classList.add('has-interacted');
      }
      return;
    }
    if (ev.pointerType !== 'mouse') return;
    const obj = pick(ev);
    if (obj !== hovered) {
      if (hovered?.userData.top) hovered.userData.top.emissiveIntensity = 0;
      hovered = obj;
      if (hovered?.userData.top) hovered.userData.top.emissiveIntensity = 0.18;
      canvas.style.cursor = hovered ? 'pointer' : '';
    }
  });

  const endDrag = (ev) => {
    if (!dragging) return;
    dragging = false;
    if (moved <= 4 && ev.type === 'pointerup') {
      const obj = pick(ev);
      if (obj) {
        pressKey(obj);
        stage.classList.add('has-interacted');
      }
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => {
    if (hovered?.userData.top) hovered.userData.top.emissiveIntensity = 0;
    hovered = null;
  });

  // ----- Animation -----
  let reelAngle = 0;
  let reelBoost = 0;
  let vuAngle = -0.75;
  let tune = 0;
  let led = 0.15;
  const timer = new THREE.Clock();
  let readySent = false;

  const packRadius = (f) => Math.sqrt(0.11 * 0.11 + (0.3 * 0.3 - 0.11 * 0.11) * f);

  function tick() {
    const dt = Math.min(timer.getDelta(), 0.05);
    clock += dt;
    const st = deck.state();
    const lv = deck.getLevels(clock);

    // camera-ish rig motion
    if (!dragging && clock - lastInteraction > 3) {
      const sway = reducedMotion ? 0 : Math.sin(clock * 0.35) * 0.28;
      targetYaw += (REST_YAW + sway - targetYaw) * Math.min(1, dt * 0.8);
      targetPitch += (REST_PITCH - targetPitch) * Math.min(1, dt * 0.8);
    }
    const ease = dragging ? 12 : 3.2;
    yaw += (targetYaw - yaw) * Math.min(1, dt * ease);
    pitch += (targetPitch - pitch) * Math.min(1, dt * ease);
    introScale += (1 - introScale) * Math.min(1, dt * 2.2);
    rig.rotation.set(pitch, yaw, 0);
    rig.scale.setScalar(introScale);
    rig.position.y = reducedMotion ? 0 : Math.sin(clock * 1.3) * 0.05 + 0.05;

    // reels
    reelBoost *= Math.pow(0.04, dt);
    const reelSpeed = (st.playing ? -2.6 : 0) + reelBoost;
    reelAngle += reelSpeed * dt;
    const [left, right] = recorder.reels;
    left.hub.rotation.z = reelAngle;
    right.hub.rotation.z = reelAngle * 1.1;
    left.pack.scale.setScalar(packRadius(1 - st.progress));
    right.pack.scale.setScalar(packRadius(st.progress));

    // meters
    const targetVu = -0.75 + Math.min(1, lv.rms) * 1.45;
    vuAngle += (targetVu - vuAngle) * Math.min(1, dt * (targetVu > vuAngle ? 18 : 5));
    recorder.vuPivot.rotation.z = -vuAngle;
    if (st.playing) tune += dt * 0.04;
    recorder.dialNeedle.position.x = -1.55 + (Math.sin(tune) * 0.5 + 0.5) * 1.75;
    recorder.tuneKnob.rotation.x = tune * 6;
    recorder.volumeKnob.rotation.x = -2.2 + st.volume * 4.4;

    const glowTarget = st.playing ? 0.75 + lv.rms * 0.6 : 0.3;
    recorder.dialMat.emissiveIntensity += (glowTarget - recorder.dialMat.emissiveIntensity) * Math.min(1, dt * 6);
    recorder.vuMat.emissiveIntensity = recorder.dialMat.emissiveIntensity * 0.8;
    led += ((st.playing ? 2 + lv.rms * 3 : 0.15) - led) * Math.min(1, dt * 10);
    recorder.ledMat.emissiveIntensity = led;
    recorder.songDisplay.update(st, dt);

    // speaker thump
    const thump = 1 + lv.bass * 0.07;
    recorder.speaker.scale.set(thump, thump, 1 + lv.bass * 0.6);
    recorder.body.scale.y = 1 + lv.bass * 0.008;

    // keys
    recorder.keys.forEach((k) => {
      const u = k.userData;
      u.held = (u.action === 'play' && st.playing) || (u.action === 'pause' && !st.playing && st.progress > 0);
      u.press = Math.max(0, u.press - dt * 4);
      const depth = Math.max(u.held ? 0.09 : 0, u.press * 0.09);
      k.position.y += (u.restY - depth - k.position.y) * Math.min(1, dt * 20);
    });

    // notes
    if (st.playing && !reducedMotion) {
      noteBudget += dt * (1.2 + lv.bass * 6);
      while (noteBudget > 1) {
        noteBudget -= 1;
        spawnNote(lv.bass);
      }
    }
    notes.forEach((s) => {
      if (!s.visible) return;
      const u = s.userData;
      u.life += dt;
      const t = u.life / u.max;
      if (t >= 1) {
        s.visible = false;
        return;
      }
      s.position.addScaledVector(u.vel, dt);
      u.vel.x += Math.sin(clock * 2 + u.spin * 10) * dt * 0.4;
      s.material.rotation += u.spin * dt;
      s.material.opacity = Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.95;
      const sc = u.size * (0.7 + t * 0.6);
      s.scale.set(sc, sc, sc);
    });

    glow.material.opacity = Math.min(1, 0.7 + lv.rms * 0.4);

    renderer.render(scene, camera);
    if (!readySent) {
      readySent = true;
      onReady?.();
    }
  }

  // Only render while the stage is on screen and the tab is visible.
  let onScreen = true;
  const updateLoop = () => {
    const run = onScreen && !document.hidden;
    renderer.setAnimationLoop(run ? tick : null);
    if (run) timer.getDelta();
  };
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[0].isIntersecting;
    updateLoop();
  });
  io.observe(stage);
  document.addEventListener('visibilitychange', updateLoop);
  updateLoop();

  return {
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      io.disconnect();
      renderer.dispose();
    },
  };
}
