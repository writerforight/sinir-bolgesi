// World simulation core. Plain maths and bookkeeping, no graphics (tested in tools/sim-test.mjs).
//
// The world holds many entities (hordes, cars), but only those near the player are worth computing.
// Every entity is in one of three tiers, by distance to the player:
//   NEAR    full simulation, every frame (bodies, AI, physics)
//   FAR     visible in the distance: cheap group motion
//   ASLEEP  costs nothing at all; it only remembers the time it fell asleep
// When a sleeper is needed again, advance(dt) jumps it over the whole missed time in one step. That is
// only honest if one long jump gives the same result as many short ones, so every law used while asleep
// must be a semigroup: P(s) · P(t) = P(s + t). Three such laws cover the game:
//   roam    Ornstein-Uhlenbeck: wander that is pulled back to a home   x' = m + (x-m)e^{-kt} + noise
//   regrow  each lost member returns after an exponential waiting time
//   relax   exponential return of a number to its rest value
// Nothing is therefore lost or invented by not looking: kills, wounds, fuel and places persist.
export const NEAR = 2, FAR = 1, ASLEEP = 0;

export function mulberry(a) {
  const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return f;
}
export const gauss = rnd => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

export const relax = (x, rest, rate, dt) => rest + (x - rest) * Math.exp(-rate * dt);
// exact step of an Ornstein-Uhlenbeck process; sigma is its long-run spread around the home
export function roam(x, home, sigma, rate, dt, rnd) {
  const e = Math.exp(-rate * dt);
  return home + (x - home) * e + sigma * Math.sqrt(1 - e * e) * gauss(rnd);
}
export const returned = (rate, dt, rnd) => rnd() < 1 - Math.exp(-rate * dt);

// Hash grid over the plane: a query only touches the cells it overlaps, whatever the world holds.
export class Grid {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  key(x, z) { return Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663; }
  add(o, x, z) { const k = this.key(x, z), a = this.map.get(k); if (a) a.push(o); else this.map.set(k, [o]); return k; }
  remove(o, k) { const a = this.map.get(k), i = a ? a.indexOf(o) : -1; if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); if (!a.length) this.map.delete(k); } }
  clear() { this.map.clear(); }
  each(x, z, r, fn) {
    const c = this.cell, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c), seen = new Set();
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = i * 73856093 ^ j * 19349663;
      if (seen.has(k)) continue; seen.add(k);          // two cells may share a hash
      const a = this.map.get(k); if (a) for (const o of a) fn(o);
    }
  }
}

// Base class of everything that lives in the world. Subclasses fill in what they need.
export class SimEntity {
  constructor({ id, x, z, near, far, roamR = 0 }) {
    this.id = id; this.x = x; this.z = z;
    this.near = near; this.far = far;                  // tier radii in metres
    this.roamR = roamR;                                // how far it may drift from its anchor while asleep
    this.anchorX = x; this.anchorZ = z;                // where the grid files it
    this.tier = ASLEEP; this.since = 0; this.world = null; this.urgent = false;
  }
  advance(dt) {}                                       // jump over time spent asleep (exact, any length)
  tickFar(dt) {}
  tickNear(dt) {}
  onTier(to, from) {}                                  // build or free bodies here
  anchor() { return [this.x, this.z]; }                // where to look for it while it sleeps
  save() { return null; }
  load(d) {}
}

const MARGIN = 1.25;                                   // leave a tier 25 % further out than you entered it: no flicker
export class SimWorld {
  constructor(cell = 80) { this.grid = new Grid(cell); this.all = new Map(); this.awake = new Set(); this.time = 0; this.reach = 0; this.stats = { near: 0, far: 0, asleep: 0, checked: 0 }; }
  add(e) {
    e.world = this; e.since = this.time; this.all.set(e.id, e);
    e._cell = this.grid.add(e, e.anchorX, e.anchorZ); this.reach = Math.max(this.reach, e.far + e.roamR);
    return e;
  }
  remove(e) { this.setTier(e, ASLEEP); this.grid.remove(e, e._cell); this.all.delete(e.id); e.world = null; }
  // file it under a new anchor (it settled somewhere else)
  settle(e) { const [x, z] = e.anchor();  this.grid.remove(e, e._cell); e.anchorX = x; e.anchorZ = z; e._cell = this.grid.add(e, x, z); }
  // bring a sleeper up to the present
  wake(e) { const gap = this.time - e.since; if (gap > 0) e.advance(gap); e.since = this.time; }
  setTier(e, tier) {
    if (tier === e.tier) return;
    const from = e.tier;
    if (from === ASLEEP) this.wake(e);
    e.tier = tier; e.onTier(tier, from);
    if (tier === ASLEEP) { this.awake.delete(e); e.since = this.time; this.settle(e); } else this.awake.add(e);
  }
  want(e, x, z) {
    if (e.urgent) return NEAR;                         // hunting or wounded: stays fully simulated wherever it is
    const d = Math.hypot(e.x - x, e.z - z), m = MARGIN;
    if (d < (e.tier === NEAR ? e.near * m : e.near)) return NEAR;
    return d < (e.tier >= FAR ? e.far * m : e.far) ? FAR : ASLEEP;
  }
  update(x, z, dt) {
    this.time += dt;
    const s = this.stats; s.near = s.far = s.checked = 0;
    // sleepers are looked at a few times a second, and only in the cells around the player
    this._scan = (this._scan || 0) - dt;
    if (this._scan <= 0) {
      this._scan = 0.25;
      const found = [];
      this.grid.each(x, z, this.reach, e => { s.checked++; if (e.tier === ASLEEP && Math.hypot(e.anchorX - x, e.anchorZ - z) < e.far + e.roamR) found.push(e); });
      for (const e of found) { this.wake(e); const t = this.want(e, x, z); if (t) this.setTier(e, t); }
    }
    for (const e of [...this.awake]) {
      this.setTier(e, this.want(e, x, z));
      if (e.tier === NEAR) { s.near++; e.tickNear(dt); } else if (e.tier === FAR) { s.far++; e.tickFar(dt); }
      e.since = this.time;
    }
    s.asleep = this.all.size - this.awake.size;
  }
  save() { const o = {}; for (const e of this.all.values()) { if (e.tier === ASLEEP) this.wake(e); const d = e.save(); if (d) o[e.id] = d; } return { t: this.time, e: o }; }
  load(d) {
    if (!d?.e) return;
    this.time = d.t || 0;
    for (const e of [...this.all.values()]) { const s = d.e[e.id]; if (this.awake.has(e)) this.setTier(e, ASLEEP); e.since = this.time; if (s) { e.load(s); this.settle(e); } }
  }
}
