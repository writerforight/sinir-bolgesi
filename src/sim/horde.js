import { SimEntity, mulberry, roam, returned, relax } from './core.js';

// A horde: 8-18 zombies that roam together. Pure state; hordes.js gives it bodies.
//   calm     drifts between points of its roaming area
//   curious  walks to where a noise came from
//   hunt     members run as individuals (NEAR tier only, zombies.js)
export const HORDE = { near: 85, far: 290, sigma: 42, rate: 1 / 260, regrow: 1 / 1500, drift: 0.65, march: 1.25, leg: 80 };

export class Horde extends SimEntity {
  // pick: () => zombie type · hpOf: type => hit points · free: (x, z) => may stand here
  constructor({ id, x, z, size, seed, pick, hpOf, free = () => true }) {
    super({ id, x, z, near: HORDE.near, far: HORDE.far, roamR: HORDE.sigma * 3 });
    const rnd = this.rnd = mulberry(seed);
    this.homeX = x; this.homeZ = z; this.free = free; this.hpOf = hpOf;
    this.heading = rnd() * 6.283; this.mood = 'calm'; this.goal = null; this.goalT = 0; this.legT = 0;
    this.members = [];
    for (let i = 0; i < size; i++) {
      const a = rnd() * 6.283, r = 1.2 + Math.sqrt(rnd()) * (4 + size * 0.45), type = pick(rnd());
      this.members.push({ i, type, hp: hpOf(type), alive: true, ox: Math.cos(a) * r, oz: Math.sin(a) * r, sx: Math.cos(a) * r, sz: Math.sin(a) * r, yaw: (rnd() - 0.5) * 0.7 });
    }
  }
  get count() { let n = 0; for (const m of this.members) if (m.alive) n++; return n; }
  spot(dt) {                                           // a point of the roaming law, dt from now
    for (let k = 0; k < 8; k++) {
      const x = roam(this.x, this.homeX, HORDE.sigma, HORDE.rate, dt, this.rnd), z = roam(this.z, this.homeZ, HORDE.sigma, HORDE.rate, dt, this.rnd);
      if (this.free(x, z)) return [x, z];
    }
    return [this.homeX, this.homeZ];
  }
  // it settles where it lost you, otherwise it keeps its old haunts
  anchor() { if (Math.hypot(this.x - this.homeX, this.z - this.homeZ) > HORDE.sigma * 2) { this.homeX = this.x; this.homeZ = this.z; } return [this.homeX, this.homeZ]; }
  advance(dt) {
    [this.x, this.z] = this.spot(dt);
    this.heading += (this.rnd() - 0.5) * 6.283 * (1 - Math.exp(-dt / 30));
    for (const m of this.members) {
      if (!m.alive && returned(HORDE.regrow, dt, this.rnd)) { m.alive = true; m.hp = this.hpOf(m.type); }
      m.ox = relax(m.ox, m.sx, 1 / 20, dt); m.oz = relax(m.oz, m.sz, 1 / 20, dt);     // scattered members gather again
    }
    this.mood = 'calm'; this.goal = null; this.legT = 0;
  }
  hear(x, z, range) {                                  // a noise: the nearer, the surer they come
    if (this.count === 0) return false;
    const d = Math.hypot(this.x - x, this.z - z);
    if (d > range) return false;
    this.mood = 'curious'; this.goal = [x + (this.rnd() - 0.5) * d * 0.15, z + (this.rnd() - 0.5) * d * 0.15]; this.goalT = d / HORDE.march + 12;
    return true;
  }
  // group motion, used while visible in the distance. Each calm leg ends on a sample of the same roaming
  // law that advance() uses, so walking there and sleeping there are statistically the same journey.
  walk(dt) {
    if (this.mood === 'curious') { this.goalT -= dt; if (this.goalT <= 0) { this.mood = 'calm'; this.legT = 0; this.homeX = this.x; this.homeZ = this.z; } }
    if (this.mood === 'calm') { this.legT -= dt; if (this.legT <= 0 || !this.goal) { this.legT = HORDE.leg; this.goal = this.spot(HORDE.leg); } }
    const dx = this.goal[0] - this.x, dz = this.goal[1] - this.z, d = Math.hypot(dx, dz);
    this.speed = 0;
    if (d > 1.5) {
      const want = Math.atan2(dx, dz); let t = want - this.heading; t = Math.atan2(Math.sin(t), Math.cos(t));
      this.heading += t * (1 - Math.exp(-dt * 0.8));
      this.speed = this.mood === 'curious' ? HORDE.march : Math.min(HORDE.drift, d / Math.max(this.legT, 1) + 0.25);
      const nx = this.x + Math.sin(this.heading) * this.speed * dt, nz = this.z + Math.cos(this.heading) * this.speed * dt;
      if (this.free(nx, nz)) { this.x = nx; this.z = nz; } else { this.mood = 'calm'; this.goal = null; this.speed = 0; }
    } else if (this.mood === 'curious') this.goalT = Math.min(this.goalT, 8);
    for (const m of this.members) { m.ox = relax(m.ox, m.sx, 1 / 20, dt); m.oz = relax(m.oz, m.sz, 1 / 20, dt); }
  }
  tickFar(dt) { this.walk(dt); }
  save() { return { p: [+this.x.toFixed(1), +this.z.toFixed(1)], h: [+this.homeX.toFixed(1), +this.homeZ.toFixed(1)], m: this.members.map(m => m.alive ? +m.hp.toFixed(1) : 0) }; }
  load(d) {
    [this.x, this.z] = d.p; [this.homeX, this.homeZ] = d.h; this.goal = null; this.mood = 'calm';
    this.members.forEach((m, i) => { const h = d.m?.[i]; if (h != null) { m.alive = h > 0; m.hp = h > 0 ? h : this.hpOf(m.type); m.ox = m.sx; m.oz = m.sz; } });
  }
}
