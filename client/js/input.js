// ============================================================
//  input.js — keyboard, mouse-look (pointer lock) and touch controls
// ============================================================
import { isTouch, clamp } from './config.js';

const keys = {};
const once = new Set();          // keys pressed this frame (edge-triggered)
export const look = { dx: 0, dy: 0 }; // accumulated camera movement since last frame
export const ui = { typing: false, playing: false };
const touch = { jx: 0, jy: 0, a: false, b: false };

const BLOCK_DEFAULT = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'];
addEventListener('keydown', (e) => {
  if (ui.typing) return;
  if (!e.repeat) once.add(e.code);
  keys[e.code] = true;
  if (BLOCK_DEFAULT.includes(e.code) && ui.playing) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

export const held = (...codes) => codes.some((c) => keys[c]);
export function pressed(code) { if (once.has(code)) { once.delete(code); return true; } return false; }
export function endFrame() { once.clear(); look.dx = 0; look.dy = 0; }

// ---------- mouse look ----------
const canvas = () => document.getElementById('gl');
addEventListener('mousedown', (e) => {
  if (!ui.playing || isTouch || ui.typing || e.target !== canvas()) return;
  if (document.pointerLockElement !== canvas()) canvas().requestPointerLock?.()?.catch?.(() => {});
});
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas()) { look.dx += e.movementX; look.dy += e.movementY; }
});
export const releaseMouse = () => { if (document.pointerLockElement) document.exitPointerLock(); };

// ---------- touch: joystick + buttons + drag to look ----------
export function setupTouch() {
  if (!isTouch) return;
  document.body.classList.add('touch');
  const joy = document.getElementById('joy'), knob = document.getElementById('knob');
  let joyId = null, lookId = null, lx = 0, ly = 0;
  const setJoy = (e) => {
    const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
    let x = (e.clientX - cx) / R, y = (e.clientY - cy) / R; const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }
    touch.jx = x; touch.jy = -y; knob.style.transform = `translate(${x * R * 0.6}px,${y * R * 0.6}px)`;
  };
  joy.addEventListener('pointerdown', (e) => { e.preventDefault(); joyId = e.pointerId; joy.setPointerCapture(e.pointerId); setJoy(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) setJoy(e); });
  const endJoy = (e) => { if (e.pointerId !== joyId) return; joyId = null; touch.jx = touch.jy = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);

  document.querySelectorAll('#touch [data-k]').forEach((b) => {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); e.stopPropagation(); touch[k] = true; once.add('T_' + k); b.classList.add('on'); };
    const off = (e) => { e.preventDefault(); touch[k] = false; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  });
  // drag anywhere else on the screen to turn the camera
  const gl = canvas();
  gl.addEventListener('pointerdown', (e) => { if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; } });
  gl.addEventListener('pointermove', (e) => { if (e.pointerId !== lookId) return; look.dx += (e.clientX - lx) * 1.6; look.dy += (e.clientY - ly) * 1.6; lx = e.clientX; ly = e.clientY; });
  const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
  gl.addEventListener('pointerup', endLook); gl.addEventListener('pointercancel', endLook);
}

// ---------- what the game reads each frame ----------
export function footInput() {
  let mx = (held('KeyD', 'ArrowRight') ? 1 : 0) - (held('KeyA', 'ArrowLeft') ? 1 : 0);
  let my = (held('KeyW', 'ArrowUp') ? 1 : 0) - (held('KeyS', 'ArrowDown') ? 1 : 0);
  mx += touch.jx; my += touch.jy;
  const len = Math.hypot(mx, my); if (len > 1) { mx /= len; my /= len; }
  return {
    mx, my,
    sprint: held('ShiftLeft', 'ShiftRight') || touch.b || (isTouch && Math.hypot(touch.jx, touch.jy) > 0.9),
    jump: pressed('Space') || pressed('T_a'),
  };
}
export function driveInput() {
  const steerKeys = (held('KeyA', 'ArrowLeft') ? 1 : 0) - (held('KeyD', 'ArrowRight') ? 1 : 0);
  return {
    throttle: held('KeyW', 'ArrowUp') || touch.jy > 0.3,
    brake: held('KeyS', 'ArrowDown') || touch.jy < -0.45,
    steer: clamp(steerKeys - touch.jx * 1.3, -1, 1),
    handbrake: held('Space') || touch.a,
    nitro: held('ShiftLeft', 'ShiftRight') || touch.b,
  };
}
export const enterPressed = () => pressed('KeyF') || pressed('KeyE') || pressed('T_enter');
export const hornPressed = () => pressed('KeyH') || pressed('T_horn');
