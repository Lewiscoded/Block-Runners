// ============================================================
//  game.js — ties everything together: the player (on foot and
//  driving), menus, collisions, camera and the main loop.
// ============================================================
import * as THREE from 'three';
import { SPAWN, roadPos, clamp, wrapA, WORLD_LIMIT, isTouch, RACE_START, RACE_LAPS } from './config.js';
import { scene, camera, render, applyTOD, nextTOD, timeOfDay, followSun, registry } from './engine.js';
import { buildCity, groundAt, nearbyColliders, parkedCars, hideParked } from './city.js';
import { vehicles, createVehicle, removeVehicle, updateVehicle, collideVehicleWorld, collidePair, syncVehicle, doorPoint, SEAT, SEAT_DROP, NO_INPUT } from './cars.js';
import { Character, DEFAULT_LOOK, makeNameTag } from './character.js';
import { traffic, initTraffic, updateTraffic, removeTraffic, shoveTraffic, peds, initPeds, updatePeds, knockPed, scarePeds } from './world.js';
import { wanted, cops, addHeat, clearWanted, updatePolice, nearestCop, stars } from './police.js';
import { race, updateRace, ranking, raceCheckpoint, endRace } from './races.js';
import * as H from './hud.js';
import * as I from './input.js';
import { initAudio, updateAudio, beep, horn, thud, sound } from './audio.js';
import { net, connect, updateRemotes, remoteObstacles, sendState, sendChat, sendLook, sendHorn, playerCount } from './network.js';
import { openCreator, RIDE_PAINTS } from './creator.js';

const $ = (id) => document.getElementById(id);

// ---------------- build the world ----------------
buildCity();
applyTOD('sunset');
initPeds();
initTraffic(22, SPAWN.x, SPAWN.z);
I.setupTouch();

// ---------------- saved profile ----------------
const store = {
  get(k, d) { try { const v = localStorage.getItem('br_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('br_' + k, JSON.stringify(v)); } catch (e) {} },
};
const profile = {
  name: store.get('name', 'Player' + ((Math.random() * 900 + 100) | 0)),
  look: { ...DEFAULT_LOOK, ...store.get('look', {}) },
  ride: store.get('ride', { type: 'muscle', color: RIDE_PAINTS[0] }),
  cash: store.get('cash', 500),
};
const addCash = (n) => { profile.cash = Math.max(0, profile.cash + n); store.set('cash', profile.cash); };

// ---------------- the local player ----------------
const P = {
  char: new Character(profile.look), x: SPAWN.x, y: 0.3, z: SPAWN.z, h: SPAWN.h,
  vx: 0, vz: 0, vy: 0, onGround: true, health: 100, down: 0, veh: null, anim: 'idle', speed: 0, ownRide: null, hitCd: 0,
};
scene.add(P.char.root);
const spot = new THREE.SpotLight(0xfff0d8, 80, 100, 0.55, 0.6, 1.2), spotT = new THREE.Object3D();
spot.position.set(0, 1, 2.2); spotT.position.set(0, 0, 25); spot.target = spotT; registry.spot = spot;
applyTOD(timeOfDay.name);

let mode = 'menu';           // 'menu' | 'creator' | 'play'
let started = false;          // has the player hit PLAY once?
let deathT = 0, deathKind = null;
const cam = { yaw: SPAWN.h, pitch: 0.2, idleT: 0, hood: false, menuAng: 0, crYaw: 0 };

function spawnOwnRide() {
  if (P.ownRide && P.ownRide !== P.veh) removeVehicle(P.ownRide);
  if (P.ownRide === P.veh && P.veh) return;
  P.ownRide = createVehicle(profile.ride.type, profile.ride.color, SPAWN.x - 3, roadPos(1) - 7.5, -Math.PI / 2);
  P.ownRide.isOwn = true;
}
function respawn() {
  if (P.veh) exitVehicle(true);
  Object.assign(P, { x: SPAWN.x, z: SPAWN.z, y: 0.3, h: SPAWN.h, vx: 0, vz: 0, vy: 0, health: 100, down: 0 });
  cam.yaw = SPAWN.h;
  if (!P.ownRide || Math.hypot(P.ownRide.x - SPAWN.x, P.ownRide.z - SPAWN.z) > 40 || P.ownRide.driver) spawnOwnRide();
}

// ---------------- getting in and out of cars ----------------
function findEnterable() {
  let best = null, bd = 3.8;
  const consider = (kind, obj, x, z, max = 3.8) => { const d = Math.hypot(P.x - x, P.z - z); if (d < Math.min(bd, max)) { bd = d; best = { kind, obj }; } };
  for (const v of vehicles) if (!v.driver) consider('vehicle', v, v.x, v.z);
  for (const p of parkedCars) if (!p.taken) consider('parked', p, p.x, p.z);
  for (const t of traffic) if (t.v < 7) consider('traffic', t, t.x, t.z, 3.6);
  return best;
}
function enterVehicle(c) {
  let v;
  if (c.kind === 'parked') {
    hideParked(c.obj); v = createVehicle(c.obj.type, c.obj.color, c.obj.x, c.obj.z, c.obj.h); v.y = 0.3;
  } else if (c.kind === 'traffic') {
    const t = c.obj; v = createVehicle(t.type, t.color, t.x, t.z, t.h); v.vx = t.vx; v.vz = t.vz;
    removeTraffic(t, P.x, P.z); addHeat(0.55); scarePeds(P.x, P.z, 25); H.sub('<b>Carjacked!</b>');
  } else v = c.obj;
  if (v.isCop) { addHeat(1.2); cops.splice(cops.indexOf(v), 1); v.isCop = false; }
  v.driver = 'player'; v.lastUsed = performance.now(); P.veh = v;
  v.mesh.add(spot, spotT); cam.yaw = v.h; cam.idleT = 2;
  beep(180, 0.12, 'square', 0.05);
}
function exitVehicle(silent = false) {
  const v = P.veh; if (!v) return;
  const dp = doorPoint(v);
  Object.assign(P, { x: dp.x, z: dp.z, y: groundAt(dp.x, dp.z), h: v.h, vy: 0 });
  if (!silent && Math.abs(v.speed) > 8) { P.down = 1.6; P.health -= 8; P.vx = v.vx * 0.6; P.vz = v.vz * 0.6; } else { P.vx = P.vz = 0; }
  v.driver = null; v.lastUsed = performance.now(); v.mesh.remove(spot, spotT);
  P.veh = null; cam.yaw = v.h;
}
// keep the world from filling up with abandoned cars
function cleanupVehicles() {
  const loose = vehicles.filter((v) => !v.driver && !v.isOwn && Math.hypot(v.x - P.x, v.z - P.z) > 50);
  if (loose.length > 8) removeVehicle(loose.sort((a, b) => a.lastUsed - b.lastUsed)[0]);
}

// ---------------- on-foot movement ----------------
const carCircles = (x, z, h) => [[x + Math.sin(h) * 1.25, z + Math.cos(h) * 1.25], [x - Math.sin(h) * 1.25, z - Math.cos(h) * 1.25]];
function knockPlayer(vx, vz, dmg) {
  if (P.down > 0 || P.hitCd > 0) return;
  P.down = 2.2; P.hitCd = 2.5; P.vx = vx * 0.7; P.vz = vz * 0.7; P.vy = 4; P.health -= dmg; thud(20); shake = 0.8;
}
function updateFoot(dt) {
  const inp = deathT > 0 ? { mx: 0, my: 0, sprint: false, jump: false } : I.footInput();
  P.hitCd -= dt;
  if (P.down > 0) { P.down -= dt; inp.mx = inp.my = 0; inp.jump = false; }
  // camera-relative movement
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), rx = -fz, rz = fx;
  let mx = fx * inp.my + rx * inp.mx, mz = fz * inp.my + rz * inp.mx;
  const mlen = Math.hypot(mx, mz), top = inp.sprint ? 6.8 : 2.4;
  let tvx = 0, tvz = 0;
  if (mlen > 0.08) { tvx = (mx / mlen) * top * Math.min(1, mlen); tvz = (mz / mlen) * top * Math.min(1, mlen); P.h += wrapA(Math.atan2(mx, mz) - P.h) * Math.min(1, dt * 12); }
  const acc = P.down > 0 ? 2 : P.onGround ? 14 : 3;
  P.vx += (tvx - P.vx) * Math.min(1, dt * acc); P.vz += (tvz - P.vz) * Math.min(1, dt * acc);
  if (inp.jump && P.onGround && P.down <= 0) { P.vy = 5.4; P.onGround = false; }
  P.vy -= 18 * dt; P.x += P.vx * dt; P.z += P.vz * dt; P.y += P.vy * dt;
  const g = groundAt(P.x, P.z);
  if (P.y <= g) { P.y = g; P.vy = 0; P.onGround = true; } else if (P.y > g + 0.05) P.onGround = false;

  // walls & props
  const r = 0.35;
  for (const b of nearbyColliders(P.x, P.z, 1)) {
    if (b.y1 < P.y + 0.35) continue;
    const px = clamp(P.x, b.x0, b.x1), pz = clamp(P.z, b.z0, b.z1), dx = P.x - px, dz = P.z - pz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d < 1e-4) { const pen = [P.x - b.x0, b.x1 - P.x, P.z - b.z0, b.z1 - P.z], m = pen.indexOf(Math.min(...pen)); if (m === 0) P.x = b.x0 - r; else if (m === 1) P.x = b.x1 + r; else if (m === 2) P.z = b.z0 - r; else P.z = b.z1 + r; }
    else { P.x = px + (dx / d) * r; P.z = pz + (dz / d) * r; }
  }
  // cars: push out, and get run over if they're moving
  const bump = (x, z, h, vx, vz) => {
    for (const [cx, cz] of carCircles(x, z, h)) {
      const dx = P.x - cx, dz = P.z - cz, d = Math.hypot(dx, dz), R = 1.1 + r;
      if (d >= R || d < 1e-4) continue;
      P.x = cx + (dx / d) * R; P.z = cz + (dz / d) * R;
      const sp = Math.hypot(vx, vz); if (sp > 5) knockPlayer(vx + (dx / d) * 3, vz + (dz / d) * 3, (sp - 5) * 4);
    }
  };
  for (const v of vehicles) bump(v.x, v.z, v.h, v.vx, v.vz);
  for (const t of traffic) bump(t.x, t.z, t.h, t.vx, t.vz);
  for (const p of parkedCars) if (!p.taken) bump(p.x, p.z, p.h, 0, 0);
  for (const o of remoteObstacles()) {
    if (o.car) bump(o.x, o.z, o.remote.h, o.vx, o.vz);
    else { const dx = P.x - o.x, dz = P.z - o.z, d = Math.hypot(dx, dz); if (d < 0.7 && d > 1e-4) { P.x = o.x + (dx / d) * 0.7; P.z = o.z + (dz / d) * 0.7; } }
  }
  P.x = clamp(P.x, -WORLD_LIMIT, WORLD_LIMIT); P.z = clamp(P.z, -WORLD_LIMIT, WORLD_LIMIT);
  P.speed = Math.hypot(P.vx, P.vz);
  P.anim = P.down > 0 ? 'down' : !P.onGround ? 'jump' : P.speed > 4 ? 'run' : P.speed > 0.4 ? 'walk' : 'idle';
}

// ---------------- driving ----------------
let shake = 0;
function updateDriving(dt) {
  const v = P.veh;
  const frozen = deathT > 0 || race.state === 'countdown';
  const inp = frozen ? NO_INPUT : I.driveInput();
  updateVehicle(v, inp, dt);
  P.throttle = inp.throttle;
  P.x = v.x; P.z = v.z; P.y = v.y; P.h = v.h; P.speed = v.speed; P.anim = 'drive';
}

// ---------------- collisions between everything ----------------
function collideAll() {
  for (const v of vehicles) {
    const hit = collideVehicleWorld(v);
    if (v === P.veh && hit > 6) { thud(hit); shake = Math.min(1.2, shake + hit * 0.03); }
  }
  for (let a = 0; a < vehicles.length; a++) for (let b = a + 1; b < vehicles.length; b++) {
    const A = vehicles[a], B = vehicles[b], hit = collidePair(A, B);
    if (hit > 4 && (A === P.veh || B === P.veh)) {
      thud(hit); shake = Math.min(1.2, shake + hit * 0.03);
      if (A.isCop || B.isCop) addHeat(0.3);
    }
  }
  const remotes = remoteObstacles();
  for (const v of vehicles) {
    for (const t of traffic) {
      const before = Math.hypot(v.vx, v.vz), hit = collidePair(v, t, 2.1, 2.1, true);
      if (hit > 0) {
        const d = Math.hypot(v.x - t.x, v.z - t.z) || 1; shoveTraffic(t, (v.x - t.x) / d, (v.z - t.z) / d, hit);
        if (v === P.veh && hit > 4) { thud(hit); shake = Math.min(1.2, shake + hit * 0.03); if (t.hitCd <= 0) { addHeat(0.45); t.hitCd = 1; horn(0.6); } }
      }
    }
    for (const o of remotes) if (o.car) { const hit = collidePair(v, o, 2.1, 2.1, true); if (hit > 4 && v === P.veh) { thud(hit); shake = Math.min(1.2, shake + hit * 0.03); } }
    if (Math.abs(v.speed) > 4) for (const p of peds) {
      if (Math.abs(p.x - v.x) > 3 || Math.abs(p.z - v.z) > 3) continue;
      if (Math.hypot(p.x - v.x, p.z - v.z) < 1.9 && knockPed(p, v.vx, v.vz) && v === P.veh) { addHeat(0.6); thud(8); scarePeds(p.x, p.z, 20); }
    }
  }
}

// ---------------- busted / wasted ----------------
function startDeath(kind) {
  if (deathT > 0) return;
  deathKind = kind; deathT = 3;
  if (kind === 'busted') { H.big('BUSTED', 'red'); addCash(-500); H.sub('-$500 bail'); if (P.veh) { P.veh.vx *= 0.2; P.veh.vz *= 0.2; } }
  else { H.big('WASTED', 'red'); addCash(-100); H.sub('-$100 hospital bill'); P.down = 3; }
  if (race.state !== 'idle') endRace();
  beep(160, 0.6, 'sawtooth', 0.12);
}
function updateDeath(dt) {
  if (deathT <= 0) return;
  deathT -= dt;
  if (deathT <= 0) { clearWanted(); respawn(); H.big(''); }
}

// ---------------- camera ----------------
const camGoal = new THREE.Vector3(), lookAt = new THREE.Vector3();
function cameraBlocked(tx, ty, tz, x, y, z) {
  // march from the target toward the camera; stop before entering a building
  let t = 1;
  for (let s = 1; s <= 10; s++) {
    const f = s / 10, px = tx + (x - tx) * f, py = ty + (y - ty) * f, pz = tz + (z - tz) * f;
    for (const b of nearbyColliders(px, pz, 0.3)) if (px > b.x0 - 0.3 && px < b.x1 + 0.3 && pz > b.z0 - 0.3 && pz < b.z1 + 0.3 && py < b.y1 + 0.3) { t = Math.max(0.15, (s - 1) / 10); return t; }
  }
  return t;
}
function updateCamera(dt) {
  if (mode === 'menu' || mode === 'creator') {
    // slow orbit for the title screen, close turntable for the creator
    cam.menuAng += dt * (mode === 'creator' ? 0 : 0.08);
    if (mode === 'creator') {
      const fx = Math.sin(cam.crYaw), fz = Math.cos(cam.crYaw);
      camera.position.set(P.x + fx * 3.4 + -fz * 0.8, P.y + 1.35, P.z + fz * 3.4 + fx * 0.8); camera.lookAt(P.x - fz * 0.5, P.y + 1.0, P.z + fx * 0.5);
    } else {
      camera.position.set(P.x + Math.cos(cam.menuAng) * 30, 10 + Math.sin(cam.menuAng * 0.7) * 3, P.z + Math.sin(cam.menuAng) * 30); camera.lookAt(P.x, 1.5, P.z);
    }
    camera.fov = 55; camera.updateProjectionMatrix(); return;
  }
  const moved = Math.abs(I.look.dx) + Math.abs(I.look.dy) > 0;
  cam.yaw -= I.look.dx * 0.0026; cam.pitch = clamp(cam.pitch + I.look.dy * 0.002, -0.35, 1.1);
  const v = P.veh;
  let tx, ty, tz, dist;
  if (v) {
    if (moved) cam.idleT = 0; else cam.idleT += dt;
    if (cam.idleT > 1.2) { // swing back behind the car
      const behind = Math.abs(v.speed) > 1 && v.speed < 0 ? v.h + Math.PI : v.h;
      cam.yaw += wrapA(behind - cam.yaw) * Math.min(1, dt * 3); cam.pitch += (0.2 - cam.pitch) * Math.min(1, dt * 2);
    }
    const sp = Math.abs(v.speed); tx = v.x; ty = v.y + 1.4 + v.hopY; tz = v.z; dist = 8 + sp * 0.04;
    if (cam.hood) {
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      camera.position.set(v.x + fx * 0.4, v.y + 1.45 + v.hopY, v.z + fz * 0.4); camera.lookAt(v.x + fx * 20, v.y + 1.2, v.z + fz * 20);
    }
    const fov = 64 + sp * 0.2 + (v.nitroOn ? 9 : 0); camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
  } else {
    tx = P.x; ty = P.y + 1.55; tz = P.z; dist = 4.4;
    camera.fov += (62 - camera.fov) * Math.min(1, dt * 4);
  }
  camera.updateProjectionMatrix();
  if (v && cam.hood) return;
  const cp = Math.cos(cam.pitch);
  let cx = tx - Math.sin(cam.yaw) * cp * dist, cy = ty + Math.sin(cam.pitch) * dist, cz = tz - Math.cos(cam.yaw) * cp * dist;
  const t = cameraBlocked(tx, ty, tz, cx, cy, cz);
  cx = tx + (cx - tx) * t; cy = ty + (cy - ty) * t; cz = tz + (cz - tz) * t;
  camGoal.set(cx, Math.max(cy, 0.4), cz);
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * (v ? 9 : 14)));
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake * 0.6; shake = Math.max(0, shake - dt * 3); }
  lookAt.set(tx, ty, tz); camera.lookAt(lookAt);
}

// ---------------- place the player's body ----------------
function syncPlayer(dt) {
  const v = P.veh;
  if (v) {
    const seat = SEAT[v.type] || SEAT.sedan, s = Math.sin(v.h), c = Math.cos(v.h);
    P.char.root.position.set(v.x + c * seat[0] + s * seat[2], v.y + v.hopY + seat[1] - SEAT_DROP, v.z - s * seat[0] + c * seat[2]);
    P.char.root.rotation.y = v.h; P.char.animate(dt, 'drive');
  } else {
    P.char.root.position.set(P.x, P.y, P.z); P.char.root.rotation.y = P.h;
    P.char.animate(dt, P.anim, P.speed);
  }
}

// ---------------- HUD ----------------
let hudT = 0;
const fmt = (t) => (isFinite(t) ? `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}` : '--');
function updateHUD(dt, now) {
  H.tickHUD(dt);
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.05;
    H.setCash(profile.cash);
    H.setStars(stars(), wanted.evadeT > 0.5);
    H.setHealth(P.health / 100);
    H.setSpeed(P.veh ? Math.abs(P.veh.speed) * 2.237 : null, P.veh ? P.veh.nitro : 0);
    if (race.state === 'race' || race.state === 'countdown' || race.state === 'done') {
      const pos = ranking().indexOf(race.player) + 1;
      H.setRace({ pos, lap: `${Math.min(race.player.lap + 1, RACE_LAPS)}/${RACE_LAPS}`, time: fmt(race.time) });
    } else H.setRace(null);
    // interaction prompt
    let pr = null;
    if (deathT <= 0 && mode === 'play') {
      if (!P.veh) { const e = findEnterable(); if (e) pr = `${isTouch ? 'Tap <b>ENTER</b>' : 'Press <b>F</b>'} to ${e.kind === 'traffic' ? 'jack this car' : 'get in'}`; }
      else if (race.state === 'idle' && Math.hypot(P.veh.x - RACE_START.x, P.veh.z - RACE_START.z) < 40) pr = 'Drive into the <b>blue marker</b> to start a street race';
    }
    H.prompt(pr);
    H.setNet(net.status === 'online' ? `ONLINE · ${playerCount()} in the hood` : net.status === 'connecting' ? 'Connecting…' : 'SOLO (offline)');
    document.body.classList.toggle('driving', !!P.veh);
  }
  const blips = [];
  const cp = raceCheckpoint();
  if (cp) blips.push({ x: cp.x, z: cp.z, color: '#ffd23f', size: 6, edge: true, shape: 'sq' });
  if (race.state === 'idle') blips.push({ x: RACE_START.x, z: RACE_START.z, color: '#3fa0ff', size: 7, edge: true, shape: 'sq', label: 'R' });
  for (const v of race.racers) if (v !== race.player) blips.push({ x: v.x, z: v.z, color: '#' + v.paint.color.getHexString(), size: 3.5 });
  const fl = Math.sin(now * 0.02) > 0;
  for (const c of cops) blips.push({ x: c.x, z: c.z, color: fl ? '#ff3030' : '#3050ff', size: 4.5, edge: true });
  for (const p of net.players.values()) if (p.char.root.visible) blips.push({ x: p.x, z: p.z, color: '#ff9a3c', size: 4.5, edge: true });
  if (P.ownRide && P.ownRide !== P.veh) blips.push({ x: P.ownRide.x, z: P.ownRide.z, color: '#41b04f', size: 4, shape: 'sq' });
  H.drawRadar({ x: P.x, z: P.z, h: P.veh ? P.veh.h : cam.yaw, speed: P.speed }, blips, stars() > 0, race.state !== 'idle', now);
}

// ---------------- race events ----------------
function onRaceEvent(type, data) {
  if (type === 'start') { H.sub('<b>STREET RACE</b> · 2 laps vs 3 drivers', 3); cam.idleT = 2; }
  else if (type === 'countdown') { if ($('big').textContent !== data) { H.big(data, data === 'GO!' ? 'gold' : ''); beep(data === 'GO!' ? 880 : 440, 0.25, 'triangle', 0.15); } }
  else if (type === 'cp') H.sub(`Checkpoint <b>${data}/10</b>`);
  else if (type === 'lap') H.sub(data === RACE_LAPS - 1 ? '<b>FINAL LAP</b>' : 'LAP ' + (data + 1));
  else if (type === 'finish') {
    addCash(data.pay);
    H.big(['1ST PLACE', '2ND PLACE', '3RD PLACE', '4TH PLACE'][data.place - 1], 'gold');
    H.sub(`${data.pay ? '<b>+$' + data.pay.toLocaleString() + '</b> · ' : ''}Time ${fmt(data.time)} · Best lap ${fmt(data.best)}`, 5);
    setTimeout(() => H.big(''), 3500);
  } else if (type === 'quit') { H.sub('Race abandoned'); H.big(''); }
}

// ---------------- chat ----------------
const chatIn = $('chatIn');
function openChat() { I.ui.typing = true; I.releaseMouse(); $('chatbox').classList.remove('hidden'); chatIn.value = ''; chatIn.focus(); }
function closeChat(sendIt) {
  if (sendIt && chatIn.value.trim()) { if (net.status === 'online') sendChat(chatIn.value.trim()); else H.chatLine(profile.name, chatIn.value.trim() + ' (offline)'); }
  I.ui.typing = false; chatIn.blur(); $('chatbox').classList.add('hidden');
}
chatIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeChat(true); } else if (e.key === 'Escape') closeChat(false); e.stopPropagation(); });
$('chatBtn').addEventListener('click', () => (I.ui.typing ? closeChat(true) : openChat()));

// ---------------- menus ----------------
function showMenu() {
  mode = 'menu'; I.ui.playing = false; I.releaseMouse(); H.showHUD(false);
  $('menu').classList.remove('hidden'); $('touch').classList.add('hidden');
  $('play').textContent = started ? 'RESUME' : 'HIT THE STREETS';
  $('nameIn').value = profile.name;
}
function startPlay() {
  initAudio();
  const nm = $('nameIn').value.replace(/[^\w \-.]/g, '').trim().slice(0, 16);
  if (nm && nm !== profile.name) { profile.name = nm; store.set('name', nm); }
  $('menu').classList.add('hidden'); if (isTouch) $('touch').classList.remove('hidden');
  H.showHUD(true); mode = 'play'; I.ui.playing = true;
  if (!started) {
    started = true; respawn();
    connect(profile.name, profile.look, {
      onChat: (name, text, mine) => H.chatLine(name, text, mine ? 'me' : ''),
      onSystem: (text) => H.chatLine('', text, 'sys'),
      onHorn: (x, z) => { const d = Math.hypot(x - P.x, z - P.z); if (d < 120) horn(1 - d / 120); },
    });
    H.chatLine('', isTouch ? 'Joystick to move · drag to look · ENTER to steal cars' : 'Click to look around · WASD move · F get in/out · Enter to chat', 'sys');
  }
}
function showCreator() {
  mode = 'creator'; $('menu').classList.add('hidden'); H.showHUD(false); $('touch').classList.add('hidden');
  if (P.veh) exitVehicle(true);
  cam.crYaw = P.h;
  openCreator(profile.look, profile.ride,
    (look, ride) => { P.char.setLook(look); profile.ride = ride; },
    (look, ride) => {
      profile.look = look; profile.ride = ride; store.set('look', look); store.set('ride', ride);
      P.char.setLook(look); sendLook(look);
      if (started && (!P.ownRide || P.ownRide.type !== ride.type || P.ownRide.color !== ride.color)) spawnOwnRide();
      showMenu();
    });
}
$('play').addEventListener('click', startPlay);
$('custom').addEventListener('click', showCreator);
$('tod').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { applyTOD(b.dataset.v); syncTodButtons(); } });
const syncTodButtons = () => document.querySelectorAll('#tod button').forEach((b) => b.classList.toggle('on', b.dataset.v === timeOfDay.name));
$('pauseBtn').addEventListener('click', showMenu);
syncTodButtons();

// ---------------- main loop ----------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  if (mode === 'play' && !I.ui.typing) {
    if (I.pressed('Escape') || I.pressed('KeyP')) showMenu();
    if (I.pressed('Enter') || I.pressed('KeyT')) { openChat(); }
    if (I.enterPressed() && deathT <= 0) { if (P.veh) exitVehicle(); else { const e = findEnterable(); if (e) enterVehicle(e); } }
    if (I.hornPressed()) { horn(); sendHorn(); scarePeds(P.x, P.z, 18); }
    if (I.pressed('KeyQ') && P.veh && P.veh.hopY === 0) P.veh.hopV = 6;
    if (I.pressed('KeyC')) cam.hood = !cam.hood;
    if (I.pressed('KeyN')) { nextTOD(); syncTodButtons(); }
    if (I.pressed('KeyM')) sound.muted = !sound.muted;
    if (I.pressed('KeyR') && race.state !== 'idle') { endRace(); H.sub('Race cancelled'); H.big(''); }
  }

  const steps = dt > 0.025 ? 2 : 1, h = dt / steps;
  for (let s = 0; s < steps; s++) {
    if (mode === 'play') { if (P.veh) updateDriving(h); else updateFoot(h); }
    for (const v of vehicles) if (!v.driver) updateVehicle(v, NO_INPUT, h);
    const target = { x: P.x, z: P.z, vx: P.veh ? P.veh.vx : P.vx, vz: P.veh ? P.veh.vz : P.vz, speed: P.speed, onFoot: !P.veh };
    if (updatePolice(h, target, mode === 'play' && deathT <= 0) === 'busted') startDeath('busted');
    if (mode === 'play') updateRace(h, P.veh, onRaceEvent); // paused = race frozen
    collideAll();
  }
  if (P.health <= 0 && deathT <= 0) startDeath('wasted');
  if (P.health < 100 && deathT <= 0) P.health = Math.min(100, P.health + dt * 1.5);
  updateDeath(dt);

  const obstacles = [P.veh || P, ...vehicles, ...remoteObstacles()];
  updateTraffic(dt, obstacles);
  updatePeds(dt, now);
  for (const v of vehicles) syncVehicle(v, dt);
  syncPlayer(dt);
  if (mode === 'creator') P.h += dt * 0.6;
  updateRemotes(dt);
  updateCamera(dt);
  followSun(P.x, P.z);
  cleanupVehicles();

  if (mode === 'play') {
    updateHUD(dt, now);
    sendState({
      x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), h: +(P.veh ? P.veh.h : P.h).toFixed(3),
      m: P.veh ? 1 : 0, a: ['idle', 'walk', 'run', 'jump', 'drive', 'down'].indexOf(P.anim), sp: +P.speed.toFixed(1),
      v: P.veh ? P.veh.type : '', c: P.veh ? P.veh.color : 0, st: P.veh ? +P.veh.steer.toFixed(2) : 0, hop: P.veh ? +P.veh.hopY.toFixed(2) : 0, w: stars(),
    });
  }
  updateAudio(!!P.veh && mode === 'play', P.veh ? P.veh.speed : 0, !!P.throttle && !!P.veh, P.veh?.nitroOn, nearestCop(P.x, P.z), now);
  render();
  I.endFrame();
}

spawnOwnRide();
$('loading').classList.add('hidden');
showMenu();
requestAnimationFrame(frame);
