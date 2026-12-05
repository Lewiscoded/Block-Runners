// ============================================================
//  world.js — ambient life: traffic cars that follow lanes and
//  pedestrians walking the sidewalks. Each player simulates their
//  own traffic and peds (they are not synced online).
// ============================================================
import * as THREE from 'three';
import { N, HALF, roadPos, pick } from './config.js';
import { scene } from './engine.js';
import { makeCarMesh, syncVehicle } from './cars.js';
import { pedBlocks, CAR_COLORS } from './city.js';

// ---------------- traffic ----------------
export const traffic = [];
const LIM = HALF + 10, TYPES = ['sedan', 'sedan', 'van', 'pickup', 'muscle', 'lowrider'];

function placeTraffic(t) {
  if (t.axis === 'x') { t.x = t.s; t.z = roadPos(t.k) + 5 * t.dir + t.push; t.h = t.dir > 0 ? Math.PI / 2 : -Math.PI / 2; t.vx = t.dir * t.v; t.vz = 0; }
  else { t.x = roadPos(t.k) - 5 * t.dir + t.push; t.z = t.s; t.h = t.dir > 0 ? 0 : Math.PI; t.vx = 0; t.vz = t.dir * t.v; }
  t.speed = t.v;
}
// Put a traffic car on a random lane, far from (avoidX, avoidZ)
function spawnTraffic(avoidX = 0, avoidZ = 0) {
  const type = pick(TYPES), color = pick(CAR_COLORS);
  const t = Object.assign(makeCarMesh(type, color), {
    type, color, axis: 'x', k: 0, dir: 1, s: 0, base: type === 'lowrider' ? 8 : 11 + Math.random() * 8,
    v: 0, push: 0, stun: 0, hitCd: 0, waitT: 0, ignoreT: 0, x: 0, z: 0, h: 0, y: 0, vx: 0, vz: 0, speed: 0, steer: 0, slip: 0, hopY: 0, hopV: 0,
  });
  for (let tries = 0; tries < 20; tries++) {
    t.axis = Math.random() < 0.5 ? 'x' : 'z'; t.k = (Math.random() * (N + 1)) | 0; t.dir = Math.random() < 0.5 ? 1 : -1; t.s = (Math.random() * 2 - 1) * LIM;
    placeTraffic(t);
    if (Math.hypot(t.x - avoidX, t.z - avoidZ) > 90) break;
  }
  t.v = t.base; placeTraffic(t);
  traffic.push(t);
  return t;
}
export function initTraffic(count, avoidX, avoidZ) { for (let i = 0; i < count; i++) spawnTraffic(avoidX, avoidZ); }

// Remove a traffic car (e.g. you carjacked it) and spawn a new one elsewhere.
export function removeTraffic(t, px, pz) {
  scene.remove(t.mesh); traffic.splice(traffic.indexOf(t), 1);
  spawnTraffic(px, pz);
}

// obstacles: things traffic should brake for — [{x, z}]
export function updateTraffic(dt, obstacles) {
  for (const t of traffic) {
    const fx = Math.sin(t.h), fz = Math.cos(t.h);
    let blocked = false;
    if (t.ignoreT > 0) t.ignoreT -= dt;
    else {
      const check = (o) => {
        if (o === t) return;
        const rx = o.x - t.x, rz = o.z - t.z, ahead = rx * fx + rz * fz, lat = Math.abs(rx * fz - rz * fx);
        if (ahead > 0 && ahead < 11 && lat < 2.6) blocked = true;
      };
      for (const o of obstacles) check(o);
      for (const o of traffic) check(o);
    }
    if (blocked) { t.v = Math.max(0, t.v - 30 * dt); t.waitT += dt; if (t.waitT > 4) { t.ignoreT = 1.5; t.waitT = 0; } }
    else if (t.stun > 0) { t.stun -= dt; t.v *= Math.exp(-3 * dt); }
    else { t.v += (t.base - t.v) * dt * 0.6; t.waitT = 0; }
    t.hitCd -= dt;
    t.s += t.dir * t.v * dt;
    if (t.s > LIM) t.s = -LIM; if (t.s < -LIM) t.s = LIM;
    t.push *= Math.exp(-0.6 * dt);
    placeTraffic(t);
    // lowriders bounce now and then
    if (t.type === 'lowrider' && t.hopY === 0 && Math.random() < dt * 0.15) t.hopV = 4;
    syncVehicle(t, dt);
  }
}
// Called when something hits a traffic car: it stops and gets shoved sideways.
export function shoveTraffic(t, nx, nz, force) {
  t.stun = 1.5;
  t.push = Math.max(-4, Math.min(4, t.push + (t.axis === 'x' ? -nz : -nx) * Math.min(3, force * 0.15)));
}

// ---------------- pedestrians ----------------
const PED_COUNT = 110;
const pedBodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.9, 3, 6), new THREE.MeshStandardMaterial({ roughness: 0.85 }), PED_COUNT);
const pedHeads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.85 }), PED_COUNT);
pedBodies.castShadow = true;
export const peds = [];
export function initPeds() {
  scene.add(pedBodies, pedHeads);
  for (let k = 0; k < PED_COUNT; k++) {
    pedBodies.setColorAt(k, new THREE.Color(pick([0xffffff, 0x1a1a1a, 0x2a4a8a, 0x8a2a2a, 0x3a6a3a, 0xd8c8a0, 0x6a6a6a, 0xd85a2a])));
    pedHeads.setColorAt(k, new THREE.Color(pick([0x5a3a28, 0x8a5a3a, 0xc89a78, 0x3a2418, 0xe0b898])));
    peds.push({ b: pick(pedBlocks), t: Math.random() * 200, sp: (0.9 + Math.random() * 0.9) * (Math.random() < 0.5 ? 1 : -1), ph: Math.random() * 6,
      x: 0, z: 0, y: 0, down: 0, vx: 0, vy: 0, vz: 0, spin: 0, flee: 0 });
  }
}
const dummy = new THREE.Object3D();
// Knock a ped flying (hit by a car). Returns true if it was standing.
export function knockPed(p, vx, vz) {
  if (p.down > 0) return false;
  p.down = 5; p.vx = vx * 0.7; p.vz = vz * 0.7; p.vy = 4 + Math.hypot(vx, vz) * 0.12; p.spin = (Math.random() - 0.5) * 12;
  return true;
}
// Make peds near (x,z) run away (gunshots later, honks now)
export function scarePeds(x, z, radius) { for (const p of peds) if (Math.hypot(p.x - x, p.z - z) < radius) p.flee = 4; }

export function updatePeds(dt, now) {
  peds.forEach((p, k) => {
    if (p.down > 0) {
      p.down -= dt; p.vy -= 18 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y = Math.max(0, p.y + p.vy * dt);
      if (p.y === 0) { p.vx *= 0.85; p.vz *= 0.85; p.spin *= 0.85; }
      dummy.position.set(p.x, 0.45 + p.y, p.z); dummy.rotation.set(Math.PI / 2, (p.spin * (5 - p.down)) % 6.28, 0);
      dummy.updateMatrix(); pedBodies.setMatrixAt(k, dummy.matrix);
      dummy.position.set(p.x + Math.sin(dummy.rotation.y) * 0.95, 0.45 + p.y, p.z + Math.cos(dummy.rotation.y) * 0.95); dummy.updateMatrix(); pedHeads.setMatrixAt(k, dummy.matrix);
      if (p.down <= 0) { p.b = pick(pedBlocks); p.t = Math.random() * 200; p.y = 0; } // "respawn" on another block
      return;
    }
    const speed = p.flee > 0 ? 5 : 1;
    if (p.flee > 0) p.flee -= dt;
    const b = p.b, x0 = b.x0 + 1.3, x1 = b.x1 - 1.3, z0 = b.z0 + 1.3, z1 = b.z1 - 1.3, w = x1 - x0, d = z1 - z0, P = 2 * (w + d);
    p.t = (((p.t + p.sp * speed * dt) % P) + P) % P;
    const t = p.t; let hx, hz;
    if (t < w) { p.x = x0 + t; p.z = z0; hx = 1; hz = 0; } else if (t < w + d) { p.x = x1; p.z = z0 + t - w; hx = 0; hz = 1; }
    else if (t < 2 * w + d) { p.x = x1 - (t - w - d); p.z = z1; hx = -1; hz = 0; } else { p.x = x0; p.z = z1 - (t - 2 * w - d); hx = 0; hz = -1; }
    const bob = Math.abs(Math.sin(now * 0.008 * Math.abs(p.sp) * speed + p.ph)) * 0.08;
    dummy.position.set(p.x, 0.3 + 0.74 + bob, p.z); dummy.rotation.set(0, Math.atan2(hx * p.sp, hz * p.sp), 0);
    dummy.updateMatrix(); pedBodies.setMatrixAt(k, dummy.matrix);
    dummy.position.y += 0.95; dummy.updateMatrix(); pedHeads.setMatrixAt(k, dummy.matrix);
  });
  pedBodies.instanceMatrix.needsUpdate = true; pedHeads.instanceMatrix.needsUpdate = true;
}
