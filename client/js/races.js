// ============================================================
//  races.js — street race activity. Drive into the yellow start
//  marker to race 3 AI drivers around the hood (2 laps).
// ============================================================
import * as THREE from 'three';
import { RACE_ROUTE as CPS, RACE_START, RACE_LAPS as LAPS, clamp, wrapA } from './config.js';
import { scene } from './engine.js';
import { createVehicle, removeVehicle, updateVehicle, driveTo, NO_INPUT } from './cars.js';
import { fadeTex } from './textures.js';
import { beep } from './audio.js';

export const race = { state: 'idle', countdown: 0, time: 0, lastLap: 0, bestLap: Infinity, cooldown: 0, racers: [], finishOrder: [], player: null, result: null };
const GRID = [[10, -4.5], [10, 4.5], [0, -4.5], [0, 4.5]]; // [forward, side] offsets from start

// ---------- markers ----------
function marker(color, tall) {
  const g = new THREE.Group();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 7, 40, 1, true), new THREE.MeshBasicMaterial({ color, map: fadeTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  cyl.position.y = 3.5;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, tall, 12, 1, true), new THREE.MeshBasicMaterial({ color, map: fadeTex, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  beam.position.y = tall / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(8.4, 9.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
  ring.position.y = 0.4;
  g.add(cyl, beam, ring); g.userData = { mats: [cyl.material, beam.material, ring.material], ring };
  scene.add(g); return g;
}
const startMarker = marker(0x3fa0ff, 60);
startMarker.position.set(RACE_START.x, 0, RACE_START.z);
startMarker.scale.set(0.6, 1, 0.6);
const cpMarker = marker(0xffd23f, 140); cpMarker.visible = false;
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.2, 4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
arrow.visible = false; scene.add(arrow);

function placeOnGrid(v, k) {
  const fx = Math.sin(RACE_START.h), fz = Math.cos(RACE_START.h), rx = -fz, rz = fx, [f, s] = GRID[k];
  Object.assign(v, { x: RACE_START.x + fx * f + rx * s, z: RACE_START.z + fz * f + rz * s, h: RACE_START.h, vx: 0, vz: 0, speed: 0, slip: 0, steer: 0 });
  v.cp = 0; v.lap = 0; v.finished = false; v.finishTime = 0; v.stuck = v.revT = v.longStuck = 0;
}

export function startRace(playerVeh) {
  race.state = 'countdown'; race.countdown = 3.6; race.time = 0; race.lastLap = 0; race.bestLap = Infinity; race.finishOrder = []; race.result = null;
  race.player = playerVeh;
  const ais = [['LOWKEY', 'muscle', 0x2a2a2a], ['CHOPS', 'pickup', 0x2e6a3a], ['DEVO', 'sedan', 0xc8b070]].map(([name, type, color], k) => {
    const v = createVehicle(type, color, 0, 0, 0); v.name = name; v.driver = 'racer'; placeOnGrid(v, k);
    v.aiOff = { x: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 }; return v;
  });
  placeOnGrid(playerVeh, 3); playerVeh.name = 'YOU';
  race.racers = [...ais, playerVeh];
}
export function endRace() {
  for (const v of race.racers) if (v !== race.player) removeVehicle(v);
  race.racers = []; race.state = 'idle'; race.cooldown = 4;
  cpMarker.visible = false; arrow.visible = false;
}

function progress(c) {
  if (c.finished) return 1e6 - c.finishTime;
  const prev = c.cp === 0 ? (c.lap === 0 ? RACE_START : CPS[CPS.length - 1]) : CPS[c.cp - 1], nx = CPS[c.cp];
  const seg = Math.hypot(nx.x - prev.x, nx.z - prev.z) || 1;
  return c.lap * CPS.length + c.cp + clamp(1 - Math.hypot(nx.x - c.x, nx.z - c.z) / seg, 0, 1);
}
export const ranking = () => race.racers.slice().sort((a, b) => progress(b) - progress(a));

function aiInput(c, dt) {
  const cp = CPS[c.cp], nx = CPS[(c.cp + 1) % CPS.length], tx = cp.x + c.aiOff.x, tz = cp.z + c.aiOff.z;
  c.stats.max = c.base.max * (1 + clamp((progress(race.player) - progress(c)) * 0.05, -0.08, 0.12)); // rubber band
  const want = Math.atan2(tx - c.x, tz - c.z), turn = Math.abs(wrapA(Math.atan2(nx.x - cp.x, nx.z - cp.z) - want));
  const inp = driveTo(c, tx, tz, c.stats.max + (19 - c.stats.max) * clamp(turn / (Math.PI / 2), 0, 1), dt);
  if (Math.abs(inp.diff) < 0.12 && inp.d > 170 && c.nitro > 0.25) inp.nitro = true;
  if (c.longStuck > 7) { // teleport back to the last checkpoint
    c.longStuck = 0; const p = CPS[(c.cp + CPS.length - 1) % CPS.length]; Object.assign(c, { x: p.x, z: p.z, vx: 0, vz: 0, h: Math.atan2(cp.x - p.x, cp.z - p.z) });
  }
  return inp;
}

// events: callback(type, data) → 'cp', 'lap', 'finish', 'countdown'
export function updateRace(dt, playerVeh, onEvent) {
  race.cooldown -= dt;
  const inStart = playerVeh && Math.hypot(playerVeh.x - RACE_START.x, playerVeh.z - RACE_START.z) < 6;
  startMarker.visible = race.state === 'idle';
  if (race.state === 'idle') {
    if (inStart && race.cooldown <= 0 && Math.abs(playerVeh.speed) < 12) { startRace(playerVeh); onEvent('start'); }
    return;
  }
  if (!playerVeh || playerVeh !== race.player) { onEvent('quit'); endRace(); return; } // left the car = forfeit

  if (race.state === 'countdown') {
    race.countdown -= dt;
    onEvent('countdown', race.countdown > 0.6 ? String(Math.ceil(race.countdown - 0.6)) : 'GO!');
    for (const v of race.racers) if (v !== race.player) updateVehicle(v, NO_INPUT, dt);
    if (race.countdown <= 0.6) race.state = 'race';
  } else {
    race.time += dt;
    for (const v of race.racers) if (v !== race.player) updateVehicle(v, aiInput(v, dt), dt);
    for (const c of race.racers) {
      if (c.finished && c !== race.player) continue;
      const cp = CPS[c.cp], R = c === race.player ? 15 : 13;
      if ((c.x - cp.x) ** 2 + (c.z - cp.z) ** 2 > R * R) continue;
      c.cp++;
      if (c === race.player) { beep(660, 0.08, 'triangle', 0.15); beep(990, 0.12, 'triangle', 0.15, 0.07); }
      if (c.cp >= CPS.length) {
        c.cp = 0; c.lap++;
        if (c === race.player) { race.bestLap = Math.min(race.bestLap, race.time - race.lastLap); race.lastLap = race.time; }
        if (c.lap >= LAPS && !c.finished) {
          c.finished = true; c.finishTime = race.time; race.finishOrder.push(c);
          if (c === race.player && race.state === 'race') {
            race.state = 'done';
            const place = race.finishOrder.indexOf(c) + 1;
            race.result = { place, pay: [5000, 2000, 800, 0][place - 1], time: race.time, best: race.bestLap };
            onEvent('finish', race.result);
          }
        } else if (c === race.player) onEvent('lap', c.lap);
      } else if (c === race.player) onEvent('cp', c.cp);
    }
    if (race.state === 'done') { race.doneT = (race.doneT || 0) + dt; if (race.doneT > 6) { race.doneT = 0; endRace(); return; } }
  }
  // markers
  const pc = race.player, cp = CPS[pc.cp], final = pc.cp === CPS.length - 1 && pc.lap === LAPS - 1;
  cpMarker.visible = race.state !== 'done'; cpMarker.position.set(cp.x, 0, cp.z);
  cpMarker.userData.mats.forEach((m) => m.color.setHex(final ? 0xff3030 : 0xffd23f));
  cpMarker.userData.ring.scale.setScalar(1 + 0.05 * Math.sin(performance.now() * 0.006));
  arrow.visible = cpMarker.visible; arrow.material.color.setHex(final ? 0xff3030 : 0xffd23f);
  arrow.position.set(pc.x, (pc.y || 0) + 4.4 + Math.sin(performance.now() * 0.005) * 0.2, pc.z);
  arrow.rotation.y = Math.atan2(cp.x - pc.x, cp.z - pc.z);
}
export const raceCheckpoint = () => (race.state === 'countdown' || race.state === 'race') ? CPS[race.player.cp] : null;
