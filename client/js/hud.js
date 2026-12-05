// ============================================================
//  hud.js — on-screen info: radar, cash, wanted stars, health,
//  speed, race panel, messages and chat.
// ============================================================
import { HALF, ROAD, N, L, roadPos, RACE_ROUTE, clamp, FONT } from './config.js';
import { blocks } from './city.js';

const $ = (id) => document.getElementById(id);
export const showHUD = (on) => $('hud').classList.toggle('hidden', !on);

let lastCash = -1;
export function setCash(n) { if (n !== lastCash) { lastCash = n; $('cash').textContent = '$' + String(Math.max(0, n)).padStart(8, '0'); } }
export function setStars(stars, flashing) {
  document.querySelectorAll('#stars span').forEach((s, k) => s.classList.toggle('on', k < stars));
  $('stars').classList.toggle('flash', stars > 0 && flashing);
}
export const setHealth = (f) => { $('hpfill').style.width = clamp(f, 0, 1) * 100 + '%'; };
export function setSpeed(mph, nitro) {
  $('spdw').classList.toggle('hidden', mph === null);
  if (mph !== null) { $('spd').textContent = Math.round(mph); $('nfill').style.width = (nitro * 100).toFixed(0) + '%'; }
}
export function setRace(info) {
  $('race').classList.toggle('hidden', !info);
  if (!info) return;
  $('pos').innerHTML = `${info.pos}<small>/4</small>`; $('lap').textContent = info.lap; $('rtime').textContent = info.time;
}
let subT = 0;
export function sub(html, secs = 1.8) { $('sub').innerHTML = html; $('sub').style.opacity = 1; subT = secs; }
export function big(text, cls = '') { $('big').textContent = text; $('big').className = 'ol ' + cls; }
export function prompt(text) { $('prompt').classList.toggle('hidden', !text); if (text) $('prompt').innerHTML = text; }
export function setNet(text) { $('net').textContent = text; }
export function tickHUD(dt) { if (subT > 0) { subT -= dt; if (subT <= 0) $('sub').style.opacity = 0; } }

// ---------- chat log ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function chatLine(name, text, cls = '') {
  const el = document.createElement('div'); el.className = 'line ' + cls;
  el.innerHTML = name ? `<b>${esc(name)}:</b> ${esc(text)}` : esc(text);
  $('chatlog').appendChild(el);
  while ($('chatlog').children.length > 7) $('chatlog').firstChild.remove();
  setTimeout(() => el.classList.add('old'), 12000);
}

// ---------- radar ----------
const radar = $('radar'), rg = radar.getContext('2d'), dpr = Math.min(2, devicePixelRatio);
let RS = 0;
addEventListener('resize', () => (RS = 0));
const MK = 0.6, MM = 60, mapW = (L + MM * 2) * MK;
const mapX = (x) => (HALF + ROAD / 2 + MM - x) * MK, mapY = (z) => (HALF + ROAD / 2 + MM - z) * MK;
let mapCv = null;
function buildMap() {
  mapCv = document.createElement('canvas'); mapCv.width = mapCv.height = mapW;
  const g = mapCv.getContext('2d');
  g.fillStyle = '#2f3a2c'; g.fillRect(0, 0, mapW, mapW);
  for (const b of blocks) {
    g.fillStyle = { hood: '#3e4a35', park: '#3f6a30', court: '#3a5a6a', downtown: '#4a4f5a' }[b.type] || '#4a4640';
    g.fillRect(mapX(b.x1), mapY(b.z1), (b.x1 - b.x0) * MK, (b.z1 - b.z0) * MK);
  }
  g.strokeStyle = '#c8c8c8'; g.lineWidth = ROAD * MK * 0.8;
  for (let k = 0; k <= N; k++) {
    g.beginPath(); g.moveTo(mapX(roadPos(k)), mapY(-HALF - 10)); g.lineTo(mapX(roadPos(k)), mapY(HALF + 10));
    g.moveTo(mapX(-HALF - 10), mapY(roadPos(k))); g.lineTo(mapX(HALF + 10), mapY(roadPos(k))); g.stroke();
  }
}
let routeOn = false;
// me: {x,z,h,speed}; blips: [{x,z,color,size,edge,shape,label}]
export function drawRadar(me, blips, alarm, showRoute, now) {
  if (!mapCv) buildMap();
  if (!RS) { RS = radar.clientWidth; radar.width = radar.height = RS * dpr; rg.setTransform(dpr, 0, 0, dpr, 0, 0); }
  if (!RS) return;
  const R = RS, c = R / 2, scale = clamp(0.62 - Math.abs(me.speed) * 0.004, 0.36, 0.62), h = me.h, ch = Math.cos(h), sh = Math.sin(h);
  rg.clearRect(0, 0, R, R); rg.save(); rg.beginPath(); rg.arc(c, c, c - 4, 0, 7); rg.clip();
  rg.fillStyle = '#1c241e'; rg.fillRect(0, 0, R, R);
  rg.translate(c, c); rg.rotate(h); rg.scale(scale / MK, scale / MK);
  rg.drawImage(mapCv, -mapX(me.x), -mapY(me.z));
  if (showRoute) { // GPS line for races
    rg.strokeStyle = '#d8a8ff'; rg.lineWidth = 4 / scale * MK; rg.lineJoin = 'round'; rg.beginPath();
    RACE_ROUTE.forEach((p, k) => (k ? rg.lineTo(mapX(p.x) - mapX(me.x), mapY(p.z) - mapY(me.z)) : rg.moveTo(mapX(p.x) - mapX(me.x), mapY(p.z) - mapY(me.z))));
    rg.closePath(); rg.stroke();
  }
  rg.restore();
  for (const b of blips) {
    const dx = (mapX(b.x) - mapX(me.x)) / MK * scale, dy = (mapY(b.z) - mapY(me.z)) / MK * scale;
    let px = dx * ch - dy * sh, py = dx * sh + dy * ch; const len = Math.hypot(px, py), lim = c - 9;
    if (len > lim) { if (!b.edge) continue; px *= lim / len; py *= lim / len; }
    rg.fillStyle = b.color; rg.strokeStyle = '#000'; rg.lineWidth = 1.5; rg.beginPath();
    if (b.shape === 'sq') rg.rect(c + px - b.size, c + py - b.size, b.size * 2, b.size * 2); else rg.arc(c + px, c + py, b.size, 0, 7);
    rg.fill(); rg.stroke();
    if (b.label) { rg.fillStyle = '#fff'; rg.font = `bold 9px ${FONT}`; rg.textAlign = 'center'; rg.textBaseline = 'middle'; rg.fillText(b.label, c + px, c + py + 1); }
  }
  const fl = Math.sin(now * 0.02) > 0;
  rg.lineWidth = 5; rg.strokeStyle = '#000'; rg.beginPath(); rg.arc(c, c, c - 4, 0, 7); rg.stroke();
  rg.lineWidth = 2; rg.strokeStyle = alarm ? (fl ? '#ff3030' : '#3050ff') : '#e8e8e8'; rg.stroke();
  // you
  rg.fillStyle = '#fff'; rg.strokeStyle = '#000'; rg.lineWidth = 1.5; rg.beginPath();
  rg.moveTo(c, c - 7); rg.lineTo(c + 5, c + 6); rg.lineTo(c, c + 3); rg.lineTo(c - 5, c + 6); rg.closePath(); rg.fill(); rg.stroke();
  // north marker
  const nx = c + sh * (c - 10), ny = c - ch * (c - 10);
  rg.fillStyle = '#000'; rg.beginPath(); rg.arc(nx, ny, 7, 0, 7); rg.fill();
  rg.fillStyle = '#fff'; rg.font = `bold 10px ${FONT}`; rg.textAlign = 'center'; rg.textBaseline = 'middle'; rg.fillText('N', nx, ny + 1);
}
