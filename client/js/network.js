// ============================================================
//  network.js — talks to the server, shows other players.
//  Each player sends their own position ~15x a second; we draw
//  everyone else slightly in the past and smoothly interpolate.
// ============================================================
import { scene } from './engine.js';
import { lerp, wrapA, clamp } from './config.js';
import { Character, makeNameTag } from './character.js';
import { makeCarMesh, SEAT, SEAT_DROP, RIDE_TYPES, PARKED_TYPES } from './cars.js';

export const net = { status: 'offline', id: null, players: new Map() };
const INTERP_DELAY = 150; // ms behind real time, hides network jitter
const SEND_EVERY = 1000 / 15;
let ws = null, handlers = {}, lastSend = 0, me = null;
const VALID_CARS = new Set([...RIDE_TYPES, ...PARKED_TYPES, 'cop']);

export function connect(name, look, h) {
  handlers = h; me = { name, look };
  if (!/^https?:$/.test(location.protocol)) { net.status = 'offline'; return; }
  net.status = 'connecting';
  try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); }
  catch (e) { net.status = 'offline'; return; }
  ws.onopen = () => { net.status = 'online'; send({ t: 'join', name: me.name, look: me.look }); };
  ws.onclose = () => {
    const wasOnline = net.status === 'online';
    net.status = 'offline';
    for (const id of [...net.players.keys()]) removePlayer(id);
    if (wasOnline) { handlers.onSystem?.('Disconnected from server. Retrying…'); setTimeout(() => connect(me.name, me.look, handlers), 4000); }
  };
  ws.onerror = () => {}; // onclose handles it
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } onMessage(m); };
}
const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

function onMessage(m) {
  if (m.t === 'welcome') { net.id = m.id; m.players.forEach(addPlayer); handlers.onSystem?.(`Connected · ${m.players.length + 1} in the hood`); }
  else if (m.t === 'join') { addPlayer(m); handlers.onSystem?.(`${m.name} pulled up`); }
  else if (m.t === 'leave') { const p = net.players.get(m.id); if (p) handlers.onSystem?.(`${p.name} left`); removePlayer(m.id); }
  else if (m.t === 'look') { const p = net.players.get(m.id); if (p) { p.look = m.look; p.char.setLook(m.look); } }
  else if (m.t === 'chat') handlers.onChat?.(m.name, m.text, m.id === net.id);
  else if (m.t === 'horn') { const p = net.players.get(m.id); if (p) handlers.onHorn?.(p.x, p.z); }
  else if (m.t === 'full') handlers.onSystem?.('Server is full (16 players).');
  else if (m.t === 'snap') {
    const now = performance.now();
    for (const s of m.p) {
      if (s.id === net.id) continue;
      const p = net.players.get(s.id); if (!p) continue;
      p.snaps.push({ ...s, at: now }); if (p.snaps.length > 30) p.snaps.shift();
    }
  }
}

function addPlayer({ id, name, look }) {
  if (net.players.has(id)) return;
  const char = new Character(look), tag = makeNameTag(name, '#ffd23f');
  char.root.add(tag); scene.add(char.root);
  net.players.set(id, { id, name, look, char, tag, snaps: [], veh: null, vehKey: '', x: 0, y: 0, z: 0, h: 0, m: 0, sp: 0, vx: 0, vz: 0, w: 0, visible: false });
  char.root.visible = false;
}
function removePlayer(id) {
  const p = net.players.get(id); if (!p) return;
  scene.remove(p.char.root); if (p.veh) scene.remove(p.veh.mesh);
  net.players.delete(id);
}

const ANIMS = ['idle', 'walk', 'run', 'jump', 'drive', 'down'];
export function updateRemotes(dt) {
  const renderT = performance.now() - INTERP_DELAY;
  for (const p of net.players.values()) {
    const S = p.snaps; if (!S.length) continue;
    while (S.length > 2 && S[1].at <= renderT) S.shift();
    let a = S[0], b = S[1] || S[0];
    const t = b.at > a.at ? clamp((renderT - a.at) / (b.at - a.at), 0, 1.2) : 1;
    const nx = lerp(a.x, b.x, t), nz = lerp(a.z, b.z, t);
    p.vx = (nx - p.x) / Math.max(dt, 1e-3); p.vz = (nz - p.z) / Math.max(dt, 1e-3);
    p.x = nx; p.z = nz; p.y = lerp(a.y, b.y, t); p.h = a.h + wrapA(b.h - a.h) * t;
    p.m = b.m; p.sp = b.sp; p.w = b.w;
    p.char.root.visible = true;

    if (p.m === 1 && VALID_CARS.has(b.v)) {
      const key = b.v + ':' + b.c;
      if (p.vehKey !== key) { if (p.veh) scene.remove(p.veh.mesh); p.veh = makeCarMesh(b.v, b.c); p.vehKey = key; }
      const v = p.veh; v.mesh.visible = true;
      v.mesh.position.set(p.x, p.y, p.z); v.mesh.rotation.y = p.h; v.body.position.y = b.hop || 0;
      for (const w of v.wheels) w.rotation.x += (p.sp * dt) / 0.4;
      for (const f of v.front) f.rotation.y = (b.st || 0) * 0.45;
      // driver in the seat
      const seat = SEAT[b.v] || SEAT.sedan, s = Math.sin(p.h), c = Math.cos(p.h);
      p.char.root.position.set(p.x + c * seat[0] + s * seat[2], p.y + (b.hop || 0) + seat[1] - SEAT_DROP, p.z - s * seat[0] + c * seat[2]);
      p.char.root.rotation.y = p.h; p.char.animate(dt, 'drive');
      p.tag.position.y = 3.0;
    } else {
      if (p.veh) p.veh.mesh.visible = false;
      p.char.root.position.set(p.x, p.y, p.z); p.char.root.rotation.y = p.h;
      p.char.animate(dt, ANIMS[b.a] || 'idle', Math.abs(p.sp));
      p.tag.position.y = 2.25;
    }
  }
}

// Other players as things we can bump into (their cars are heavy, they are not).
export function remoteObstacles() {
  const out = [];
  for (const p of net.players.values()) if (p.char.root.visible) out.push({ x: p.x, z: p.z, vx: p.vx, vz: p.vz, car: p.m === 1, remote: p });
  return out;
}

export function sendState(s) {
  const now = performance.now();
  if (now - lastSend < SEND_EVERY) return;
  lastSend = now; send({ t: 'state', s });
}
export const sendChat = (text) => send({ t: 'chat', text });
export const sendLook = (look) => { if (me) me.look = look; send({ t: 'look', look }); };
export const sendHorn = () => send({ t: 'horn' });
export const playerCount = () => net.players.size + 1;
