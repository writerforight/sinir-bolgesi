import * as THREE from 'three';

// Survival layer: truck fuel and damage, body warmth, fuel cans to find.
// E on foot: pick up a can nearby, or refuel the truck when standing next to it.
export function init(game) {
  const s = {
    fuel: 70, health: 100, warmth: 100,
    cans: [],
  };
  game.survival = s;
  game.inventory = game.inventory || { meat: 0, hide: 0, fuel: 0 };

  // --- jerrycans: a couple at each cabin, a few scattered on the plain ---
  const canGeo = buildCanGeometry();
  const canMat = new THREE.MeshStandardMaterial({ color: '#c8342a', flatShading: true, roughness: 0.6, metalness: 0.2 });
  const spots = [];
  for (const c of game.world.cabins) for (let i = 0; i < 2; i++) spots.push([c.x + 5 + i * 1.1, c.z + 4 - i * 0.7]);
  // The salvage tutorial needs one guaranteed pickup next to the named wreck.
  if (game.world.landmarks?.wreck) { const w = game.world.landmarks.wreck; spots.push([w.x + 4, w.z + 4], [w.x - 4, w.z - 3]); }
  const rnd = mulberry(77);
  while (spots.length < 22) {
    const x = (rnd() - 0.5) * 480, z = (rnd() - 0.5) * 480;
    if (Math.hypot(x, z) > 40 && game.world.normalAt(x, z).y > 0.9) spots.push([x, z]);
  }
  for (const [x, z] of spots) {
    const m = new THREE.Mesh(canGeo, canMat);
    m.position.set(x, game.world.heightAt(x, z), z);
    m.rotation.y = rnd() * 6.28;
    m.castShadow = true;
    game.scene.add(m);
    s.cans.push({ mesh: m, taken: false });
  }
  // a small glowing marker so cans read from a distance
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffcf6b', transparent: true, opacity: 0.55, depthWrite: false });
  for (const c of s.cans) {
    const g = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), glowMat);
    g.position.y = 1.1;
    c.mesh.add(g);
    c.glow = g;
  }

  // --- UI: three bars + frost overlay + toast ---
  const ui = document.createElement('div');
  ui.id = 'survival';
  ui.innerHTML = ['fuel:YAKIT', 'health:ARAÇ', 'warmth:ISI'].map(k => {
    const [id, label] = k.split(':');
    return `<div class="bar" data-k="${id}"><span>${label}</span><i><b></b></i></div>`;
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

  addEventListener('keydown', e => {
    if (e.code !== 'KeyE' || !game.started || !game.player?.onFoot) return;
    if (game.interactHandled === game.time) return;   // someone else used this E press
    const pp = game.player.position;
    const can = s.cans.find(c => !c.taken && c.mesh.position.distanceTo(pp) < 2.2);
    if (can) {
      game.interactHandled = game.time;
      can.taken = true; can.mesh.visible = false;
      game.inventory.fuel++;
      s.toast(`Yakıt bidonu alındı (${game.inventory.fuel})`);
      game.events.emit('pickup', { kind: 'fuel' });
      return;
    }
    if (game.inventory.fuel > 0 && pp.distanceTo(game.vehicle.body.position) < 3.5 && s.fuel < 99) {
      game.interactHandled = game.time;
      game.inventory.fuel--;
      s.fuel = Math.min(100, s.fuel + 35);
      s.toast('Depo dolduruldu +35');
      game.events.emit('refuel', {});
    }
  });
}

export function update(game, dt) {
  const s = game.survival, v = game.vehicle, p = game.player;
  if (!game.started) return;
  s.ui.tick(dt);

  // fuel use follows engine load; an empty tank or a wreck limits the engine
  s.fuel = Math.max(0, s.fuel - (v.engine && !v.engine.on ? 0 : 0.012 + Math.abs(v.throttle) * v.rpm * 0.2) * dt);
  v.enginePower = s.fuel <= 0 ? 0 : 0.35 + 0.65 * Math.min(1, s.health / 40);
  if (s.fuel <= 0 && !s.warnedFuel) { s.warnedFuel = true; s.toast('Yakıt bitti! Bidon bul ve E ile doldur'); }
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


  // can markers bob
  for (const c of s.cans) if (!c.taken) { c.glow.position.y = 1.1 + Math.sin(game.time * 2 + c.mesh.position.x) * 0.1; c.glow.rotation.y += dt; }

  // UI
  for (const el of s.ui.ui.children) {
    const k = el.dataset.k, val = s[k];
    el.querySelector('b').style.width = val + '%';
    el.classList.toggle('low', val < 25);
  }
  s.ui.frost.style.opacity = String(Math.max(0, (45 - s.warmth) / 45));
}

function buildCanGeometry() {
  const g = new THREE.BoxGeometry(0.42, 0.55, 0.2);
  g.translate(0, 0.275, 0);
  const handle = new THREE.BoxGeometry(0.22, 0.08, 0.08);
  handle.translate(-0.05, 0.6, 0);
  const spout = new THREE.CylinderGeometry(0.04, 0.05, 0.14, 5);
  spout.rotateZ(-0.6); spout.translate(0.17, 0.6, 0);
  return merge([g, handle, spout]);
}

function merge(geos) {
  const pos = [], nor = [];
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
