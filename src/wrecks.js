import * as THREE from 'three';
import { CARS, boxGap } from './carspecs.js';
import { pose, carColliders } from './carbody.js';
import { wreckPlan, buildWreck } from './wreckbody.js';
import { SimEntity, NEAR, ASLEEP, mulberry } from './sim/core.js';
import { Tank, wreckFuel } from './sim/fuel.js';

// Wrecks scattered over the whole valley, each grown from its own seed, each with whatever petrol is
// left in it. Asleep they are two numbers; the body is built when you come near.
const COUNT = 60;
class Wreck extends SimEntity {
  constructor(game, o) {
    super({ id: o.id, x: o.x, z: o.z, near: 90, far: 240 }); const r = mulberry(o.seed + 31);
    this.game = game; this.plan = o.plan; this.car = { x: o.x, z: o.z, yaw: o.yaw }; this.fixture = o.fixture; this.body = null; this.solid = [];
    this.spec = CARS[o.plan.kind]; this.tank = new Tank(this.spec.tank, o.litres ?? wreckFuel(r(), r(), o.plan.state));
  }
  get label() { return this.fixture ? 'hurda araç' : { rust: 'hurda ', sunk: 'kara gömülü ', burnt: 'yanmış ', rolled: 'devrilmiş ' }[this.plan.state] + this.spec.name.toLocaleLowerCase('tr'); }
  gap(p) { return boxGap(p.x, p.z, this.x, this.z, this.car.yaw, this.spec.half); }
  onTier(to, from) {
    if (this.fixture) return;                            // landmarks.js already built this one
    const w = this.game.world;
    if (to === ASLEEP && this.body) { this.game.scene.remove(this.body); this.body.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); this.body = null; }
    if (from === ASLEEP && !this.body && (this.body = buildWreck(this.plan))) { pose(w, this.car, this.spec, this.body.position, this.body.quaternion); this.game.scene.add(this.body); }
    for (const c of this.solid) w.removeCollider(c);
    this.solid = to === NEAR ? carColliders(w, this.car, this.spec) : [];
  }
  save() { return { f: Math.round(this.tank.litres * 10) / 10 }; }
  load(d) { this.tank.litres = d.f; }
}

export function init(game) {
  const { world: w, sim, garage } = game, rnd = mulberry(4242), pts = w.road.points, N = pts.length, list = [];
  const free = (x, z, gap) => Math.hypot(x, z) > 40 && !w.stations.some(s => Math.hypot(s.x - x, s.z - z) < 24) && garage.clear(x, z, 3.2) && !garage.places.some(p => Math.hypot(p.x - x, p.z - z) < 12) && !list.some(p => Math.hypot(p.x - x, p.z - z) < gap);
  const put = (x, z, yaw) => { const i = list.length, seed = 900 + i * 17; list.push(sim.add(new Wreck(game, { id: 'hurda' + i, x, z, yaw, seed, plan: wreckPlan(seed) }))); };
  // a third of them along the road, some in small pile-ups; the rest anywhere on open ground
  for (let k = 0; k < 14; k++) {
    const i = Math.floor((k + rnd() * 0.7) / 14 * N) % N, a = pts[i], b = pts[(i + 2) % N], l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
    for (let n = k % 5 === 0 ? 3 : 1, side = k % 2 ? 1 : -1; n--; side = -side) { const off = 5.6 + rnd() * 2.6, along = n * 6.5, x = a.x - dz * off * side + dx * along, z = a.z + dx * off * side + dz * along; if (w.road.near(x, z).d > 4.6 && free(x, z, 6)) put(x, z, Math.atan2(-dx, -dz) + (rnd() - 0.5) * 2.2); }
  }
  for (let t = 0; t < 3000 && list.length < COUNT; t++) { const R = w.size / 2 - 90, x = (rnd() - 0.5) * 2 * R, z = (rnd() - 0.5) * 2 * R; if (w.road.near(x, z).d > 8 && free(x, z, 45)) put(x, z, rnd() * 6.283); }
  // the wreck of the salvage mission always has something in it
  const L = w.landmarks?.wreck; if (L) list.push(sim.add(new Wreck(game, { id: 'hurdaGorev', x: L.x, z: L.z, yaw: 2.2, seed: 1, fixture: true, litres: 16, plan: { kind: 'sedan', state: 'rust' } })));
  game.wrecks = { list };
}
