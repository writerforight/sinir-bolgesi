import { SimEntity, mulberry, returned, relax } from './core.js';

// A place where somebody left a car. It may be empty; while nobody is around, a new car can turn up
// (exponential waiting time, like the hordes' regrowth). Pure state; garage.js gives it a body.
export const SLOT = { near: 130, far: 330, arrive: 1 / 1400, engineCool: 1 / 400 };
export class CarSlot extends SimEntity {
  constructor({ id, x, z, yaw, seed, pick, present }) {
    super({ id, x, z, near: SLOT.near, far: SLOT.far });
    this.rnd = mulberry(seed); this.pick = pick; this.slot = { x, z, yaw }; this.car = null; this.fixed = false;
    if (present ?? this.rnd() < 0.6) this.arrive();
  }
  arrive() {
    const r = this.rnd;
    this.car = { kind: this.pick(r()), x: this.slot.x, z: this.slot.z, yaw: this.slot.yaw + (r() - 0.5) * 0.16, fuel: r() < 0.15 ? 0 : 8 + r() * 47, health: 45 + r() * 50, temp: 0, tint: Math.floor(r() * 6) };
    this.x = this.car.x; this.z = this.car.z;
  }
  advance(dt) {
    if (this.car) this.car.temp = relax(this.car.temp, 0, SLOT.engineCool, dt);
    else if (!this.fixed && returned(SLOT.arrive, dt, this.rnd)) this.arrive();
  }
  save() { return { c: this.car, f: this.fixed || undefined }; }
  load(d) { this.car = d.c || null; this.fixed = !!d.f; if (this.car) { this.x = this.car.x; this.z = this.car.z; } }
}
