// ============================================================
//  engine.js — renderer, scene, camera, lights, bloom, time of day
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { isTouch } from './config.js';

export const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.25 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = !isTouch;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.id = 'gl';
document.body.prepend(renderer.domElement);

export const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd98a6a, 0.0034);
export const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.2, 2600);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
export const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.5, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());
export const render = () => composer.render();

export const hemi = new THREE.HemisphereLight(0xff9a7a, 0x3a2a40, 0.8);
export const sun = new THREE.DirectionalLight(0xffa060, 2.4);
scene.add(hemi, sun, sun.target);
export const sunDir = new THREE.Vector3(-1, 0.4, 0.5).normalize();
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 800 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.06;

// Keep the sun's shadow box centred on whatever we're looking at.
export function followSun(x, z) {
  sun.target.position.set(x, 0, z);
  sun.position.set(x + sunDir.x * 400, sunDir.y * 400, z + sunDir.z * 400);
}

// Materials that change brightness with time of day register themselves here.
export const registry = { winMats: [], signMats: [], pools: null, poolMat: null, lampHeadMat: null, headMat: null, spot: null };

export const TOD = {
  day:    { sky: ['#4f94d8', '#a9d2ef', '#efe3c4'], fog: 0xd6dbd8, fogD: 0.0022, sun: 0xfff1d6, sunI: 2.8, dir: [0.5, 1, 0.3],   hs: 0xcfe0ff, hg: 0x7a6a50, hi: 1.0,  win: 0,   sign: 0.15, lamp: 0,    head: 0,   bloom: [0.15, 0.4, 0.95], exp: 1.0 },
  sunset: { sky: ['#2c2f66', '#c35e7c', '#ffb257'], fog: 0xe0906a, fogD: 0.0032, sun: 0xffa060, sunI: 2.5, dir: [-1, 0.32, 0.55], hs: 0xffa080, hg: 0x40304a, hi: 0.85, win: 0.6, sign: 0.8,  lamp: 0.35, head: 80,  bloom: [0.4, 0.5, 0.85],  exp: 1.05 },
  night:  { sky: ['#04040e', '#121230', '#2d2240'], fog: 0x1a1630, fogD: 0.004,  sun: 0x8a96ff, sunI: 0.35, dir: [-0.4, 1, -0.3], hs: 0x5a60a8, hg: 0x15111a, hi: 0.55, win: 1.6, sign: 1.8,  lamp: 1,    head: 220, bloom: [0.75, 0.5, 0.72], exp: 1.2 },
};
export const timeOfDay = { name: 'sunset', preset: TOD.sunset };
const skyCache = {};

function skyTexture(name, colors) {
  if (skyCache[name]) return skyCache[name];
  const c = document.createElement('canvas'); c.width = 4; c.height = 512;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, colors[0]); gr.addColorStop(0.35, colors[1]); gr.addColorStop(0.55, colors[2]); gr.addColorStop(1, colors[2]);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (skyCache[name] = t);
}

export function applyTOD(name) {
  const p = TOD[name];
  timeOfDay.name = name; timeOfDay.preset = p;
  scene.background = skyTexture(name, p.sky);
  scene.fog.color.set(p.fog); scene.fog.density = p.fogD;
  sun.color.set(p.sun); sun.intensity = p.sunI; sunDir.set(...p.dir).normalize();
  hemi.color.set(p.hs); hemi.groundColor.set(p.hg); hemi.intensity = p.hi;
  registry.winMats.forEach((m) => (m.emissiveIntensity = p.win));
  registry.signMats.forEach((m) => (m.emissiveIntensity = p.sign));
  if (registry.pools) { registry.pools.visible = p.lamp > 0; registry.poolMat.opacity = p.lamp; }
  if (registry.lampHeadMat) registry.lampHeadMat.color.set(0xffd9a0).multiplyScalar(p.lamp > 0 ? 2.6 : 0.9);
  if (registry.headMat) registry.headMat.color.setScalar(p.lamp > 0 ? 2.6 : 1.1);
  if (registry.spot) registry.spot.intensity = p.head;
  [bloom.strength, bloom.radius, bloom.threshold] = p.bloom;
  renderer.toneMappingExposure = p.exp;
}
export const nextTOD = () => applyTOD({ day: 'sunset', sunset: 'night', night: 'day' }[timeOfDay.name]);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});
