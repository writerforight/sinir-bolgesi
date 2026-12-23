import * as THREE from 'three';
import { CAN, RATE, FieldTank, transfer } from './sim/fuel.js';

// Petrol by hand. Hold E for the obvious move, Q for the other way round:
//   in the car beside a pump   E fills the tank
//   on foot at a pump          E fills the jerrycan · Q fills your car if the hose reaches it
//   beside your own car        E pours the can in  · Q draws petrol out
//   beside any other car       E draws petrol out  · Q pours the can in      (wrecks: E only)
// Every holder is a tank from sim/fuel.js, so litres are moved, never made.
const REACH = { car: 1.9, pump: 2.4, hose: 5.5, drive: 3.2 };
const L = x => x < 9.95 ? x.toFixed(1).replace('.', ',') : String(Math.round(x));
let el, can, hose, own;

export function init(game) {
  const F = game.fuelling = { can: new FieldTank(CAN, game.inventory, 'fuel'), actions: [], tip: '', active: null, options: () => options(game) };
  own = { label: 'aracın', get tank() { const c = game.vehicle.spec.tank; return this._c === c ? this._t : (this._c = c, this._t = new FieldTank(c, game.survival, 'fuel', true)); }, gap: p => game.vehicle.gap(p) };
  F.own = own;
  el = document.createElement('div'); el.id = 'fuel-tip'; document.body.appendChild(el);
  const red = new THREE.MeshStandardMaterial({ color: '#b5332a', flatShading: true, roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: '#24272b', flatShading: true });
  can = new THREE.Group(); const add = (g, m, x, y) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, 0); o.castShadow = true; can.add(o); return o; };
  add(new THREE.BoxGeometry(0.36, 0.46, 0.17), red, 0, 0); add(new THREE.BoxGeometry(0.26, 0.3, 0.19), red, 0, -0.02); add(new THREE.BoxGeometry(0.2, 0.04, 0.05), dark, -0.04, 0.28); add(new THREE.CylinderGeometry(0.03, 0.04, 0.14, 6), dark, 0.15, 0.27).rotation.z = -0.6;
  hose = new THREE.Mesh(new THREE.BufferGeometry(), dark); hose.frustumCulled = false;
  can.visible = hose.visible = false; game.scene.add(can, hose);
}

function options(game) {
  const { can: C, own: O } = game.fuelling, v = game.vehicle, p = game.player, out = [], pumps = game.station?.pumps || [];
  const act = (key, from, to, kind, text, at) => out.push({ key, from, to, kind, text, at, why: from.litres < 1e-4 ? (from === C ? 'bidon boş' : 'depo boş') : to.room < 1e-4 ? (to === C ? 'bidon dolu' : 'depo dolu') : '' });
  if (!p.onFoot) {
    if (Math.abs(v.speed) > 1) return out;
    let b = null, bd = REACH.drive; for (const q of pumps) { const d = v.gap(q); if (d < bd) { bd = d; b = q; } }
    if (b) act('KeyE', b.tank, O.tank, 'pump', 'depoyu doldur', { a: b, car: O });
    return out;
  }
  if (p.downed > 0) return out;
  const pp = p.position;
  for (const q of pumps) if (Math.hypot(q.x - pp.x, q.z - pp.z) < REACH.pump) {
    act('KeyE', q.tank, C, 'pump', 'bidonu doldur', { a: q });
    if (v.gap(q) < REACH.hose) act('KeyQ', q.tank, O.tank, 'pump', 'arabayı doldur', { a: q, car: O });
    return out;
  }
  let best = null, bd = REACH.car; const see = e => { const d = e.gap(pp); if (d < bd) { bd = d; best = e; } };
  see(O); for (const e of game.sim.awake) if (e.tank && e.gap) see(e);
  if (!best) return out;
  const name = `${best.label} · ${L(best.tank.litres)} L`, at = { car: best };
  if (best === O) { act('KeyE', C, O.tank, 'pour', 'bidonu depoya boşalt', at); act('KeyQ', O.tank, C, 'siphon', 'depodan bidona çek', at); }
  else { act('KeyE', best.tank, C, 'siphon', 'bidona benzin çek', at); if (!best.plan) act('KeyQ', C, best.tank, 'pour', 'bidonu bu araca boşalt', at); }
  out.name = name; return out;
}

export function update(game, dt) {
  const F = game.fuelling; if (!game.started) return;
  const busy = game.interactHandled !== undefined && game.interactHandled !== F.mine && game.time - game.interactHandled < 0.08 && !F.active;   // another module took this press
  const list = F.actions = options(game), down = k => game.input.down(k);
  let run = null;
  for (const a of list) {
    const fresh = down(a.key) && !F['_' + a.key];
    if (!down(a.key) || a.why || busy) continue;
    if (fresh || (F.active && F.active.key === a.key && F.active.to === a.to && F.active.from === a.from)) { run = a; break; }
  }
  for (const k of ['KeyE', 'KeyQ']) F['_' + k] = down(k);
  if (run) {
    const q = transfer(run.from, run.to, RATE[run.kind], dt), start = !F.active;
    game.interactHandled = F.mine = game.time;                    // E means petrol now, not the mission marker
    run.sum = (F.active?.sum || 0) + q; run.beat = (F.active?.beat ?? 0) - dt;
    if (run.to === F.can && run.kind === 'siphon' && run.from !== own.tank) game.inventory.fuelTaken = (game.inventory.fuelTaken || 0) + q;
    if (start) show(game, run);
    if (run.beat <= 0) { run.beat = run.kind === 'pump' ? 0.16 : 0.27; game.events.emit('fuelflow', { kind: run.kind, level: run.to.litres / run.to.cap }); }
    F.active = run; if (run.kind !== 'pump') tilt(game, run);
  } else if (F.active) {
    const a = F.active; F.active = null; can.visible = hose.visible = false;
    if (a.sum > 0.3) { game.survival.toast(`${L(a.sum)} L · bidonda ${L(F.can.litres)} L, depoda ${L(own.tank.litres)} L`); game.events.emit('refuel', { litres: a.sum, kind: a.kind }); }
  }
  F.tip = list.length ? list.map(a => `${a.key.slice(3)} (basılı tut): ${a.text}${a.why ? ' — ' + a.why : ''}`).join(' · ') : '';
  const live = F.active ? `${F.active.to === F.can ? 'bidon' : F.active.to === own.tank ? 'depo' : 'araç'} doluyor… ${L(F.active.to.litres)} / ${Math.round(F.active.to.cap)} L` : '';
  const html = live ? `<b>${live}</b><i style="--p:${(F.active.to.litres / F.active.to.cap * 100).toFixed(1)}%"></i>` : list.length ? (list.name ? `<small>${list.name}</small>` : '') + list.map(a => `<span class="${a.why ? 'off' : ''}"><kbd>${a.key.slice(3)}</kbd>${a.text}${a.why ? ' · ' + a.why : ''}</span>`).join('') : '';
  if (el._h !== html) el.innerHTML = el._h = html;
}

// the can is held against the car, or the hose runs from the pump to whatever is being filled
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function side(game, car, from, out) {                    // point on the bodywork closest to `from`
  if (car === own) { const b = game.vehicle.body, h = game.vehicle.half; out.copy(from).sub(b.position).applyQuaternion(b.quaternion.clone().invert()); out.set(Math.sign(out.x) * h.x, 0.12, THREE.MathUtils.clamp(out.z, -h.z, h.z * 0.6)).applyQuaternion(b.quaternion).add(b.position); return out; }
  const { x, z, yaw } = car.car, h = car.spec.half, s = Math.sin(yaw), c = Math.cos(yaw), dx = from.x - x, dz = from.z - z, lx = THREE.MathUtils.clamp(c * dx - s * dz, -h.x, h.x), lz = THREE.MathUtils.clamp(s * dx + c * dz, -h.z, h.z);
  return out.set(x + c * lx + s * lz, game.world.heightAt(x, z) + 0.85, z - s * lx + c * lz);
}
function show(game, r) {
  if (r.kind === 'pump') {
    const p = r.at.a; _a.set(p.x, p.top, p.z);
    if (r.at.car) side(game, r.at.car, _a, _b); else { _b.copy(game.player.position).lerp(_a, 0.35); _b.y = game.player.position.y + 0.5; can.visible = true; can.position.copy(_b); can.rotation.set(0, 0, 0); _b.y += 0.3; }
    _c.copy(_a).lerp(_b, 0.5); _c.y = Math.min(_a.y, _b.y) - 0.45;
    hose.geometry.dispose(); hose.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([_a.clone(), _c.clone(), _b.clone()]), 16, 0.03, 5); hose.visible = true;
  } else can.visible = true;
}
function tilt(game, r) {
  side(game, r.at.car, game.player.position, _b); const p = game.player.position, yaw = Math.atan2(p.x - _b.x, p.z - _b.z);
  can.position.set(_b.x + Math.sin(yaw) * 0.32, r.kind === 'pour' ? _b.y + 0.32 : game.world.heightAt(p.x, p.z) + 0.24, _b.z + Math.cos(yaw) * 0.32);
  can.rotation.set(0, yaw + Math.PI / 2, r.kind === 'pour' ? -1.15 - 0.5 * (1 - r.from.litres / r.from.cap) + Math.sin(game.time * 9) * 0.02 : 0, 'YXZ');
}
