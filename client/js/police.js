// ============================================================
//  police.js — wanted stars, cop cars that hunt you, getting busted
// ============================================================
import { N, roadPos, nearestRoad, pick } from './config.js';
import { createVehicle, removeVehicle, updateVehicle, driveTo, NO_INPUT } from './cars.js';
import { beep } from './audio.js';

export const wanted = { heat: 0, evadeT: 0, bustT: 0 };
export const cops = [];
let spawnT = 0;
export const stars = () => Math.floor(wanted.heat);

export function addHeat(v) {
  const before = stars();
  wanted.heat = Math.min(5.99, wanted.heat + v); wanted.evadeT = 0;
  if (stars() > before) beep(220, 0.25, 'sawtooth', 0.06);
}
export function clearWanted() {
  wanted.heat = 0; wanted.evadeT = 0; wanted.bustT = 0;
  for (const c of cops) removeVehicle(c);
  cops.length = 0;
}
export function nearestCop(x, z) {
  let d = 1e9; for (const c of cops) if (!c.leaving) d = Math.min(d, Math.hypot(c.x - x, c.z - z)); return d;
}

function spawnCop(target) {
  const opts = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = roadPos(i), z = roadPos(j), d = Math.hypot(x - target.x, z - target.z);
    if (d > 110 && d < 220) opts.push([x, z]);
  }
  if (!opts.length) return;
  const [x, z] = pick(opts);
  const c = createVehicle('cop', 0x151515, x, z, Math.atan2(target.x - x, target.z - z));
  c.isCop = true; c.driver = 'cop'; c.leaving = false; c.leaveT = 0;
  cops.push(c);
}

// Cops drive along the road grid toward you, then straight at you once in view.
function copInput(c, p, dt) {
  if (c.leaving) return driveTo(c, c.x + Math.sin(c.h) * 50, c.z + Math.cos(c.h) * 50, 30, dt);
  const dxp = p.x - c.x, dzp = p.z - c.z, dp = Math.hypot(dxp, dzp);
  const rcx = nearestRoad(c.x), rcz = nearestRoad(c.z), onV = Math.abs(c.x - rcx) < 7, onH = Math.abs(c.z - rcz) < 7;
  const prx = nearestRoad(p.x), prz = nearestRoad(p.z);
  let tx, tz, direct = false;
  if (dp < 30 || (onV && Math.abs(p.x - rcx) < 9) || (onH && Math.abs(p.z - rcz) < 9)) { tx = p.x + (p.vx || 0) * 0.35; tz = p.z + (p.vz || 0) * 0.35; direct = true; }
  else if (onV && onH) { if (Math.abs(dxp) > Math.abs(dzp)) { tx = prx; tz = rcz; } else { tx = rcx; tz = prz; } }
  else if (onV) { tx = rcx; tz = prz; } else if (onH) { tx = prx; tz = rcz; } else { tx = p.x; tz = p.z; }
  // on-foot suspects: pull up next to them instead of running them over
  const inp = driveTo(c, tx, tz, direct ? (p.onFoot ? 8 : 70) : 21, dt);
  if (p.onFoot && dp < 9) { inp.throttle = false; inp.brake = c.speed > 1; }
  if (c.longStuck > 6) { c.longStuck = 0; c.leaving = true; }
  return inp;
}

// target: {x, z, vx, vz, speed, onFoot}. Returns 'busted' when you get caught.
export function updatePolice(dt, target, active) {
  if (!active) { for (const c of cops) updateVehicle(c, NO_INPUT, dt); return null; }
  const s = stars(), want = s === 0 ? 0 : Math.min(4, s <= 2 ? s : s - 1);
  const chasing = cops.filter((c) => !c.leaving);
  spawnT -= dt;
  if (chasing.length < want && spawnT <= 0) { spawnCop(target); spawnT = 2.5; }
  chasing.forEach((c, i) => { if (s === 0 || i >= want) c.leaving = true; });
  for (const c of [...cops]) {
    updateVehicle(c, copInput(c, target, dt), dt);
    if (c.leaving) {
      c.leaveT += dt;
      if (c.leaveT > 6 || Math.hypot(c.x - target.x, c.z - target.z) > 140) { removeVehicle(c); cops.splice(cops.indexOf(c), 1); }
    }
  }
  const near = nearestCop(target.x, target.z);
  if (s > 0) {
    if (near > 80) {
      wanted.evadeT += dt;
      if (wanted.evadeT > 9) { wanted.heat = Math.max(0, s - 1); wanted.evadeT = 0; beep(520, 0.15, 'triangle', 0.08); }
    } else wanted.evadeT = 0;
  }
  if (s > 0 && near < 7 && Math.abs(target.speed) < 2.5) {
    wanted.bustT += dt;
    if (wanted.bustT > 2.2) { wanted.bustT = 0; return 'busted'; }
  } else wanted.bustT = Math.max(0, wanted.bustT - dt);
  return null;
}
