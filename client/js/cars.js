// ============================================================
//  cars.js — car models, driving physics, AI steering helper
// ============================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, wrapA, WORLD_LIMIT } from './config.js';
import { scene, registry, timeOfDay } from './engine.js';
import { nearbyColliders, parkedCars, groundAt } from './city.js';

// ---------- models (boxes: [width, height, length, x, y, z]) ----------
const CAR_TYPES = {
  muscle:   { body: [[2.0, 0.55, 4.7, 0, 0.62, 0], [0.8, 0.14, 1.5, 0, 0.96, 1.3], [1.9, 0.08, 0.3, 0, 1.0, -2.2]], glass: [[1.72, 0.5, 1.9, 0, 1.13, -0.45]], r: 0.4, wx: 1.0, wz: 1.55, l: [0.7, 2.36, 0.75, -2.36] },
  sedan:    { body: [[1.9, 0.6, 4.5, 0, 0.66, 0]], glass: [[1.74, 0.58, 2.3, 0, 1.24, -0.2]], r: 0.37, wx: 0.95, wz: 1.45, l: [0.75, 2.26, 0.78, -2.26] },
  lowrider: { body: [[2.0, 0.42, 5.1, 0, 0.5, 0]], glass: [[1.8, 0.46, 2.3, 0, 0.94, -0.3]], r: 0.32, wx: 1.0, wz: 1.7, l: [0.55, 2.56, 0.55, -2.56] },
  van:      { body: [[2.1, 1.55, 4.8, 0, 1.2, 0]], glass: [[2.14, 0.5, 1.0, 0, 1.55, 1.9], [2.14, 0.45, 2.4, 0, 1.6, -0.5]], r: 0.42, wx: 1.0, wz: 1.6, l: [0.9, 2.41, 1.0, -2.41] },
  pickup:   { body: [[2.0, 0.7, 5.0, 0, 0.8, 0], [1.9, 0.5, 0.1, 0, 1.4, -2.45], [0.1, 0.5, 2.2, 0.95, 1.4, -1.4], [0.1, 0.5, 2.2, -0.95, 1.4, -1.4]], glass: [[1.85, 0.62, 1.6, 0, 1.46, 0.55]], r: 0.44, wx: 1.0, wz: 1.6, l: [0.85, 2.51, 0.9, -2.51] },
};
CAR_TYPES.cop = CAR_TYPES.sedan;
export const PARKED_TYPES = ['sedan', 'muscle', 'pickup', 'van', 'lowrider'];
export const RIDE_TYPES = ['muscle', 'lowrider', 'pickup', 'sedan', 'van'];
// Where the driver sits (local space) — used to place the character in the seat
// (local +x is the car's left side, where the driver sits)
export const SEAT_DROP = 0.7; // character root sits this far below the seat point so the head fits under the roof
export const SEAT = { muscle: [0.42, 0.18, -0.35], sedan: [0.42, 0.22, -0.2], cop: [0.42, 0.22, -0.2], lowrider: [0.42, -0.05, -0.3], van: [0.48, 0.6, 1.0], pickup: [0.45, 0.32, 0.5] };

export const STATS = {
  muscle:   { max: 63, acc: 26, brake: 46, grip: 7.5 },
  lowrider: { max: 56, acc: 22, brake: 44, grip: 8.5 },
  pickup:   { max: 60, acc: 25, brake: 44, grip: 7 },
  sedan:    { max: 58, acc: 23, brake: 46, grip: 8 },
  van:      { max: 50, acc: 19, brake: 40, grip: 7 },
  cop:      { max: 64, acc: 27, brake: 52, grip: 8.5 },
};

function boxAt(w, h, d, x, y, z) { return new THREE.BoxGeometry(w, h, d).translate(x, y, z); }
const geoCache = {};
export function carGeo(type) {
  if (geoCache[type]) return geoCache[type];
  const T = CAR_TYPES[type], [hy, hz, ty, tz] = T.l, r = T.r;
  const tire = () => new THREE.CylinderGeometry(r, r, 0.32, 12).rotateZ(Math.PI / 2);
  const W = [[T.wx, T.wz], [-T.wx, T.wz], [T.wx, -T.wz], [-T.wx, -T.wz]];
  return (geoCache[type] = {
    T, W,
    body: mergeGeometries(T.body.map((b) => boxAt(...b))),
    glass: mergeGeometries(T.glass.map((b) => boxAt(...b))),
    head: mergeGeometries([boxAt(0.45, 0.16, 0.06, 0.62, hy, hz), boxAt(0.45, 0.16, 0.06, -0.62, hy, hz)]),
    tail: mergeGeometries([boxAt(0.5, 0.14, 0.06, 0.65, ty, tz), boxAt(0.5, 0.14, 0.06, -0.65, ty, tz)]),
    wheel: mergeGeometries([tire(), new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.34, 10).rotateZ(Math.PI / 2)], true),
    allWheels: mergeGeometries(W.map(([x, z]) => tire().translate(x, r, z))),
  });
}
export const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a222c, metalness: 0.8, roughness: 0.15, transparent: true, opacity: 0.6 });
export const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.85 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 0.7, roughness: 0.3 });
const goldRim = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 0.8, roughness: 0.25 });
const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, metalness: 0.3, roughness: 0.4 });
registry.headMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

// Build the visual model. Returns the parts we animate.
export function makeCarMesh(type, color) {
  const G = carGeo(type), T = G.T, mesh = new THREE.Group(), body = new THREE.Group(); mesh.add(body);
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.32 });
  const tail = new THREE.MeshBasicMaterial({ color: 0xff1a1a });
  const bm = new THREE.Mesh(G.body, paint); bm.castShadow = true;
  body.add(bm, new THREE.Mesh(G.glass, glassMat), new THREE.Mesh(G.head, registry.headMat), new THREE.Mesh(G.tail, tail));
  const wheels = [], front = [];
  for (const [x, z] of G.W) {
    const pivot = new THREE.Group(); pivot.position.set(x, T.r, z); mesh.add(pivot);
    const w = new THREE.Mesh(G.wheel, [tireMat, type === 'lowrider' ? goldRim : rimMat]); pivot.add(w);
    wheels.push(w); if (z > 0) front.push(pivot);
  }
  const parts = { mesh, body, wheels, front, tail, paint };
  if (type === 'cop') {
    body.add(new THREE.Mesh(boxAt(1.93, 0.34, 2.1, 0, 0.6, -0.1), whiteMat));
    parts.red = new THREE.MeshBasicMaterial({ color: 0xff2020 }); parts.blue = new THREE.MeshBasicMaterial({ color: 0x2040ff });
    body.add(new THREE.Mesh(boxAt(0.62, 0.18, 0.35, -0.34, 1.62, -0.2), parts.red), new THREE.Mesh(boxAt(0.62, 0.18, 0.35, 0.34, 1.62, -0.2), parts.blue));
  }
  scene.add(mesh);
  return parts;
}

// ---------- vehicles with physics ----------
export const vehicles = []; // every drivable car in the world
export function createVehicle(type, color, x, z, h) {
  const v = Object.assign(makeCarMesh(type, color), {
    type, color, x, z, h, y: groundAt(x, z), vx: 0, vz: 0, speed: 0, slip: 0, steer: 0,
    nitro: 0.3, nitroOn: false, braking: false, hopY: 0, hopV: 0,
    stats: { ...STATS[type] }, base: { ...STATS[type] }, radius: 2.1,
    stuck: 0, revT: 0, longStuck: 0, driver: null, lastUsed: performance.now(),
  });
  vehicles.push(v);
  return v;
}
export function removeVehicle(v) {
  scene.remove(v.mesh);
  const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1);
}
export const NO_INPUT = { throttle: false, brake: false, steer: 0, handbrake: false, nitro: false };

// Arcade driving: split velocity into forward + sideways, grip kills sideways.
export function updateVehicle(c, inp, dt) {
  const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = -fz, rz = fx, st = c.stats;
  let fs = c.vx * fx + c.vz * fz, ls = c.vx * rx + c.vz * rz;
  c.nitroOn = inp.nitro && inp.throttle && c.nitro > 0.01 && fs > 5;
  const maxS = c.nitroOn ? st.max * 1.3 : st.max;
  if (inp.throttle) { if (fs < 0) fs += st.brake * dt; else if (fs < maxS) fs += st.acc * (c.nitroOn ? 1.9 : 1) * (1 - fs / maxS) * dt + 2 * dt; }
  c.braking = inp.brake && fs > 0.5;
  if (inp.brake) { if (fs > 0.5) fs -= st.brake * dt; else fs = Math.max(-16, fs - 14 * dt); }
  if (!inp.throttle && !inp.brake) fs -= fs * 0.3 * dt + Math.sign(fs) * Math.min(Math.abs(fs), 1.2 * dt);
  if (fs > maxS) fs -= (fs - maxS) * 1.5 * dt;
  if (c.nitroOn) c.nitro = Math.max(0, c.nitro - dt * 0.28);
  if (inp.handbrake) fs -= Math.sign(fs) * Math.min(Math.abs(fs), 5 * dt);
  ls *= Math.exp(-(inp.handbrake ? 1.5 : st.grip) * dt);
  if (Math.abs(ls) > 4.5 && Math.abs(fs) > 12) c.nitro = Math.min(1, c.nitro + dt * 0.22); // drifting fills nitro
  c.nitro = Math.min(1, c.nitro + dt * 0.012);
  c.steer += (inp.steer - c.steer) * Math.min(1, dt * 7);
  const sp = Math.abs(fs);
  let yaw = c.steer * 2.3 * Math.min(1, sp / 7) * (1 - 0.5 * Math.min(1, sp / st.max)) * (fs >= 0 ? 1 : -1);
  if (inp.handbrake) yaw *= 1.6;
  c.vx = fx * fs + rx * ls; c.vz = fz * fs + rz * ls; c.h += yaw * dt;
  c.x += c.vx * dt; c.z += c.vz * dt; c.speed = fs; c.slip = ls;
  c.y += (groundAt(c.x, c.z) - c.y) * Math.min(1, dt * 12); // ride up/down curbs
}

// Push a car out of buildings, parked cars and the map edge. Returns impact speed.
export function collideVehicleWorld(c) {
  const r = c.radius; let hit = 0;
  for (const b of nearbyColliders(c.x, c.z, r + 1)) {
    const px = clamp(c.x, b.x0, b.x1), pz = clamp(c.z, b.z0, b.z1);
    const dx = c.x - px, dz = c.z - pz, d2 = dx * dx + dz * dz; if (d2 >= r * r) continue;
    let nx, nz; const d = Math.sqrt(d2);
    if (d < 1e-4) {
      const pen = [c.x - b.x0, b.x1 - c.x, c.z - b.z0, b.z1 - c.z], m = pen.indexOf(Math.min(...pen));
      nx = m === 0 ? -1 : m === 1 ? 1 : 0; nz = m === 2 ? -1 : m === 3 ? 1 : 0;
      if (nx) c.x = (nx < 0 ? b.x0 : b.x1) + nx * r; else c.z = (nz < 0 ? b.z0 : b.z1) + nz * r;
    } else { nx = dx / d; nz = dz / d; c.x = px + nx * r; c.z = pz + nz * r; }
    const vn = c.vx * nx + c.vz * nz;
    if (vn < 0) { c.vx -= 1.3 * vn * nx; c.vz -= 1.3 * vn * nz; c.vx *= 0.88; c.vz *= 0.88; hit = Math.max(hit, -vn); }
  }
  for (const p of parkedCars) {
    if (p.taken) continue;
    const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz), R = r + 1.9;
    if (d >= R || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d; c.x = p.x + nx * R; c.z = p.z + nz * R;
    const vn = c.vx * nx + c.vz * nz;
    if (vn < 0) { c.vx -= 1.3 * vn * nx; c.vz -= 1.3 * vn * nz; c.vx *= 0.8; c.vz *= 0.8; hit = Math.max(hit, -vn); }
  }
  if (Math.abs(c.x) > WORLD_LIMIT) { c.x = Math.sign(c.x) * WORLD_LIMIT; c.vx *= -0.3; }
  if (Math.abs(c.z) > WORLD_LIMIT) { c.z = Math.sign(c.z) * WORLD_LIMIT; c.vz *= -0.3; }
  return hit;
}

// Car vs car (both move). Returns impact speed.
export function collidePair(A, B, ra = 2.1, rb = 2.1, bHeavy = false) {
  const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), R = ra + rb;
  if (d > R || d < 1e-4) return 0;
  const nx = dx / d, nz = dz / d, o = R - d;
  if (bHeavy) { A.x -= nx * o; A.z -= nz * o; } else { A.x -= (nx * o) / 2; A.z -= (nz * o) / 2; B.x += (nx * o) / 2; B.z += (nz * o) / 2; }
  const bvx = B.vx || 0, bvz = B.vz || 0, rel = (bvx - A.vx) * nx + (bvz - A.vz) * nz;
  if (rel >= 0) return 0;
  if (bHeavy) { A.vx += 1.3 * rel * nx; A.vz += 1.3 * rel * nz; A.vx *= 0.85; A.vz *= 0.85; }
  else { const j = (-1.4 * rel) / 2; A.vx -= j * nx; A.vz -= j * nz; B.vx += j * nx; B.vz += j * nz; }
  return -rel;
}

// Move the 3D model to match the physics state.
export function syncVehicle(c, dt) {
  c.mesh.position.set(c.x, c.y || 0, c.z); c.mesh.rotation.y = c.h;
  for (const w of c.wheels) w.rotation.x += (c.speed * dt) / 0.4;
  for (const p of c.front) p.rotation.y = (c.steer || 0) * 0.45;
  c.hopV -= 22 * dt; c.hopY = Math.max(0, c.hopY + c.hopV * dt); if (c.hopY === 0) c.hopV = Math.max(0, c.hopV);
  c.body.position.y = c.hopY;
  c.body.rotation.z = clamp(-(c.slip || 0) * 0.012 - (c.steer || 0) * c.speed * 0.0012, -0.08, 0.08);
  c.tail.color.setHex(0xff1a1a).multiplyScalar(c.braking ? 3.5 : timeOfDay.preset.lamp > 0 ? 1.4 : 0.8);
  if (c.red) {
    const f = Math.sin(performance.now() * 0.025) > 0;
    c.red.color.setHex(0xff2020).multiplyScalar(f ? 3.5 : 0.25); c.blue.color.setHex(0x2040ff).multiplyScalar(f ? 0.25 : 3.5);
  }
}

// Steering + throttle toward a point; slows down for corners; backs up when stuck.
export function driveTo(c, tx, tz, cornerV, dt) {
  const inp = { throttle: false, brake: false, steer: 0, handbrake: false, nitro: false, diff: 0, d: 0 };
  const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), diff = wrapA(Math.atan2(dx, dz) - c.h);
  inp.diff = diff; inp.d = d;
  if (c.revT > 0) { c.revT -= dt; inp.brake = true; inp.steer = -Math.sign(diff); return inp; }
  inp.steer = clamp(diff * 2.4, -1, 1);
  const allowed = Math.sqrt(cornerV * cornerV + 2 * 30 * Math.max(0, d - 10)), fs = c.speed;
  if (Math.abs(diff) > 1.1 && fs > 14) inp.brake = true;
  else if (fs < allowed - 1) inp.throttle = true;
  else if (fs > allowed + 3) inp.brake = true;
  if (Math.abs(fs) < 3) { c.stuck += dt; c.longStuck += dt; } else { c.stuck = 0; c.longStuck = 0; }
  if (c.stuck > 1.3) { c.stuck = 0; c.revT = 1.1; }
  return inp;
}

// World-space point next to the driver door (where you get in/out).
export function doorPoint(v) {
  const s = Math.sin(v.h), c = Math.cos(v.h);
  return { x: v.x + c * 1.6, z: v.z - s * 1.6 };
}
