// ============================================================
//  config.js — world size, shared helpers and random numbers
// ============================================================

// City grid: N x N blocks, roads between them.
export const N = 10;            // blocks per side
export const CELL = 80;         // block + road spacing (metres)
export const ROAD = 20;         // road width
export const HALF = (N * CELL) / 2;
export const L = N * CELL + ROAD; // full map length
export const WORLD_LIMIT = HALF + 12; // nobody goes past this

export const roadPos = (k) => k * CELL - HALF;          // centre of road k (0..N)
export const nearestRoad = (v) => roadPos(clamp(Math.round((v + HALF) / CELL), 0, N));

export const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
export const FONT = 'Anton, Impact, "Arial Black", sans-serif';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function wrapA(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// Seeded random so every player's city is identical.
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const worldRng = mulberry32(4242);      // ONLY for building the city
export const pickW = (arr) => arr[(worldRng() * arr.length) | 0];
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// Street race route (grid intersections). Hit them in order, any route between.
export const RACE_ROUTE = [[8, 1], [8, 4], [5, 4], [5, 7], [9, 7], [9, 9], [2, 9], [2, 5], [1, 5], [1, 1]]
  .map(([i, j]) => ({ x: roadPos(i), z: roadPos(j) }));
export const RACE_START = { x: roadPos(1) + 30, z: roadPos(1), h: Math.PI / 2 };
export const RACE_LAPS = 2;

// Where you wake up (and respawn after WASTED / BUSTED)
export const SPAWN = { x: roadPos(1) + 24, z: roadPos(1) - 11.5, h: 0 };
