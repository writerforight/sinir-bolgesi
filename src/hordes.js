import { SimWorld, NEAR, FAR, ASLEEP, mulberry } from './sim/core.js';
import { Horde } from './sim/horde.js';
import { TYPES, pickType } from './zombies.js';

// The hordes of the valley and the simulation they live in (sim/core.js explains the three tiers).
// Each horde is a persistent thing with a place and members: shoot five and five are gone, also after
// you drive away and come back. Members borrow Zombie bodies (zombies.js) while anybody could see them.
const HORDES = 18, SIZE = [8, 18];

class LiveHorde extends Horde {
  constructor(game, o) { super(o); this.game = game; this.bodies = []; }
  onTier(to, from) {
    const Z = this.game.zombies;
    if (from === ASLEEP) {
      for (const m of this.members) {
        if (!m.alive) continue;
        const z = Z.acquire();
        Z.dress(z, m.type, m.hp); z.horde = this; z.m = m;
        z.pos.set(this.x + m.ox, 0, this.z + m.oz); z.pos.y = this.game.world.heightAt(z.pos.x, z.pos.z); z.heading = this.heading + m.yaw;
        this.bodies.push(z);
      }
    }
    if (to === ASLEEP) { for (const z of this.bodies) if (z.horde === this) Z.release(z); this.bodies = []; this.mood = 'calm'; this.goal = null; this.urgent = false; }
    if (to === FAR && from === NEAR) this.remember();
  }
  // where everybody stands, as offsets from the middle
  remember() { for (const z of this.bodies) if (z.horde === this && z.m.alive) { z.m.ox = z.pos.x - this.x; z.m.oz = z.pos.z - this.z; } }
  tickNear(dt) {
    this.bodies = this.bodies.filter(z => z.horde === this);
    let n = 0, x = 0, zz = 0, hunting = 0;
    for (const z of this.bodies) {
      if (!z.m.alive) continue;
      n++; x += z.pos.x; zz += z.pos.z; if (z.state !== 'wander' || z.alertIn >= 0) hunting++;
      z.m.hp = z.hp;
    }
    if (hunting) { this.mood = 'hunt'; this.urgent = true; this.x = x / n; this.z = zz / n; }
    else {
      if (this.mood === 'hunt') { this.mood = 'calm'; this.legT = 0; this.goal = null; this.homeX = this.x; this.homeZ = this.z; }   // lost you: stay around here
      this.urgent = false; this.walk(dt);
    }
    this.remember();
  }
}

export function init(game) {
  const w = game.world, half = w.size / 2, base = game.military ? { x: 400, z: -360 } : null, rnd = mulberry(4711);
  const camp = w.camp?.position;
  const free = (x, z) => Math.abs(x) < half - 40 && Math.abs(z) < half - 40 && !w.onIce(x, z) && !(camp && Math.hypot(x - camp.x, z - camp.z) < 75) && !(base && Math.hypot(x - base.x, z - base.z) < 130);
  const sim = game.sim = new SimWorld(80);
  // spread evenly: each new horde takes the best of a few random places (farthest from the others)
  const spots = [];
  for (let i = 0; i < HORDES; i++) {
    let best = null, bd = -1;
    for (let k = 0; k < 24; k++) {
      const x = (rnd() - 0.5) * (w.size - 200), z = (rnd() - 0.5) * (w.size - 200);
      if (!free(x, z) || Math.hypot(x, z) < 170) continue;
      const d = Math.min(400, ...spots.map(s => Math.hypot(s[0] - x, s[1] - z)));
      if (d > bd) { bd = d; best = [x, z]; }
    }
    spots.push(best);
    sim.add(new LiveHorde(game, { id: 'suru' + i, x: best[0], z: best[1], size: SIZE[0] + Math.floor(rnd() * (SIZE[1] - SIZE[0] + 1)), seed: 100 + i * 37, free, hpOf: t => TYPES[t].hp, pick: r => { const t = pickType(r); return t === 'crawler' ? 'walker' : t; } }));
  }
  const H = game.hordes = {
    sim, senses: 1, vigour: 1, soundT: 8, hornT: 0,
    get list() { return [...sim.all.values()].filter(e => e instanceof LiveHorde); },
    // a noise at x, z: hordes in earshot come to look, close ones attack at once
    noise(x, z, range) {
      if (game.settings?.zombies === 'off') return;
      for (const h of sim.awake) {
        if (!(h instanceof LiveHorde) || h.mood === 'hunt' || !h.hear(x, z, range)) continue;
        if (h.tier === NEAR && Math.hypot(h.x - x, h.z - z) < 45) for (const b of h.bodies) game.zombies.alert(b, 0.2 + Math.random() * 0.9);
      }
    },
    // one of them was hit: all of them come, wherever they are
    provoke(z) {
      const h = z.horde; if (!h) return;
      h.urgent = true; h.mood = 'hunt';
      if (h.tier !== NEAR) sim.setTier(h, NEAR);
      for (const b of h.bodies) { if (b !== z) game.zombies.alert(b, 0.15 + b.pos.distanceTo(z.pos) * 0.07 + Math.random() * 0.3); b.lostT = -30; }   // a shot horde does not give up soon
    },
  };
  game.events.on('shot', e => {
    if (!e || e.quiet || e.silent || !e.origin) return;
    H.noise(e.origin.x, e.origin.z, { rifle: 210, shotgun: 190, pistol: 130 }[e.weapon] ?? 150);
  });
}

export function update(game, dt) {
  const H = game.hordes;
  if (!H || !game.started) return;
  const mode = game.settings?.zombies ?? 'night', night = (game.weather?.daylight ?? 1) < 0.3, from = game.player?.onFoot ? game.player.position : game.vehicle.body.position;
  if (mode === 'off') { for (const h of H.list) H.sim.setTier(h, ASLEEP); }
  const strong = night || mode === 'always';
  H.senses = strong ? 1 : 0.6; H.vigour = strong ? 1 : 0.75;            // daylight makes them slow and dull
  const saved = mode === 'off' ? H.list : null;
  if (saved) for (const h of saved) h.far = h.near = -1;                // switched off: nobody wakes
  else if (H.wasOff) for (const h of H.list) { h.near = 85; h.far = 290; }
  H.wasOff = !!saved;
  H.sim.update(from.x, from.z, dt);
  if (saved) return;

  H.hornT -= dt;
  if (game.vehicle.horn && H.hornT <= 0) { H.hornT = 1; H.noise(from.x, from.z, 160); }
  // their moaning carries a long way
  H.soundT -= dt;
  if (H.soundT <= 0) {
    let near = null, nd = 330;
    for (const h of H.sim.awake) if (h instanceof LiveHorde && h.count) { const d = Math.hypot(h.x - from.x, h.z - from.z); if (d < nd) { nd = d; near = h; } }
    H.soundT = 3;
    if (near) { H.soundT = 11 + Math.random() * 12; game.events.emit('distantHorde', { pos: { x: near.x, y: from.y, z: near.z }, size: near.count, dist: nd }); }
  }
}
