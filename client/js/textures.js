// ============================================================
//  textures.js — every texture is painted on a <canvas> at load,
//  so the game needs no image files. Uses worldRng so all players
//  get identical walls, signs and graffiti.
// ============================================================
import * as THREE from 'three';
import { worldRng as rng, pickW as pick, FONT, L, ROAD } from './config.js';
import { registry } from './engine.js';

export function cv(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h); return c;
}
export function tx(canvas, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  return t;
}
function speck(g, w, h, n, a) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rng() < 0.5 ? `rgba(0,0,0,${a * rng()})` : `rgba(255,255,255,${a * rng()})`;
    g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
  }
}
function asphalt(g, w, h) {
  g.fillStyle = '#4a484b'; g.fillRect(0, 0, w, h); speck(g, w, h, (w * h) / 18, 0.18);
  for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(25,24,28,${0.15 + rng() * 0.2})`; g.fillRect(rng() * w, rng() * h, 20 + rng() * 60, 20 + rng() * 60); }
  for (let i = 0; i < 5; i++) {
    const x = rng() * w, y = rng() * h, r = 6 + rng() * 16, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(10,10,12,.45)'); gr.addColorStop(1, 'rgba(10,10,12,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(18,18,20,.75)'; g.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    g.beginPath(); let x = rng() * w, y = rng() * h; g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (rng() - 0.5) * 30; y += (rng() - 0.5) * 30; g.lineTo(x, y); }
    g.stroke();
  }
}

// ---------- ground ----------
export const roadTex = tx(cv(256, 256, (g, w, h) => {
  asphalt(g, w, h);
  g.fillStyle = 'rgba(235,235,225,.75)'; g.fillRect(12, 0, 4, h); g.fillRect(w - 16, 0, 4, h);
  g.fillStyle = 'rgba(240,190,40,.85)'; g.fillRect(w / 2 - 6, 0, 4, h); g.fillRect(w / 2 + 2, 0, 4, h);
  speck(g, w, h, 1500, 0.25);
}), 1, L / ROAD);
export const interTex = tx(cv(256, 256, (g, w, h) => {
  asphalt(g, w, h); g.fillStyle = 'rgba(235,235,225,.8)';
  for (let s = 26; s < w - 26; s += 20) { g.fillRect(s, 6, 10, 34); g.fillRect(s, h - 40, 10, 34); g.fillRect(6, s, 34, 10); g.fillRect(w - 40, s, 34, 10); }
  speck(g, w, h, 1500, 0.25);
}));
export const walkTex = tx(cv(256, 256, (g, w, h) => {
  g.fillStyle = '#a19d94'; g.fillRect(0, 0, w, h); speck(g, w, h, 4000, 0.15);
  g.strokeStyle = 'rgba(60,55,50,.35)'; g.lineWidth = 1.5;
  for (let s = 0; s <= w; s += 32) { g.beginPath(); g.moveTo(s, 0); g.lineTo(s, h); g.moveTo(0, s); g.lineTo(w, s); g.stroke(); }
}), 8, 8);
export const yardTex = tx(cv(256, 256, (g, w, h) => {
  g.fillStyle = '#5e6b33'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(${120 + rng() * 30},${100 + rng() * 20},60,${0.3 + rng() * 0.4})`; g.beginPath(); g.ellipse(rng() * w, rng() * h, 10 + rng() * 34, 8 + rng() * 22, rng() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 5000; i++) { g.fillStyle = rng() < 0.5 ? `rgba(70,${90 + rng() * 50},30,.6)` : `rgba(${130 + rng() * 40},${120 + rng() * 30},70,.35)`; g.fillRect(rng() * w, rng() * h, 1, 2 + rng() * 3); }
}), 3, 3);
export const lotTex = tx(cv(256, 256, (g, w, h) => {
  asphalt(g, w, h); g.fillStyle = 'rgba(230,230,220,.6)';
  for (let x = 8; x < w; x += 32) { g.fillRect(x, 20, 3, 70); g.fillRect(x, h - 90, 3, 70); }
}), 2, 2);
export const chainTex = tx(cv(64, 64, (g) => {
  g.strokeStyle = '#c3c7cb'; g.lineWidth = 2.2;
  for (let i = -64; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); }
  g.fillStyle = '#9aa0a5'; g.fillRect(0, 0, 64, 3);
}));
export const glowTex = tx(cv(128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
}), 1, 1, false);
export const fadeTex = tx(cv(4, 64, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
}), 1, 1, false);
export const courtTex = tx(cv(256, 256, (g, w, h) => {
  g.fillStyle = '#3a6a8a'; g.fillRect(0, 0, w, h); g.fillStyle = '#b8582a'; g.fillRect(30, 50, 196, 156); speck(g, w, h, 3000, 0.12);
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(30, 50, 196, 156);
  g.beginPath(); g.moveTo(30, 128); g.lineTo(226, 128); g.stroke(); g.beginPath(); g.arc(128, 128, 24, 0, 7); g.stroke();
  g.strokeRect(98, 50, 60, 40); g.strokeRect(98, 166, 60, 40);
}));

// ---------- walls with windows (diffuse + matching night-glow map) ----------
function windowSet(w, h, drawWall, wins, opts = {}) {
  const lit = [];
  const diff = cv(w, h, (g) => {
    drawWall(g, w, h);
    for (const [x, y, ww, wh] of wins) {
      g.fillStyle = opts.frame || '#f1efe8'; g.fillRect(x - 2, y - 2, ww + 4, wh + 4);
      if (opts.board && rng() < 0.08) { g.fillStyle = '#8a6a44'; g.fillRect(x, y, ww, wh); continue; }
      const gr = g.createLinearGradient(x, y, x + ww, y + wh);
      gr.addColorStop(0, '#5a6a7a'); gr.addColorStop(0.5, '#25303b'); gr.addColorStop(1, '#3a4652');
      g.fillStyle = gr; g.fillRect(x, y, ww, wh);
      if (opts.bars && rng() < 0.4) { g.fillStyle = '#222'; for (let b = x + 3; b < x + ww; b += 5) g.fillRect(b, y, 1.5, wh); }
      if (opts.ac && rng() < 0.25) { g.fillStyle = '#c9c6bd'; g.fillRect(x + ww * 0.2, y + wh * 0.6, ww * 0.6, wh * 0.4); }
      if (rng() < 0.45) lit.push([x, y, ww, wh, rng()]);
    }
    g.fillStyle = 'rgba(30,20,10,.25)'; g.fillRect(0, h - 6, w, 6);
  });
  const emis = cv(w, h, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (const [x, y, ww, wh, a] of lit) { g.fillStyle = `rgba(255,${(190 + a * 40) | 0},${(110 + a * 60) | 0},${0.5 + a * 0.5})`; g.fillRect(x, y, ww, wh); }
  });
  return [diff, emis];
}
const stucco = (base) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h); speck(g, w, h, (w * h) / 6, 0.08);
  const gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(60,40,20,0)'); gr.addColorStop(1, 'rgba(60,40,20,.3)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
};
const brick = (base) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 4) for (let x = (y / 4) % 2 ? -4 : 0; x < w; x += 8) { g.fillStyle = `rgba(0,0,0,${rng() * 0.18})`; g.fillRect(x, y, 7, 3); }
  g.fillStyle = 'rgba(200,190,170,.25)'; for (let y = 3; y < h; y += 4) g.fillRect(0, y, w, 1);
  speck(g, w, h, (w * h) / 8, 0.1);
};
function wMat(diff, emis, rx = 1, ry = 1, extra = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tx(diff, rx, ry), emissive: 0xffffff, emissiveMap: tx(emis, rx, ry), roughness: 0.9, ...extra });
  registry.winMats.push(m); return m;
}

export const houseMat1 = wMat(...windowSet(128, 64, stucco('#ffffff'), [[16, 18, 26, 22], [86, 18, 26, 22]], { bars: true }));
export const houseMat2 = wMat(...windowSet(128, 128, stucco('#ffffff'), [[16, 18, 26, 22], [86, 18, 26, 22], [16, 82, 26, 22], [86, 82, 26, 22]], { bars: true }));

const aptWins = [];
for (let f = 0; f < 4; f++) for (let c = 0; c < 4; c++) aptWins.push([8 + c * 31, 128 - (f + 1) * 32 + 9, 18, 16]);
const aptSets = ['#8a3b2c', '#6b4a36', '#7c7c80'].map((b) => windowSet(128, 128, brick(b), aptWins, { ac: true, board: true, frame: '#d8d2c4' }))
  .concat([windowSet(128, 128, stucco('#c9b48f'), aptWins, { ac: true, bars: true })]);
const aptCache = {};
export function aptMat(v, w, h) {
  const rx = Math.round((w / 12) * 2) / 2, ry = Math.round((h / 12) * 4) / 4, k = `${v}_${rx}_${ry}`;
  return aptCache[k] || (aptCache[k] = wMat(...aptSets[v], rx, ry));
}
const towerSet = windowSet(128, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#6f8aa3'); gr.addColorStop(1, '#2d3f52'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, Array.from({ length: 64 }, (_, k) => [(k % 8) * 16 + 2, Math.floor(k / 8) * 32 + 4, 12, 24]), { frame: '#9fb3c4' });
const towerCache = {};
export function towerMat(w, h) {
  const rx = Math.max(1, Math.round(w / 16)), ry = Math.max(1, Math.round(h / 32)), k = `${rx}_${ry}`;
  return towerCache[k] || (towerCache[k] = wMat(...towerSet, rx, ry, { metalness: 0.4, roughness: 0.4 }));
}

// ---------- shops ----------
const shopWall = ['#d9c7a3', '#b8574a', '#e8e0cf', '#7d9c8c'];
function shopfront(base, two) {
  const h = two ? 128 : 72, lit = [];
  const diff = cv(256, h, (g, w) => {
    stucco(base)(g, w, h);
    const y0 = h - 62;
    g.fillStyle = '#1d2228'; g.fillRect(14, y0 + 8, 228, 50);
    const gr = g.createLinearGradient(14, y0, 242, h); gr.addColorStop(0, '#6f8090'); gr.addColorStop(1, '#22292f');
    g.fillStyle = gr; g.fillRect(16, y0 + 10, 160, 46);
    g.fillStyle = '#3a2e26'; g.fillRect(190, y0 + 10, 44, 48);
    for (let i = 0; i < 4; i++) { g.fillStyle = pick(['#ffd23f', '#ff3f3f', '#3fa0ff', '#ffffff', '#7dff3f']); g.fillRect(24 + rng() * 140, y0 + 16 + rng() * 20, 16, 20); }
    g.fillStyle = '#ccc'; for (let x = 16; x < 176; x += 40) g.fillRect(x, y0 + 10, 2, 46);
    if (rng() < 0.4) { g.fillStyle = '#8d9196'; g.fillRect(16, y0 + 10, 160, 22); g.fillStyle = 'rgba(0,0,0,.3)'; for (let y = y0 + 12; y < y0 + 32; y += 3) g.fillRect(16, y, 160, 1); }
    lit.push([16, y0 + 10, 160, 46]);
    if (two) for (let c = 0; c < 4; c++) {
      const x = 18 + c * 60; g.fillStyle = '#eee'; g.fillRect(x - 2, 14, 36, 30); g.fillStyle = '#2a333c'; g.fillRect(x, 16, 32, 26);
      if (rng() < 0.5) lit.push([x, 16, 32, 26]);
    }
  });
  const emis = cv(256, h, (g, w) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,235,190,.85)'; for (const r of lit) g.fillRect(...r); });
  return wMat(diff, emis);
}
export const shopMats = { 1: shopWall.map((b) => shopfront(b, false)), 2: shopWall.map((b) => shopfront(b, true)) };
export const plainWall = shopWall.map((b) => new THREE.MeshStandardMaterial({ map: tx(cv(64, 64, stucco(b)), 3, 1), roughness: 0.95 }));
export const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a4540, roughness: 1 });

export const SHOP_NAMES = ['LIQUOR', 'CHECK CASHING', 'TACOS', '24 HR MARKET', 'AUTO PARTS', 'TIRES', 'WASH & FOLD', 'PAWN', 'DONUTS', 'BARBER', 'WINGS', 'PHONES', 'BAIL BONDS', 'BODY SHOP', 'PHO', 'CHICKEN'];
const signCache = {};
export function signMat(name) {
  if (signCache[name]) return signCache[name];
  const [bg, fg] = pick([['#d52b2b', '#fff'], ['#ffd23f', '#d52b2b'], ['#1f4fa8', '#fff'], ['#fff', '#d52b2b'], ['#1a1a1a', '#ffd23f'], ['#2a8a3a', '#fff']]);
  const t = tx(cv(256, 64, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
    let fs = 42; g.font = `${fs}px ${FONT}`;
    const mw = g.measureText(name).width; if (mw > 220) { fs *= 220 / mw; g.font = `${fs}px ${FONT}`; }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, h / 2 + 2);
  }));
  const m = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, roughness: 0.6 });
  registry.signMats.push(m);
  return (signCache[name] = m);
}

// ---------- graffiti (random made-up tags) ----------
const GPAL = [['#ff3fa4', '#ffd23f'], ['#3fd0ff', '#7a3fff'], ['#7dff3f', '#1f8f3f'], ['#ff7a1f', '#ff1f3f'], ['#ffffff', '#9adfff'], ['#ffe23f', '#ff3f3f']];
export const graffMats = Array.from({ length: 7 }, () => {
  const t = tx(cv(256, 128, (g, w, h) => {
    const letters = 'ABCDEFGHJKMNOPRSTWXYZ'; let s = '';
    const n = 3 + ((rng() * 3) | 0); for (let i = 0; i < n; i++) s += pick(letters);
    const pal = pick(GPAL); let fs = 92; g.font = `${fs}px ${FONT}`;
    let tw = g.measureText(s).width; if (tw > 220) { fs *= 220 / tw; g.font = `${fs}px ${FONT}`; tw = g.measureText(s).width; }
    let x = w / 2 - tw / 2; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const ch of s) {
      const cw = g.measureText(ch).width; g.save(); g.translate(x + cw / 2, h / 2 + (rng() - 0.5) * 14); g.rotate((rng() - 0.5) * 0.4); g.textAlign = 'center';
      g.lineWidth = 12; g.strokeStyle = '#111'; g.strokeText(ch, 0, 0);
      const gr = g.createLinearGradient(0, -fs / 2, 0, fs / 2); gr.addColorStop(0, pal[0]); gr.addColorStop(1, pal[1]); g.fillStyle = gr; g.fillText(ch, 0, 0);
      g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.75)'; g.strokeText(ch, 0, 0); g.restore(); x += cw * 0.9;
    }
    g.fillStyle = pal[1]; for (let k = 0; k < 6; k++) g.fillRect(30 + rng() * 196, h * 0.72, 2, 6 + rng() * 18);
  }));
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.1, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
});
