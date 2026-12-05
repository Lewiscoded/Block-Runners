// ============================================================
//  character.js — blocky customizable people + walk/run/drive animation
//  A character faces +z with feet at y = 0.
// ============================================================
import * as THREE from 'three';
import { FONT, clamp } from './config.js';

export const SKINS = [0xf1c9a5, 0xe0ac85, 0xc68a62, 0x9a6440, 0x6e4429, 0x4a2c1a];
export const LOOK_OPTIONS = {
  hair: ['None', 'Buzz', 'Short', 'Afro', 'Braids', 'Bun'],
  hat: ['None', 'Cap', 'Cap (back)', 'Beanie'],
  top: ['Tee', 'Tank', 'Hoodie', 'Jacket'],
  legs: ['Jeans', 'Shorts', 'Sweats'],
  build: ['Slim', 'Average', 'Heavy'],
  glasses: ['None', 'Shades'],
  chain: ['None', 'Gold chain'],
};
export const SWATCHES = {
  hairColor: [0x141010, 0x3a2416, 0x6b4428, 0xb8863a, 0xd8d0c0, 0xc83a3a, 0x3a5ac8],
  topColor: [0xf2f2f2, 0x1a1a1a, 0x2a4a8a, 0x8a2a2a, 0x2e6a3a, 0x6a3a8a, 0xd8a020, 0x7a7a7a, 0x3aa0d8, 0xe86a2a],
  legsColor: [0x2a3a5a, 0x1a1a1a, 0x6a6a6a, 0x8a7a5a, 0x3a5a3a, 0xd8d0c0, 0x2a2a6a],
  shoes: [0xf2f2f2, 0x1a1a1a, 0x8a2a2a, 0x2a4a8a, 0xd8a020, 0x6a4a2a],
  hatColor: [0x1a1a1a, 0xf2f2f2, 0x8a2a2a, 0x2a4a8a, 0x2e6a3a, 0x6a3a8a, 0xd8a020],
};
export const DEFAULT_LOOK = { skin: 2, hair: 2, hairColor: 0x141010, top: 0, topColor: 0xf2f2f2, legs: 0, legsColor: 0x2a3a5a, shoes: 0xf2f2f2, hat: 0, hatColor: 0x1a1a1a, glasses: 0, chain: 0, build: 1 };

const r = (n) => (Math.random() * n) | 0;
const rp = (a) => a[r(a.length)];
export function randomLook() {
  return { skin: r(SKINS.length), hair: r(6), hairColor: rp(SWATCHES.hairColor), top: r(4), topColor: rp(SWATCHES.topColor), legs: r(3), legsColor: rp(SWATCHES.legsColor),
    shoes: rp(SWATCHES.shoes), hat: Math.random() < 0.6 ? 0 : 1 + r(3), hatColor: rp(SWATCHES.hatColor), glasses: Math.random() < 0.25 ? 1 : 0, chain: Math.random() < 0.2 ? 1 : 0, build: r(3) };
}

const gold = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 0.9, roughness: 0.25 });
const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
const geoBox = new THREE.BoxGeometry(1, 1, 1);

// Build the body parts for a look. Returns joints we rotate when animating.
function buildRig(look) {
  const W = [0.88, 1, 1.22][look.build] || 1;
  const mats = [];
  const mat = (c) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }); mats.push(m); return m; };
  const skin = mat(SKINS[look.skin] ?? SKINS[2]), top = mat(look.topColor), legs = mat(look.legsColor), shoes = mat(look.shoes), hair = mat(look.hairColor), hat = mat(look.hatColor);
  const box = (w, h, d, m, x, y, z, parent) => { const b = new THREE.Mesh(geoBox, m); b.scale.set(w, h, d); b.position.set(x, y, z); b.castShadow = true; parent.add(b); return b; };
  const group = new THREE.Group();
  const longSleeve = look.top === 2 || look.top === 3;

  const hips = new THREE.Group(); hips.position.y = 0.92; group.add(hips);
  box(0.36 * W, 0.2, 0.22 * W, legs, 0, 0, 0, hips);
  const spine = new THREE.Group(); spine.position.y = 0.08; hips.add(spine);
  box(0.44 * W, 0.5, 0.25 * W, top, 0, 0.25, 0, spine);
  if (look.top === 3) box(0.1, 0.46, 0.02, mat(0xf2f2f2), 0, 0.25, 0.126 * W, spine); // jacket opens on a white tee
  if (look.top === 2) box(0.3, 0.16, 0.12, top, 0, 0.48, -0.14 * W, spine);           // hood
  if (look.chain) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 6, 18), gold); ring.position.set(0, 0.42, 0.13 * W); ring.rotation.x = -0.25; ring.scale.y = 1.3; spine.add(ring);
    box(0.05, 0.06, 0.02, gold, 0, 0.3, 0.135 * W, spine);
  }
  box(0.12, 0.08, 0.12, skin, 0, 0.53, 0, spine);
  const head = new THREE.Group(); head.position.y = 0.56; spine.add(head);
  box(0.25, 0.27, 0.26, skin, 0, 0.135, 0, head);
  box(0.045, 0.03, 0.01, black, 0.06, 0.16, 0.131, head); box(0.045, 0.03, 0.01, black, -0.06, 0.16, 0.131, head);
  box(0.05, 0.06, 0.04, skin, 0, 0.11, 0.14, head);
  box(0.08, 0.015, 0.01, mat(0x5a2a22), 0, 0.06, 0.131, head);
  if (look.glasses) box(0.24, 0.05, 0.02, black, 0, 0.16, 0.14, head);
  const hatOn = look.hat > 0;
  switch (look.hair) {
    case 1: if (!hatOn) box(0.26, 0.04, 0.27, hair, 0, 0.28, 0, head); box(0.26, 0.12, 0.03, hair, 0, 0.2, -0.13, head); break;
    case 2: if (!hatOn) box(0.27, 0.08, 0.28, hair, 0, 0.29, 0, head); box(0.27, 0.16, 0.05, hair, 0, 0.19, -0.13, head); break;
    case 3: { const a = new THREE.Mesh(new THREE.IcosahedronGeometry(hatOn ? 0.16 : 0.21, 1), hair); a.position.set(0, hatOn ? 0.2 : 0.27, -0.03); a.scale.y = 0.85; a.castShadow = true; head.add(a); break; }
    case 4: if (!hatOn) box(0.27, 0.06, 0.28, hair, 0, 0.29, 0, head); for (let k = -2; k <= 2; k++) box(0.04, 0.34, 0.04, hair, k * 0.055, 0.08, -0.14, head); break;
    case 5: if (!hatOn) box(0.27, 0.07, 0.28, hair, 0, 0.29, 0, head); box(0.27, 0.15, 0.05, hair, 0, 0.2, -0.13, head);
      { const b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), hair); b.position.set(0, 0.3, -0.15); head.add(b); } break;
  }
  if (look.hat === 1 || look.hat === 2) {
    box(0.28, 0.1, 0.29, hat, 0, 0.31, 0, head);
    box(0.25, 0.02, 0.14, hat, 0, 0.275, look.hat === 1 ? 0.2 : -0.2, head);
  } else if (look.hat === 3) {
    box(0.29, 0.15, 0.3, hat, 0, 0.31, 0, head); box(0.3, 0.05, 0.31, hat, 0, 0.25, 0, head);
  }

  const arms = [], hipsJ = [], knees = [], elbows = [];
  for (const s of [1, -1]) {
    const sh = new THREE.Group(); sh.position.set(s * (0.22 * W + 0.065), 0.47, 0); spine.add(sh);
    box(0.12 * Math.sqrt(W), 0.3, 0.13 * Math.sqrt(W), look.top === 1 ? skin : top, 0, -0.15, 0, sh);
    const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
    box(0.11, 0.27, 0.12, longSleeve ? top : skin, 0, -0.135, 0, el);
    box(0.09, 0.09, 0.1, skin, 0, -0.3, 0, el);
    arms.push(sh); elbows.push(el);

    const hp = new THREE.Group(); hp.position.set(s * 0.1 * W, 0, 0); hips.add(hp);
    box(0.16 * Math.sqrt(W), 0.43, 0.18 * Math.sqrt(W), legs, 0, -0.215, 0, hp);
    const kn = new THREE.Group(); kn.position.y = -0.43; hp.add(kn);
    box(0.14 * Math.sqrt(W), 0.42, 0.16, look.legs === 1 ? skin : legs, 0, -0.21, 0, kn);
    if (look.legs === 1) box(0.17 * Math.sqrt(W), 0.12, 0.19, legs, 0, 0.0, 0, kn); // shorts hem
    if (look.legs === 2) box(0.02, 0.4, 0.02, mat(0xf2f2f2), s * 0.075, -0.2, 0, kn); // sweats stripe
    box(0.15, 0.09, 0.27, shoes, 0, -0.44, 0.04, kn);
    hipsJ.push(hp); knees.push(kn);
  }
  return { group, hips, spine, head, arms, elbows, legs: hipsJ, knees, mats };
}

export class Character {
  constructor(look) {
    this.root = new THREE.Group();
    this.look = { ...look };
    this.rig = buildRig(this.look);
    this.root.add(this.rig.group);
    this.phase = 0;
  }
  setLook(look) {
    this.look = { ...look };
    this.root.remove(this.rig.group);
    this.rig.mats.forEach((m) => m.dispose());
    this.rig = buildRig(this.look);
    this.root.add(this.rig.group);
  }
  // mode: 'idle' | 'walk' | 'run' | 'jump' | 'drive' | 'down'
  animate(dt, mode, speed = 0) {
    const R = this.rig, k = Math.min(1, dt * 12);
    const run = mode === 'run', move = mode === 'walk' || run;
    this.phase += dt * (run ? 11 : 7.5) * (move ? clamp(speed / (run ? 6 : 2.2), 0.4, 1.4) : 0);
    const s = Math.sin(this.phase), amp = run ? 0.95 : move ? 0.5 : 0;
    const t = { hip: [0, 0], knee: [0, 0], arm: [0, 0], elbow: [-0.15, -0.15], spine: 0, bob: 0, armZ: 0.06 };
    if (move) {
      t.hip = [s * amp, -s * amp];
      t.knee = [Math.max(0, -s) * amp * 1.3 + 0.1, Math.max(0, s) * amp * 1.3 + 0.1];
      t.arm = [-s * amp * 0.8, s * amp * 0.8];
      t.elbow = run ? [-1.3, -1.3] : [-0.3, -0.3];
      t.spine = run ? 0.18 : 0.04; t.bob = Math.abs(s) * 0.05 * amp;
    } else if (mode === 'jump') {
      t.hip = [-0.6, -0.2]; t.knee = [1.0, 0.5]; t.arm = [-2.4, -2.4]; t.elbow = [-0.3, -0.3];
    } else if (mode === 'drive') {
      t.hip = [-1.45, -1.45]; t.knee = [1.35, 1.35]; t.arm = [-1.15, -1.15]; t.elbow = [-0.45, -0.45]; t.armZ = 0;
    } else if (mode === 'down') {
      t.hip = [0.1, -0.2]; t.knee = [0.4, 0.2]; t.arm = [-2.8, -0.4]; t.armZ = 0.5;
    } else {
      t.spine = Math.sin(performance.now() * 0.002) * 0.02;
    }
    for (let i = 0; i < 2; i++) {
      R.legs[i].rotation.x += (t.hip[i] - R.legs[i].rotation.x) * k;
      R.knees[i].rotation.x += (t.knee[i] - R.knees[i].rotation.x) * k;
      R.arms[i].rotation.x += (t.arm[i] - R.arms[i].rotation.x) * k;
      R.arms[i].rotation.z += ((i ? -1 : 1) * t.armZ - R.arms[i].rotation.z) * k;
      R.elbows[i].rotation.x += (t.elbow[i] - R.elbows[i].rotation.x) * k;
    }
    R.spine.rotation.x += (t.spine - R.spine.rotation.x) * k;
    R.hips.position.y = 0.92 + t.bob;
    // knocked down: lie on the back
    const lie = mode === 'down' ? -Math.PI / 2 : 0;
    this.rig.group.rotation.x += (lie - this.rig.group.rotation.x) * Math.min(1, dt * 8);
    this.rig.group.position.y = mode === 'down' ? 0.15 : 0;
  }
}

// Floating name above a player's head.
export function makeNameTag(text, color = '#ffffff') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); g.font = `34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = '#000'; g.strokeText(text, 128, 34); g.fillStyle = color; g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(2.2, 0.55, 1); s.position.y = 2.25; s.renderOrder = 10;
  return s;
}
