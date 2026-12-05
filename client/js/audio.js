// ============================================================
//  audio.js — synthesized engine, siren and beeps (no sound files)
// ============================================================
let ctx = null, master, eng1, eng2, engGain, engFilter, siren, sirenGain;
export const sound = { muted: false };

export function initAudio() {
  if (ctx) { ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    engFilter = ctx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 500;
    engGain = ctx.createGain(); engGain.gain.value = 0;
    eng1 = ctx.createOscillator(); eng1.type = 'sawtooth';
    eng2 = ctx.createOscillator(); eng2.type = 'sawtooth'; eng2.detune.value = 18;
    eng1.connect(engFilter); eng2.connect(engFilter); engFilter.connect(engGain); engGain.connect(master);
    eng1.start(); eng2.start();
    siren = ctx.createOscillator(); siren.type = 'triangle'; sirenGain = ctx.createGain(); sirenGain.gain.value = 0;
    siren.connect(sirenGain); sirenGain.connect(master); siren.start();
  } catch (e) { ctx = null; }
}

export function beep(freq, dur = 0.15, type = 'square', vol = 0.12, delay = 0) {
  if (!ctx || sound.muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + delay;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur);
}
export function horn(vol = 1) { beep(330, 0.35, 'square', 0.08 * vol); beep(415, 0.35, 'square', 0.06 * vol); }
export const thud = (v) => beep(60 + Math.random() * 30, 0.2, 'sine', Math.min(0.4, v * 0.016));

// Called every frame. speed in m/s, driving = in a car, sirenDist = metres to nearest cop.
export function updateAudio(driving, speed, throttle, nitro, sirenDist, now) {
  if (!ctx) return;
  const t = ctx.currentTime, sp = Math.abs(speed), gear = Math.floor(sp / 13), frac = (sp % 13) / 13;
  const f = 34 + frac * 80 + gear * 8 + (nitro ? 20 : 0);
  eng1.frequency.setTargetAtTime(f, t, 0.04); eng2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
  engFilter.frequency.setTargetAtTime(380 + sp * 12 + (throttle ? 250 : 0), t, 0.05);
  engGain.gain.setTargetAtTime(sound.muted || !driving ? 0 : 0.08 + (throttle ? 0.05 : 0), t, 0.08);
  siren.frequency.setTargetAtTime(750 + 330 * Math.sin(now * 0.004), t, 0.02);
  sirenGain.gain.setTargetAtTime(sound.muted || sirenDist > 260 ? 0 : 0.05 * (1 - sirenDist / 260), t, 0.1);
}
