// ============================================================
//  Block Runners — game server
//  * Serves the game files in /client over HTTP
//  * Relays player positions, looks and chat over WebSockets (/ws)
//  Run:  npm start   (or: node server/server.js)
// ============================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const { attach } = require('./ws');

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 16;
const TICK_HZ = 15;                    // snapshots sent to everyone per second
const CLIENT_DIR = path.join(__dirname, '..', 'client');

// ---------- static file server ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary' };

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const file = path.normalize(path.join(CLIENT_DIR, urlPath));
  if (!file.startsWith(CLIENT_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- players ----------
const players = new Map(); // id -> { socket, name, look, state, lastChat }
let nextId = 1;

const LOOK_KEYS = ['skin', 'hair', 'hairColor', 'top', 'topColor', 'legs', 'legsColor', 'shoes', 'hat', 'hatColor', 'glasses', 'chain', 'build'];
function cleanLook(look) {
  const out = {};
  for (const k of LOOK_KEYS) {
    const v = Math.floor(Number(look && look[k]));
    out[k] = Number.isFinite(v) ? Math.max(0, Math.min(0xffffff, v)) : 0;
  }
  return out;
}
function cleanName(name) {
  const n = String(name || '').replace(/[^\w \-.]/g, '').trim().slice(0, 16);
  return n || 'Player';
}
const num = (v, lim = 1e5) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-lim, Math.min(lim, n)) : 0; };
function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  return {
    x: num(s.x), y: num(s.y, 500), z: num(s.z), h: num(s.h, 100),
    m: s.m ? 1 : 0,                                   // 0 = on foot, 1 = driving
    a: Math.max(0, Math.min(5, Math.floor(num(s.a)))), // animation id
    sp: num(s.sp, 200),                               // speed (m/s)
    v: String(s.v || '').slice(0, 12),                // vehicle type
    c: Math.max(0, Math.min(0xffffff, Math.floor(num(s.c, 0xffffff)))), // vehicle colour
    st: num(s.st, 2), hop: num(s.hop, 10), w: Math.max(0, Math.min(5, Math.floor(num(s.w)))), // steer, hop height, wanted stars
  };
}

function broadcast(obj, exceptId = null) {
  const text = JSON.stringify(obj);
  for (const [id, p] of players) if (id !== exceptId) p.socket.send(text);
}

attach(server, '/ws', (socket) => {
  let id = null;

  socket.on('message', (text) => {
    let msg;
    try { msg = JSON.parse(text); } catch (e) { return; }
    if (!msg || typeof msg.t !== 'string') return;

    if (msg.t === 'join' && id === null) {
      if (players.size >= MAX_PLAYERS) { socket.send(JSON.stringify({ t: 'full' })); return socket.close(); }
      id = nextId++;
      const p = { socket, name: cleanName(msg.name), look: cleanLook(msg.look), state: null, lastChat: 0 };
      players.set(id, p);
      const others = [...players].filter(([pid]) => pid !== id).map(([pid, o]) => ({ id: pid, name: o.name, look: o.look }));
      socket.send(JSON.stringify({ t: 'welcome', id, players: others }));
      broadcast({ t: 'join', id, name: p.name, look: p.look }, id);
      console.log(`+ ${p.name} joined (${players.size} online)`);
      return;
    }
    if (id === null) return;
    const p = players.get(id);

    if (msg.t === 'state') p.state = cleanState(msg.s);
    else if (msg.t === 'look') { p.look = cleanLook(msg.look); broadcast({ t: 'look', id, look: p.look }, id); }
    else if (msg.t === 'chat') {
      const now = Date.now();
      if (now - p.lastChat < 700) return; // simple spam limit
      p.lastChat = now;
      const chat = String(msg.text || '').slice(0, 120).trim();
      if (chat) broadcast({ t: 'chat', id, name: p.name, text: chat });
    }
    else if (msg.t === 'horn') broadcast({ t: 'horn', id }, id);
  });

  socket.on('close', () => {
    if (id === null || !players.has(id)) return;
    console.log(`- ${players.get(id).name} left`);
    players.delete(id);
    broadcast({ t: 'leave', id });
  });
});

// Every tick, send everyone the latest state of every player.
setInterval(() => {
  if (!players.size) return;
  const list = [];
  for (const [id, p] of players) if (p.state) list.push({ id, ...p.state });
  broadcast({ t: 'snap', time: Date.now(), p: list });
}, 1000 / TICK_HZ);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Block Runners server running → http://localhost:${PORT}`);
  console.log('Friends on your Wi-Fi can join with your PC\'s local IP, e.g. http://192.168.x.x:' + PORT);
});

module.exports = server;
