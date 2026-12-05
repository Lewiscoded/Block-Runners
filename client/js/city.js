// ============================================================
//  city.js — builds the hood: roads, houses, shops, projects,
//  downtown, parks, props. Also owns the collision data
//  (building boxes) and the parked cars you can steal.
// ============================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { N, CELL, ROAD, HALF, L, roadPos, worldRng as rng, pickW as pick } from './config.js';
import { scene, registry } from './engine.js';
import * as T from './textures.js';
import { carGeo, PARKED_TYPES, glassMat, tireMat } from './cars.js';

// ---------------- collision boxes ----------------
// Every solid thing is an axis-aligned box: {x0,x1,z0,z1,y1}.
export const colliders = [];
const GRID = 20, grid = new Map();
let queryStamp = 0;
function addCollider(cx, cz, w, d, h) {
  const c = { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, y1: h, stamp: 0 };
  colliders.push(c);
  for (let i = Math.floor(c.x0 / GRID); i <= Math.floor(c.x1 / GRID); i++)
    for (let j = Math.floor(c.z0 / GRID); j <= Math.floor(c.z1 / GRID); j++) {
      const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c);
    }
}
// Boxes near (x,z) within radius r. Reuses one array — copy it if you keep it.
const found = [];
export function nearbyColliders(x, z, r) {
  found.length = 0; queryStamp++;
  for (let i = Math.floor((x - r) / GRID); i <= Math.floor((x + r) / GRID); i++)
    for (let j = Math.floor((z - r) / GRID); j <= Math.floor((z + r) / GRID); j++) {
      const list = grid.get(i + ',' + j); if (!list) continue;
      for (const c of list) if (c.stamp !== queryStamp) { c.stamp = queryStamp; found.push(c); }
    }
  return found;
}

// Blocks are the raised areas between roads (sidewalks, yards, lots).
export const blocks = [];
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  let type = 'hood';
  if (i >= 7 && j <= 2) type = 'downtown';
  else if (j === 4 || i === 5) type = 'strip';
  else if (i === 2 && j === 2) type = 'court';
  else if (i === 6 && j === 6) type = 'gas';
  else if (i === 3 && j === 7) type = 'park';
  else if (i === 8 && j === 8) type = 'lot';
  else if (rng() < 0.2) type = 'projects';
  blocks.push({ i, j, type, x0: roadPos(i) + ROAD / 2, x1: roadPos(i + 1) - ROAD / 2, z0: roadPos(j) + ROAD / 2, z1: roadPos(j + 1) - ROAD / 2 });
}
// Height of the ground: blocks sit 0.3 m above the road (the curb).
export function groundAt(x, z) {
  const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
  if (i < 0 || j < 0 || i >= N || j >= N) return 0;
  const b = blocks[i * N + j];
  return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 ? 0.3 : 0;
}

// ---------------- instancing helpers ----------------
const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), e3 = new THREE.Euler();
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const planeY = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const inst = {};
// Queue one copy of a prop; buildI() later turns each queue into one InstancedMesh (fast).
function addI(key, x, y, z, sx, sy, sz, ry = 0, color = null, rx = 0, rz = 0) {
  (inst[key] || (inst[key] = [])).push([x, y, z, sx, sy, sz, ry, color, rx, rz]);
}
function buildI(key, geo, mat, { cast = true, recv = true } = {}) {
  const list = inst[key] || []; if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach(([x, y, z, sx, sy, sz, ry, c, rx, rz], k) => {
    m4.compose(v3.set(x, y, z), q0.setFromEuler(e3.set(rx, ry, rz)), s3.set(sx, sy, sz)); im.setMatrixAt(k, m4);
    if (c !== null) im.setColorAt(k, new THREE.Color(c));
  });
  im.castShadow = cast; im.receiveShadow = recv; scene.add(im); return im;
}
function addMesh(geo, mat, x, y, z, sx, sy, sz, ry = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
  m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m;
}
// A solid building = mesh + collision box
function building(mats, x, z, w, h, d) { addMesh(boxGeo, mats, x, 0.3 + h / 2, z, w, h, d); addCollider(x, z, w, d, h + 0.3); }

const PASTEL = [0xe8d9b5, 0xc9e4d6, 0xf2c6c2, 0xbcd4e6, 0xf0e2a8, 0xdedede, 0xe6c9a8, 0xc7b9e0, 0xa8d5c2, 0xf5b98a];
const ROOFC = [0x5a3a2e, 0x8a4a32, 0x4a4a50, 0x6b5a48, 0xa85a3a];
export const CAR_COLORS = [0x1c1c1c, 0xd8d8d8, 0x8a1c1c, 0x1c3a6b, 0x2e5a2e, 0x6b5a3a, 0x9a9a9a, 0x4a2a5a, 0xb8a060, 0x3a6a8a];

export const parkedCars = []; // {type, x, z, h, color, taken}
function park(x, z, h) { parkedCars.push({ type: pick(PARKED_TYPES), x, z, h, color: pick(CAR_COLORS), taken: false, y: 0.3 }); }
function palm(x, z) {
  const h = 9 + rng() * 6, tilt = (rng() - 0.5) * 0.22, ry = rng() * 6.28;
  addI('trunk', x, 0.3, z, 1, h, 1, ry, null, tilt, 0);
  const top = new THREE.Vector3(0, h, 0).applyEuler(new THREE.Euler(tilt, ry, 0));
  addI('fronds', x + top.x, 0.3 + top.y, z + top.z, 1, 1, 1, rng() * 6.28);
  addCollider(x, z, 0.6, 0.6, h);
}
const graffSpots = T.graffMats.map(() => []);
function graff(x, y, z, ry, s = 1) { graffSpots[(rng() * graffSpots.length) | 0].push([x, y, z, ry, s]); }
function fence(x0, z0, x1, z1, hgt) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  addI('chain', (x0 + x1) / 2, 0.3 + hgt / 2, (z0 + z1) / 2, len, hgt, 1, Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2);
  addCollider((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.15, Math.abs(z1 - z0) + 0.15, hgt + 0.3);
}
export const pedBlocks = [];

// ---------------- block builders ----------------
function buildHood(b) {
  addI('yard', (b.x0 + b.x1) / 2, 0.32, (b.z0 + b.z1) / 2, 54, 1, 54);
  pedBlocks.push(b);
  const ix0 = b.x0 + 3, iz0 = b.z0 + 3, iz1 = b.z1 - 3, lw = 18;
  for (const face of [-1, 1]) {
    const edgeZ = face < 0 ? iz0 : iz1;
    for (let k = 0; k < 3; k++) {
      const lx0 = ix0 + k * lw, two = rng() < 0.25, flat = rng() < 0.35;
      const w = 10 + rng() * 3.5, d = 9 + rng() * 3, h = two ? 6.4 : 3.3 + rng() * 0.6, set = 6 + rng() * 2.5;
      const hx = lx0 + lw - w / 2 - 1, cz = edgeZ - face * (set + d / 2);
      addI(two ? 'house2' : 'house1', hx, 0.3 + h / 2, cz, w, h, d, 0, pick(PASTEL));
      addI('cap', hx, 0.3 + h + 0.12, cz, w + 0.4, 0.25, d + 0.4, 0, 0x4a4540);
      if (!flat) addI('roof', hx, 0.3 + h + 0.2, cz, w + 1, 1.6 + rng() * 0.8, d + 1, 0, pick(ROOFC));
      addCollider(hx, cz, w, d, h + 2);
      addI('door', hx + w * 0.18, 0.3 + 1.05, cz + face * (d / 2 + 0.05), 1.1, 2.1, 0.12, 0, pick([0x5a3a22, 0x7a2a22, 0x2a3a5a, 0xeeeeee]));
      const free = lw - w - 1, dx = lx0 + free / 2;
      addI('drive', dx, 0.34, edgeZ - (face * (set + d)) / 2, Math.min(3.4, free - 0.3), 1, set + d);
      if (rng() < 0.55) park(dx, edgeZ - face * set * 0.55, face > 0 ? 0 : Math.PI);
      if (rng() < 0.4) fence(dx + 1.9, edgeZ - face * 0.4, lx0 + lw - 0.3, edgeZ - face * 0.4, 1.3);
      else if (rng() < 0.3) { const ww = lx0 + lw - dx - 2.2; addI('lowwall', dx + 1.9 + ww / 2, 0.75, edgeZ - face * 0.4, ww, 0.9, 0.35); addCollider(dx + 1.9 + ww / 2, edgeZ - face * 0.4, ww, 0.35, 1.2); }
      if (rng() < 0.4) palm(lx0 + lw * 0.65 + (rng() - 0.5) * 4, edgeZ - face * (1.5 + rng() * 2));
      if (rng() < 0.12) { const sd = rng() < 0.5 ? -1 : 1; graff(hx + sd * (w / 2 + 0.06), 1.8, cz, (sd * Math.PI) / 2, 0.8); }
      if (rng() < 0.15) addI('can', dx + 1.2, 0.85, edgeZ - face * 0.9, 0.7, 1.1, 0.7, 0, pick([0x2a5a2a, 0x2a3a6a, 0x5a5a5a]));
    }
  }
  if (rng() < 0.5) palm((b.x0 + b.x1) / 2 + (rng() - 0.5) * 30, (b.z0 + b.z1) / 2 + (rng() - 0.5) * 6);
}
function buildStrip(b) {
  addI('lot', (b.x0 + b.x1) / 2, 0.32, (b.z0 + b.z1) / 2, 54, 1, 54);
  pedBlocks.push(b);
  const ix0 = b.x0 + 3, iz0 = b.z0 + 3, iz1 = b.z1 - 3, lw = 18;
  for (const face of [-1, 1]) {
    const edgeZ = face < 0 ? iz0 : iz1;
    for (let k = 0; k < 3; k++) {
      if (rng() < 0.1) { park(ix0 + k * lw + 9, edgeZ - face * 8, rng() * 6); continue; }
      const two = rng() < 0.45, h = two ? 8 : 4.5, w = lw - 0.6, d = 12 + rng() * 5, cx = ix0 + k * lw + lw / 2, cz = edgeZ - face * (d / 2 + 0.3);
      const v = (rng() * 4) | 0, wall = T.plainWall[v], front = T.shopMats[two ? 2 : 1][v];
      building([wall, wall, T.roofMat, T.roofMat, face > 0 ? front : wall, face < 0 ? front : wall], cx, cz, w, h, d);
      const fz = cz + face * (d / 2 + 0.25);
      addMesh(boxGeo, T.signMat(pick(T.SHOP_NAMES)), cx, 0.3 + (two ? 4.2 : 3.6), fz + face * 0.1, w * 0.75, 1.3, 0.25, face > 0 ? 0 : Math.PI, false);
      addI('awning', cx, 0.3 + 3.0, fz + face * 0.9, w * 0.8, 0.15, 1.8, 0, pick([0xb8302a, 0x2a5a9a, 0x2a7a3a, 0xd8a020]), face * 0.25);
      if (rng() < 0.45) { const sd = rng() < 0.5 ? -1 : 1; graff(cx + sd * (w / 2 + 0.06), 1.9, cz + (rng() - 0.5) * 4, (sd * Math.PI) / 2, 1); }
      if (rng() < 0.3) { const dx = cx + (rng() - 0.5) * 8, dz = cz - face * (d / 2 + 1.6); addI('dumpster', dx, 1.05, dz, 3, 1.5, 1.6, 0, 0x2e5a3a); addCollider(dx, dz, 3, 1.6, 1.8); }
    }
  }
  for (let k = 0; k < 4; k++) if (rng() < 0.6) park(ix0 + 8 + k * 12, (b.z0 + b.z1) / 2 + (rng() - 0.5) * 6, rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
}
function buildProjects(b) {
  addI('lot', (b.x0 + b.x1) / 2, 0.32, (b.z0 + b.z1) / 2, 54, 1, 54);
  pedBlocks.push(b);
  const floors = 3 + ((rng() * 3) | 0), h = floors * 3, v = (rng() * 4) | 0, cx = (b.x0 + b.x1) / 2;
  for (const face of [-1, 1]) {
    const d = 14, w = 50, cz = face < 0 ? b.z0 + 3.5 + d / 2 : b.z1 - 3.5 - d / 2, m = T.aptMat(v, w, h);
    building([m, m, T.roofMat, T.roofMat, m, m], cx, cz, w, h, d);
    addI('cap', cx, 0.3 + h + 0.3, cz, w + 0.6, 0.6, d + 0.6, 0, 0x3a3532);
    for (let g = 0; g < 3; g++) if (rng() < 0.7) graff(cx - 18 + g * 18 + (rng() - 0.5) * 6, 1.9, cz + face * (d / 2 + 0.06), face > 0 ? 0 : Math.PI, 1.2);
    for (let g = 0; g < 2; g++) { const dx = cx - 15 + g * 26, dz = cz - face * (d / 2 + 2); addI('dumpster', dx, 1.05, dz, 3, 1.5, 1.6, 0, 0x2e5a3a); addCollider(dx, dz, 3, 1.6, 1.8); }
  }
  const mz = (b.z0 + b.z1) / 2;
  addI('pole', cx, 2.3, mz, 1.2, 4, 1.2); addI('board', cx, 4.1, mz + 0.6, 1.8, 1.1, 0.1, 0, 0xffffff); addCollider(cx, mz, 0.3, 0.3, 4.5);
}
function buildDowntown(b) {
  addI('lot', (b.x0 + b.x1) / 2, 0.32, (b.z0 + b.z1) / 2, 54, 1, 54);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const list = rng() < 0.5 ? [[cx, cz - 13, 46, 22], [cx, cz + 13, 46, 22]] : [[cx, cz, 46, 46]];
  for (const [x, z, w, d] of list) { const h = 45 + rng() * 100, m = T.towerMat(w, h); building([m, m, T.roofMat, T.roofMat, m, m], x, z, w, h, d); }
}
function buildCourt(b) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  addMesh(planeY, new THREE.MeshStandardMaterial({ map: T.courtTex, roughness: 0.9 }), cx, 0.33, cz, 54, 1, 54, Math.PI / 2, false);
  fence(b.x0 + 3, b.z0 + 3, b.x1 - 3, b.z0 + 3, 3.5); fence(b.x0 + 3, b.z1 - 3, b.x1 - 3, b.z1 - 3, 3.5);
  fence(b.x0 + 3, b.z0 + 3, b.x0 + 3, cz - 4, 3.5); fence(b.x0 + 3, cz + 4, b.x0 + 3, b.z1 - 3, 3.5); // gate gap to walk in
  fence(b.x1 - 3, b.z0 + 3, b.x1 - 3, b.z1 - 3, 3.5);
  for (const s of [-1, 1]) { addI('pole', cx + s * 21, 2.3, cz, 1, 4, 1); addI('board', cx + s * 20.4, 4.1, cz, 0.1, 1.1, 1.8, 0, 0xffffff); addCollider(cx + s * 21, cz, 0.3, 0.3, 4.5); }
  graff(b.x0 + 3.1, 1.6, cz - 12, Math.PI / 2, 1);
}
function buildGas(b) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  addI('lot', cx, 0.32, cz, 54, 1, 54);
  addMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xf2f2f2, emissive: 0xffffff, emissiveIntensity: 0.15 }), cx, 6, cz - 6, 26, 0.9, 14);
  addMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xd02a2a }), cx, 6, cz - 6, 26.2, 0.4, 14.2, 0, false);
  for (const [px, pz] of [[-10, -11], [10, -11], [-10, -1], [10, -1]]) { addI('pillar', cx + px, 3, cz + pz, 0.6, 5.6, 0.6, 0, 0xdddddd); addCollider(cx + px, cz + pz, 0.6, 0.6, 5.6); }
  for (const px of [-6, 0, 6]) { addI('pump', cx + px, 1.1, cz - 6, 1.2, 1.6, 0.7, 0, 0xd02a2a); addCollider(cx + px, cz - 6, 1.2, 0.7, 1.9); }
  const v = 2; building([T.plainWall[v], T.plainWall[v], T.roofMat, T.roofMat, T.shopMats[1][v], T.plainWall[v]], cx, cz + 17, 30, 4.5, 12);
  addMesh(boxGeo, T.signMat('GAS & FOOD'), cx, 3.9, cz + 23.15, 18, 1.3, 0.25, 0, false);
  addI('pole', b.x0 + 4, 4.3, b.z0 + 4, 0.8, 8, 0.8); addCollider(b.x0 + 4, b.z0 + 4, 0.3, 0.3, 9);
  addMesh(boxGeo, T.signMat('$4.99'), b.x0 + 4, 8.6, b.z0 + 4, 4, 1.6, 0.4, Math.PI / 4, false);
  park(cx - 6, cz - 2.5, Math.PI / 2);
}
function buildPark(b) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  addI('yard', cx, 0.32, cz, 54, 1, 54); pedBlocks.push(b);
  addI('drive', cx, 0.34, cz, 4, 1, 54); addI('drive', cx, 0.35, cz, 54, 1, 4);
  for (let k = 0; k < 12; k++) palm(b.x0 + 6 + rng() * 48, b.z0 + 6 + rng() * 48);
  for (let k = 0; k < 4; k++) addI('bench', cx + (k < 2 ? -6 : 6), 0.75, cz + (k % 2 ? -12 : 12), 3, 0.5, 0.9, 0, 0x6a4a2a);
}
function buildLot(b) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  addI('lot', cx, 0.32, cz, 54, 1, 54);
  for (let r = 0; r < 2; r++) for (let k = 0; k < 14; k++) if (rng() < 0.6) park(b.x0 + 7 + k * 3.6, cz + (r ? 13 : -13), r ? Math.PI : 0);
  fence(b.x0 + 3, b.z0 + 3, b.x1 - 3, b.z0 + 3, 2.5);
  graff(cx, 1.4, b.z0 + 3.1, 0, 1.1);
}

// ---------------- props / geometry ----------------
function prismGeo() { // house roof: triangle prism, ridge along x
  const A = [-0.5, 0, -0.5], B = [-0.5, 0, 0.5], C = [-0.5, 1, 0], D = [0.5, 0, -0.5], E = [0.5, 0, 0.5], F = [0.5, 1, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([A, B, C, E, D, F, B, E, F, B, F, C, D, A, C, D, C, F].flat(), 3));
  g.computeVertexNormals(); return g;
}
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });

// ================= BUILD EVERYTHING =================
export function buildCity() {
  // ground + roads
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), std(0x5b5042, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const roadMat = new THREE.MeshStandardMaterial({ map: T.roadTex, roughness: 0.85 });
  const roadGeo = new THREE.PlaneGeometry(ROAD, L).rotateX(-Math.PI / 2);
  for (let k = 0; k <= N; k++) {
    const a = new THREE.Mesh(roadGeo, roadMat); a.position.set(roadPos(k), 0.03, 0); a.receiveShadow = true; scene.add(a);
    const b = new THREE.Mesh(roadGeo, roadMat); b.rotation.y = Math.PI / 2; b.position.set(0, 0.06, roadPos(k)); b.receiveShadow = true; scene.add(b);
  }
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) addI('inter', roadPos(i), 0.09, roadPos(j), ROAD, 1, ROAD);
  buildI('inter', planeY, new THREE.MeshStandardMaterial({ map: T.interTex, roughness: 0.85 }), { cast: false });

  const builders = { hood: buildHood, strip: buildStrip, projects: buildProjects, downtown: buildDowntown, court: buildCourt, gas: buildGas, park: buildPark, lot: buildLot };
  for (const b of blocks) builders[b.type](b);
  blocks.forEach((b) => addI('walk', (b.x0 + b.x1) / 2, 0.15, (b.z0 + b.z1) / 2, b.x1 - b.x0, 0.3, b.z1 - b.z0));

  // street lamps
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = roadPos(i) + 11.2, z = roadPos(j) + 11.2;
    addI('lamppole', x, 4.5, z, 1, 9, 1); addI('arm', x - 1.4, 9, z - 1.4, 0.15, 0.15, 4, Math.PI / 4);
    addI('lamphead', x - 2.8, 8.9, z - 2.8, 1.2, 0.25, 0.6, Math.PI / 4); addI('pool', x - 6, 0.14, z - 6, 24, 1, 24);
    addCollider(x, z, 0.4, 0.4, 9);
  }
  // power lines
  const wirePts = [];
  for (let k = 1; k < N; k++) {
    const z = roadPos(k) - ROAD / 2 - 1.4, xs = [];
    for (let i = 0; i < N; i++) for (const o of [2, 30, 58]) xs.push(roadPos(i) + ROAD / 2 + o);
    xs.forEach((x, idx) => {
      addI('upole', x, 5.3, z, 1, 10.6, 1); addI('xbar', x, 10.2, z, 0.15, 0.15, 3); addCollider(x, z, 0.4, 0.4, 10.6);
      if (!idx) return;
      const x0 = xs[idx - 1], sag = (t) => 10.3 - Math.sin(t * Math.PI) * 0.9;
      for (const oz of [-1.3, 0, 1.3]) for (let s = 0; s < 6; s++) wirePts.push(x0 + ((x - x0) * s) / 6, sag(s / 6), z + oz, x0 + ((x - x0) * (s + 1)) / 6, sag((s + 1) / 6), z + oz);
    });
  }
  const wires = new THREE.BufferGeometry(); wires.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
  scene.add(new THREE.LineSegments(wires, new THREE.LineBasicMaterial({ color: 0x151515 })));
  for (const b of blocks) if ((b.type === 'hood' || b.type === 'strip') && rng() < 0.6) addI('hydrant', b.x0 + 1 + rng() * 58, 0.75, rng() < 0.5 ? b.z0 + 1 : b.z1 - 1, 0.35, 0.9, 0.35, 0, 0xd8b020);

  // skyline + hills on the horizon (no collision)
  for (let k = 0; k < 36; k++) {
    const x = HALF + 140 + rng() * 380, z = -HALF - 60 - rng() * 420, w = 25 + rng() * 35, h = 60 + rng() * 200, m = T.towerMat(w, h);
    addMesh(boxGeo, [m, m, T.roofMat, T.roofMat, m, m], x, h / 2, z, w, h, w, 0, false);
  }
  for (let k = 0; k < 70; k++) {
    const a = rng() * 6.28, r = HALF + 60 + rng() * 200, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (x > HALF && z < -HALF) continue; const h = 6 + rng() * 14;
    addI('farbox', x, h / 2, z, 20 + rng() * 25, h, 20 + rng() * 25, rng() * 3, pick(PASTEL));
  }
  const hillMat = std(0x6b5a3a, { flatShading: true, roughness: 1 });
  for (let k = 0; k < 14; k++) {
    const a = -Math.PI * 0.1 + (k / 14) * Math.PI * 1.3, r = 1300 + rng() * 300;
    const hm = new THREE.Mesh(new THREE.ConeGeometry(300 + rng() * 250, 160 + rng() * 200, 7, 1), hillMat); hm.position.set(Math.cos(a) * r, 60, Math.sin(a) * r); scene.add(hm);
  }

  // turn queues into instanced meshes
  const frondGeo = mergeGeometries(Array.from({ length: 8 }, (_, k) => new THREE.BoxGeometry(0.9, 0.06, 4.2).translate(0, 0, 2.1).rotateX(0.45).rotateY((k / 8) * Math.PI * 2)));
  registry.lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  registry.poolMat = new THREE.MeshBasicMaterial({ map: T.glowTex, color: 0xa07a48, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const chainMap = T.chainTex.clone(); chainMap.repeat.set(12, 1.3); chainMap.needsUpdate = true;
  buildI('walk', boxGeo, new THREE.MeshStandardMaterial({ map: T.walkTex, roughness: 0.95 }), { cast: false });
  buildI('yard', planeY, new THREE.MeshStandardMaterial({ map: T.yardTex, roughness: 1 }), { cast: false });
  buildI('lot', planeY, new THREE.MeshStandardMaterial({ map: T.lotTex, roughness: 0.9 }), { cast: false });
  buildI('drive', planeY, std(0xb0aca2), { cast: false });
  buildI('house1', boxGeo, T.houseMat1); buildI('house2', boxGeo, T.houseMat2);
  buildI('cap', boxGeo, std(0xffffff)); buildI('roof', prismGeo(), std(0xffffff, { flatShading: true }));
  buildI('door', boxGeo, std(0xffffff)); buildI('awning', boxGeo, std(0xffffff));
  buildI('chain', new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: chainMap, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5 }), { cast: false });
  buildI('lowwall', boxGeo, std(0x9a958a)); buildI('can', new THREE.CylinderGeometry(0.5, 0.45, 1, 10), std(0xffffff));
  buildI('dumpster', boxGeo, std(0xffffff)); buildI('bench', boxGeo, std(0xffffff));
  buildI('pole', new THREE.CylinderGeometry(0.08, 0.08, 1, 6), std(0x777777)); buildI('board', boxGeo, std(0xffffff));
  buildI('pillar', boxGeo, std(0xffffff)); buildI('pump', boxGeo, std(0xffffff));
  buildI('hydrant', new THREE.CylinderGeometry(0.5, 0.6, 1, 8), std(0xffffff));
  buildI('trunk', new THREE.CylinderGeometry(0.18, 0.32, 1, 6).translate(0, 0.5, 0), std(0x7a5a3a));
  buildI('fronds', frondGeo, std(0x3f6a2a, { side: THREE.DoubleSide }));
  buildI('lamppole', new THREE.CylinderGeometry(0.13, 0.2, 1, 6), std(0x6a6a6a)); buildI('arm', boxGeo, std(0x6a6a6a));
  buildI('lamphead', boxGeo, registry.lampHeadMat, { cast: false });
  registry.pools = buildI('pool', planeY, registry.poolMat, { cast: false, recv: false });
  buildI('upole', new THREE.CylinderGeometry(0.15, 0.2, 1, 6), std(0x5a4632)); buildI('xbar', boxGeo, std(0x5a4632));
  buildI('farbox', boxGeo, std(0xffffff), { cast: false });
  graffSpots.forEach((list, k) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(5, 2.5), T.graffMats[k], list.length);
    list.forEach(([x, y, z, ry, s], n) => { m4.compose(v3.set(x, y, z), q0.setFromEuler(e3.set(0, ry, 0)), s3.set(s, s, 1)); im.setMatrixAt(n, m4); });
    scene.add(im);
  });
  buildParked();
}

// Parked cars are instanced (cheap). Stealing one hides its instance and
// spawns a real drivable car in its place.
function buildParked() {
  for (const type of PARKED_TYPES) {
    const list = parkedCars.filter((p) => p.type === type); if (!list.length) continue;
    const G = carGeo(type), meshes = [];
    const mk = (geo, mat, colored) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, k) => {
        m4.compose(v3.set(p.x, 0.3, p.z), q0.setFromEuler(e3.set(0, p.h, 0)), s3.set(1, 1, 1)); im.setMatrixAt(k, m4);
        if (colored) im.setColorAt(k, new THREE.Color(p.color));
      });
      im.castShadow = true; scene.add(im); meshes.push(im);
    };
    mk(G.body, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.4, roughness: 0.45 }), true);
    mk(G.glass, glassMat); mk(G.allWheels, tireMat);
    list.forEach((p, k) => { p.meshes = meshes; p.index = k; });
  }
}
const zero = new THREE.Matrix4().makeScale(0, 0, 0);
export function hideParked(p) {
  p.taken = true;
  for (const im of p.meshes) { im.setMatrixAt(p.index, zero); im.instanceMatrix.needsUpdate = true; }
}
