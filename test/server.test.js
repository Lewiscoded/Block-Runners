// Quick end-to-end check of the server: two clients join, move, chat, leave.
// Needs Node 22+ (built-in WebSocket client).  Run: npm test
process.env.PORT = process.env.PORT || '3999';
const server = require('../server/server.js');
const assert = require('assert');

const url = `ws://localhost:${process.env.PORT}/ws`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function client(name) {
  const ws = new WebSocket(url), inbox = [];
  ws.onmessage = (e) => inbox.push(JSON.parse(e.data));
  const opened = new Promise((r) => (ws.onopen = r));
  return { ws, inbox, opened, send: (o) => ws.send(JSON.stringify(o)), name };
}

(async () => {
  await wait(200);
  const a = client('Alice'), b = client('Bob');
  await a.opened; await b.opened;
  a.send({ t: 'join', name: 'Alice<script>', look: { skin: 2, topColor: 0xff0000, hacked: 5 } });
  await wait(100);
  b.send({ t: 'join', name: 'Bob', look: {} });
  await wait(150);

  const welcomeB = b.inbox.find((m) => m.t === 'welcome');
  assert(welcomeB, 'Bob gets welcome');
  assert.strictEqual(welcomeB.players.length, 1, 'Bob sees Alice');
  assert.strictEqual(welcomeB.players[0].name, 'Alicescript', 'name is cleaned');
  assert.strictEqual(welcomeB.players[0].look.hacked, undefined, 'unknown look keys dropped');
  assert(a.inbox.find((m) => m.t === 'join' && m.name === 'Bob'), 'Alice told Bob joined');

  a.send({ t: 'state', s: { x: 10, y: 0, z: -5, h: 1.2, m: 1, v: 'muscle', c: 0xff00ff, sp: 30 } });
  await wait(200);
  const snap = [...b.inbox].reverse().find((m) => m.t === 'snap');
  assert(snap && snap.p.find((p) => p.x === 10 && p.v === 'muscle'), 'Bob receives Alice position');

  // big message (>125 bytes) to exercise 16-bit length frames
  a.send({ t: 'chat', text: 'yo '.repeat(60) });
  await wait(150);
  assert(b.inbox.find((m) => m.t === 'chat' && m.name === 'Alicescript' && m.text.length <= 120 && m.text.length > 100), 'chat relayed and trimmed');

  a.ws.close();
  await wait(200);
  assert(b.inbox.find((m) => m.t === 'leave'), 'Bob told Alice left');

  const page = await fetch(`http://localhost:${process.env.PORT}/`);
  assert.strictEqual(page.status, 200, 'index served');
  const bad = await fetch(`http://localhost:${process.env.PORT}/..%2fpackage.json`);
  assert.notStrictEqual(bad.status, 200, 'path traversal blocked');

  console.log('All server tests passed ✔');
  b.ws.close(); server.close(); process.exit(0);
})().catch((e) => { console.error('TEST FAILED:', e.message); process.exit(1); });
