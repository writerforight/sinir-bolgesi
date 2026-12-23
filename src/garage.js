import * as THREE from 'three';
import { CARS, pickCar, boxGap } from './carspecs.js';
import { buildParked, loadBodies } from './carbody.js';
import { ASLEEP, NEAR, mulberry } from './sim/core.js';
import { CarSlot } from './sim/carslot.js';

// Cars left around the valley. Each place is an entity of the world simulation (sim/): it exists as a few
// numbers until you come near, then it gets a model and becomes solid. Any of them can be driven: the car
// you leave stays exactly where it is, with its own fuel, damage and engine temperature.
const _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();

class ParkedCar extends CarSlot {
  constructor(game, o) { super(o); this.game = game; this.body = null; this.solid = []; }
  get spec() { return CARS[this.car.kind]; }
  onTier(to, from) {
    if (to === ASLEEP) this.hide(); else if (from === ASLEEP) this.show();
    if (to === NEAR) this.setSolid(true); else this.setSolid(false);
  }
  show() {
    if (!this.car || this.body) return;
    const g = this.body = buildParked(this.car.kind, this.car.tint);
    if (!g) return;
    pose(this.game.world, this.car, this.spec, g.position, g.quaternion);
    this.game.scene.add(g);
  }
  hide() {
    if (!this.body) return;
    this.game.scene.remove(this.body);
    this.body.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    this.body = null;
  }
  setSolid(on) {
    const w = this.game.world;
    for (const c of this.solid) w.removeCollider(c); this.solid = [];
    if (!on || !this.car) return;
    const s = this.spec, r = s.half.x, n = Math.max(2, Math.ceil(s.l / (r * 1.6)));
    for (let i = 0; i < n; i++) { const k = (i / (n - 1) * 2 - 1) * (s.half.z - r); this.solid.push(w.addCollider({ x: this.car.x + Math.sin(this.car.yaw) * k, z: this.car.z + Math.cos(this.car.yaw) * k, y: w.heightAt(this.car.x, this.car.z), r, rock: true, car: true })); }
  }
  refresh() { this.setSolid(false); this.hide(); if (this.tier !== ASLEEP) { this.show(); if (this.tier === NEAR) this.setSolid(true); } }
}

// standing pose on the slope
function pose(w, c, s, pos, quat) {
  pos.set(c.x, w.heightAt(c.x, c.z) + s.H, c.z);
  w.normalAt(c.x, c.z, _n);
  quat.setFromUnitVectors(_up, _n).multiply(_q.setFromAxisAngle(_up, c.yaw));
  pos.addScaledVector(_n, s.H * (1 - _n.y));
}

export async function init(game) {
  await loadBodies();
  const w = game.world, sim = game.sim, rnd = mulberry(9137), pts = w.road.points, N = pts.length, places = [];
  // along the road, and off it where people lived or passed: cabins, stations, camps
  const clear = (x, z, r) => !w.onIce(x, z) && !w.collidersNear(x, z).some(t => Math.hypot(t.x - x, t.z - z) < t.r + r) && Math.abs(x) < w.size / 2 - 60 && Math.abs(z) < w.size / 2 - 60 && w.normalAt(x, z, _n).y > 0.95;
  for (let k = 0; k < 13; k++) {
    for (let t = 0; t < 12; t++) {
      const i = Math.floor(((k + 0.15 + t * 0.06) / 13) * N) % N, a = pts[i], b = pts[(i + 2) % N], l = Math.hypot(b.x - a.x, b.z - a.z), side = (k + t) % 2 ? 1 : -1;
      const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, x = a.x - dz * 5.4 * side, z = a.z + dx * 5.4 * side;
      if (Math.hypot(x, z) < 45 || !clear(x, z, 3.4) || places.some(p => Math.hypot(p.x - x, p.z - z) < 26)) continue;
      places.push({ x, z, yaw: Math.atan2(-dx, -dz) + (rnd() < 0.3 ? Math.PI : 0) }); break;
    }
  }
  const around = [...(w.cabins || []), ...(w.pois || []).filter(p => p.label), { x: 330, z: -250 }, { x: -380, z: 300 }, { x: 300, z: 380 }, { x: -420, z: -260 }];
  for (const c of around) for (let t = 0; t < 10; t++) {
    const a = rnd() * 6.283, r = 9 + rnd() * 9, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    if (!clear(x, z, 3.4) || places.some(p => Math.hypot(p.x - x, p.z - z) < 26)) continue;
    places.push({ x, z, yaw: rnd() * 6.283 }); break;
  }
  places.forEach((p, i) => sim.add(new ParkedCar(game, { id: 'arac' + i, ...p, seed: 500 + i * 13, pick: r => pickCar(r), present: i < 3 ? true : undefined })));

  const G = game.garage = {
    n: 0,
    get cars() { return [...sim.all.values()].filter(e => e instanceof ParkedCar && e.car); },
    // closest parked car within reach of a person standing at pos
    nearest(pos, reach = 2) {
      let best = null, bd = reach;
      for (const e of sim.awake) if (e instanceof ParkedCar && e.car) { const d = boxGap(pos.x, pos.z, e.car.x, e.car.z, e.car.yaw, e.spec.half); if (d < bd) { bd = d; best = e; } }
      return best ? { slot: best, gap: bd } : null;
    },
    leaveCurrent() {
      const v = game.vehicle, s = game.survival, b = v.body, yaw = new THREE.Euler().setFromQuaternion(b.quaternion, 'YXZ').y;
      const car = { kind: v.kind, x: b.position.x, z: b.position.z, yaw, fuel: s.fuel, health: s.health, temp: v.engine.temp, tint: v.tint || 0 };
      add('birakilan' + G.n++, car);
    },
    // swap: the current vehicle becomes a parked car, the parked one becomes game.vehicle
    take(slot) {
      const v = game.vehicle, s = game.survival, c = slot.car;
      G.leaveCurrent();
      slot.car = null; slot.refresh();
      if (slot.id.startsWith('birakilan')) sim.remove(slot);
      v.configure(c.kind, c.tint);
      pose(game.world, c, CARS[c.kind], v.body.position, v.body.quaternion);
      v.settle(); s.fuel = c.fuel; s.health = c.health; s.warnedFuel = false;
      Object.assign(v.engine, { on: false, key: 0, rpm: 0, gear: 0, shift: 0, cranking: false, crank: 0, hold: 0, load: 0, temp: c.temp || 0, dry: 0 });
      game.events.emit('vehicleSwitch', { kind: c.kind });
      s.toast?.(`${v.spec.name} · yakıt %${Math.round(c.fuel)} · durum %${Math.round(c.health)}`);
    },
    load(d) { for (const id of Object.keys(d?.e || {})) if (id.startsWith('birakilan') && !sim.all.has(id) && d.e[id].c) { add(id, d.e[id].c); G.n = Math.max(G.n, +id.slice(9) + 1); } },
  };
  function add(id, car) { const e = new ParkedCar(game, { id, x: car.x, z: car.z, yaw: car.yaw, seed: 1, pick: () => car.kind, present: false }); e.car = car; e.fixed = true; return sim.add(e); }
}
