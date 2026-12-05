// ============================================================
//  creator.js — character + ride customization panel.
//  Builds the option buttons and swatches; calls onChange(look, ride)
//  whenever something changes so the 3D preview updates live.
// ============================================================
import { LOOK_OPTIONS, SWATCHES, SKINS, randomLook } from './character.js';
import { RIDE_TYPES } from './cars.js';

const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
export const RIDE_PAINTS = [0x7a1f9a, 0xc8202a, 0x1f8fd0, 0xf2b01f, 0x1a1a1a, 0x2e9a4a, 0xf2f2f2, 0xe86a2a];
const RIDE_NAMES = { muscle: 'Muscle', lowrider: 'Lowrider', pickup: 'Pickup', sedan: 'Sedan', van: 'Van' };

// Each row: [label, key, kind] — kind 'opt' uses LOOK_OPTIONS, 'sw' uses swatches
const ROWS = [
  ['Skin', 'skin', 'skin'], ['Build', 'build', 'opt'],
  ['Hair', 'hair', 'opt'], ['Hair colour', 'hairColor', 'sw'],
  ['Hat', 'hat', 'opt'], ['Hat colour', 'hatColor', 'sw'],
  ['Top', 'top', 'opt'], ['Top colour', 'topColor', 'sw'],
  ['Bottoms', 'legs', 'opt'], ['Bottoms colour', 'legsColor', 'sw'],
  ['Shoes', 'shoes', 'sw'], ['Shades', 'glasses', 'opt'], ['Chain', 'chain', 'opt'],
];

export function openCreator(look, ride, onChange, onDone) {
  look = { ...look }; ride = { ...ride };
  const body = $('crBody');
  const render = () => {
    body.innerHTML = '';
    for (const [label, key, kind] of ROWS) {
      const row = document.createElement('div'); row.className = 'crRow';
      const lab = document.createElement('div'); lab.className = 'crLbl'; lab.textContent = label; row.appendChild(lab);
      const box = document.createElement('div'); box.className = kind === 'opt' ? 'seg' : 'seg sw';
      const items = kind === 'opt' ? LOOK_OPTIONS[key].map((t, i) => [i, t]) : kind === 'skin' ? SKINS.map((c, i) => [i, c]) : SWATCHES[key].map((c) => [c, c]);
      for (const [val, show] of items) {
        const b = document.createElement('button'); b.type = 'button';
        if (kind === 'opt') b.textContent = show; else { b.style.background = hex(show); b.setAttribute('aria-label', `${label} ${hex(show)}`); }
        if (look[key] === val) b.classList.add('on');
        b.onclick = () => { look[key] = val; render(); onChange(look, ride); };
        box.appendChild(b);
      }
      row.appendChild(box); body.appendChild(row);
    }
    // ride
    const r1 = document.createElement('div'); r1.className = 'crRow';
    r1.innerHTML = '<div class="crLbl">Your ride</div>';
    const seg = document.createElement('div'); seg.className = 'seg';
    for (const t of RIDE_TYPES) { const b = document.createElement('button'); b.type = 'button'; b.textContent = RIDE_NAMES[t]; if (ride.type === t) b.classList.add('on'); b.onclick = () => { ride.type = t; render(); onChange(look, ride); }; seg.appendChild(b); }
    r1.appendChild(seg); body.appendChild(r1);
    const r2 = document.createElement('div'); r2.className = 'crRow';
    r2.innerHTML = '<div class="crLbl">Paint</div>';
    const sw = document.createElement('div'); sw.className = 'seg sw';
    for (const c of RIDE_PAINTS) { const b = document.createElement('button'); b.type = 'button'; b.style.background = hex(c); b.setAttribute('aria-label', 'Paint ' + hex(c)); if (ride.color === c) b.classList.add('on'); b.onclick = () => { ride.color = c; render(); onChange(look, ride); }; sw.appendChild(b); }
    r2.appendChild(sw); body.appendChild(r2);
  };
  render();
  $('crRandom').onclick = () => { look = randomLook(); render(); onChange(look, ride); };
  $('crDone').onclick = () => { $('creator').classList.add('hidden'); onDone(look, ride); };
  $('creator').classList.remove('hidden');
}
