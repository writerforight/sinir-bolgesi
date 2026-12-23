import * as THREE from 'three';
import { CAN } from './sim/fuel.js';

// Survival layer: fuel, damage, body warmth. Petrol itself is handled in fuelling.js.
export function init(game) {
  const s = {
    fuel: 70, health: 100, warmth: 100,
    get can() { return (game.inventory.fuel || 0) / CAN * 100; },
  };
  game.survival = s;
  game.inventory = game.inventory || { meat: 0, hide: 0, fuel: 0, fuelTaken: 0 };   // fuel: litres in the jerrycan you carry

  // --- UI: bars + frost overlay + toast ---
  const ui = document.createElement('div');
  ui.id = 'survival';
  ui.innerHTML = ['fuel:YAKIT', 'can:BİDON', 'health:ARAÇ', 'warmth:ISI'].map(k => {
    const [id, label] = k.split(':');
    return `<div class="bar" data-k="${id}"><span>${label}</span><i><b></b></i><em></em></div>`;
  }).join('');
  document.body.appendChild(ui);
  const frost = document.createElement('div');
  frost.id = 'frost';
  document.body.appendChild(frost);
  const toast = document.createElement('div');
  toast.id = 'toast';
  document.body.appendChild(toast);
  let toastT = 0;
  s.toast = (txt) => { toast.textContent = txt; toast.style.opacity = 1; toastT = 2.6; };
  s.ui = { ui, frost, toast, tick: dt => { toastT -= dt; if (toastT < 0) toast.style.opacity = 0; } };

  game.events.on('impact', e => {
    s.health = Math.max(0, s.health - e.strength * 22);
    if (s.health < 30) s.toast('Araç ağır hasarlı — motor gücü düştü');
  });
  game.events.on('land', e => { s.health = Math.max(0, s.health - Math.max(0, e.strength - 0.4) * 15); });
}

export function update(game, dt) {
  const s = game.survival, v = game.vehicle, p = game.player;
  if (!game.started) return;
  s.ui.tick(dt);

  // fuel use follows engine load; an empty tank or a wreck limits the engine
  s.fuel = Math.max(0, s.fuel - (v.engine && !v.engine.on ? 0 : 0.012 + Math.abs(v.throttle) * v.rpm * 0.2) * dt);
  v.enginePower = s.fuel <= 0 ? 0 : 0.35 + 0.65 * Math.min(1, s.health / 40);
  if (s.fuel <= 0 && !s.warnedFuel) { s.warnedFuel = true; s.toast('Yakıt bitti! İstasyondan ya da bir hurdadan bidonla benzin getir'); }
  if (s.fuel > 0) s.warnedFuel = false;

  // warmth: cold outside, warm in the truck (engine running) or next to a cabin
  const pos = p?.onFoot ? p.position : v.body.position;
  const night = game.weather?.daylight != null ? 1 - game.weather.daylight : 0;
  const storm = game.weather?.snow || 0;
  const nearCabin = game.world.cabins.some(c => Math.hypot(c.x - pos.x, c.z - pos.z) < 9);
  let dw;
  if (nearCabin) dw = 6;
  else if (!p?.onFoot) dw = v.engine?.on ? 3 : -0.25;                 // the heater needs a running engine
  else dw = -(0.45 + storm * 0.9 + night * 0.6) * (p.running ? 0.8 : 1);
  s.warmth = THREE.MathUtils.clamp(s.warmth + dw * dt, 0, 100);
  if (s.warmth < 25 && !s.warnedCold) { s.warnedCold = true; s.toast('Donuyorsun — araca ya da bir kulübeye dön'); }
  if (s.warmth > 40) s.warnedCold = false;


  // UI
  for (const el of s.ui.ui.children) {
    const k = el.dataset.k, val = s[k];
    el.querySelector('b').style.width = val + '%';
    el.classList.toggle('low', val < 25 && k !== 'can');
    const l = k === 'fuel' ? val / 100 * v.spec.tank : k === 'can' ? game.inventory.fuel : -1, t = l < 0 ? '' : Math.round(l) + ' L', em = el.lastElementChild;
    if (em.textContent !== t) em.textContent = t;
  }
  s.ui.frost.style.opacity = String(Math.max(0, (45 - s.warmth) / 45));
}
