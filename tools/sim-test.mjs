// World simulation without a browser: node --experimental-default-type=module tools/sim-test.mjs
import assert from 'node:assert/strict';
import { SimWorld, SimEntity, NEAR, FAR, ASLEEP, roam, returned, relax, mulberry } from '../src/sim/core.js';
import { Horde, HORDE } from '../src/sim/horde.js';
import { CarSlot, SLOT } from '../src/sim/carslot.js';
const stats = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; return [m, Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length)]; };
const near = (a, b, tol, msg) => assert(Math.abs(a - b) < tol, `${msg}: ${a.toFixed(3)} / ${b.toFixed(3)}`);
const mk = (o = {}) => new Horde({ id: 'h', x: 100, z: 0, size: 14, seed: 5, pick: () => 'walker', hpOf: () => 3, ...o });
const T = {
  'uyku yasası: tek uzun adım = çok kısa adım (gezinme)'() {
    const rnd = mulberry(1), N = 20000, T = 300, one = [], many = [];
    for (let i = 0; i < N; i++) { one.push(roam(120, 40, 42, HORDE.rate, T, rnd)); let x = 120; for (let k = 0; k < 30; k++) x = roam(x, 40, 42, HORDE.rate, T / 30, rnd); many.push(x); }
    const [m1, s1] = stats(one), [m2, s2] = stats(many), m = 40 + 80 * Math.exp(-T * HORDE.rate), s = 42 * Math.sqrt(1 - Math.exp(-2 * T * HORDE.rate));
    near(m1, m, 1, 'ortalama (tek)'); near(m2, m, 1, 'ortalama (çok)'); near(s1, s, 0.8, 'yayılım (tek)'); near(s2, s, 0.8, 'yayılım (çok)');
  },
  'uyku yasası: yeniden çoğalma adım boyundan bağımsız'() {
    const rnd = mulberry(2), N = 20000, T = 900; let a = 0, b = 0;
    for (let i = 0; i < N; i++) { if (returned(HORDE.regrow, T, rnd)) a++; let up = false; for (let k = 0; k < 45 && !up; k++) up = returned(HORDE.regrow, T / 45, rnd); if (up) b++; }
    const p = 1 - Math.exp(-T * HORDE.regrow); near(a / N, p, 0.015, 'tek'); near(b / N, p, 0.015, 'çok');
    near(relax(relax(9, 2, 0.1, 3), 2, 0.1, 4), relax(9, 2, 0.1, 7), 1e-12, 'relax');
  },
  'yürüyen sürü ile uyuyan sürü aynı dağılıma varır'() {
    const walk = [], sleep = [];
    for (let i = 0; i < 500; i++) { const a = mk({ seed: i + 1, x: 0 }), b = mk({ seed: i + 9001, x: 0 }); for (let t = 0; t < 2400; t += 0.5) a.walk(0.5); b.advance(2400); walk.push(a.x); sleep.push(b.x); }
    const [m1, s1] = stats(walk), [m2, s2] = stats(sleep); near(m1, m2, 7, 'ortalama'); assert(s1 / s2 > 0.75 && s1 / s2 < 1.25, `yayılım ${s1} ${s2}`);
  },
  'uzaktakiler hiç hesaplanmaz; maliyet dünyanın büyüklüğüne bağlı değil'() {
    let ticks = 0;
    class E extends SimEntity { advance() { ticks++; } tickFar() { ticks++; } tickNear() { ticks++; } }
    const run = n => { const w = new SimWorld(80), r = mulberry(3), L = Math.sqrt(n) * 60; for (let i = 0; i < n; i++) w.add(new E({ id: i, x: (r() - 0.5) * L, z: (r() - 0.5) * L, near: 80, far: 250 })); ticks = 0; let ck = 0; for (let k = 0; k < 60; k++) { w.update(0, 0, 1 / 60); ck = Math.max(ck, w.stats.checked); } return [ticks, ck, w.stats]; };
    const [t1, c1] = run(1000), [t2, c2, s2] = run(100000);
    assert(t2 < t1 * 1.6 && c2 < c1 * 1.6, `${t1} ${t2} · ${c1} ${c2}`); assert(s2.asleep > 99900); console.log(`   100000 varlık: karede ${(t2 / 60).toFixed(0)} hesap, ${s2.asleep} uykuda`);
  },
  'katman sınırında titreme yok'() {
    const w = new SimWorld(), h = w.add(mk()); let flips = 0; h.onTier = () => flips++; h.walk = () => {};
    for (let i = 0; i < 600; i++) w.update(100 - HORDE.near + Math.sin(i) * 6, 0, 1 / 60);
    assert(flips <= 2, 'geçiş ' + flips);
  },
  'öldürülen ölü kalır, yaralı yaralı kalır'() {
    const w = new SimWorld(), h = w.add(mk()); w.update(100, 0, 0.1); assert.equal(h.tier, NEAR);
    for (let i = 0; i < 5; i++) { h.members[i].alive = false; h.members[i].hp = 0; } h.members[7].hp = 1;
    for (let i = 0; i < 20; i++) w.update(900, 900, 0.1); assert.equal(h.tier, ASLEEP);
    w.update(h.homeX, h.homeZ, 0.3); assert.notEqual(h.tier, ASLEEP); assert.equal(h.count, 9); assert.equal(h.members[7].hp, 1);
  },
  'uzun süre sonra sürü kısmen toparlanır'() { let n = 0; for (let i = 0; i < 200; i++) { const h = mk({ seed: i + 1 }); h.members.forEach(m => { m.alive = false; }); h.advance(1500); n += h.count; } near(n / 200 / 14, 1 - Math.exp(-1), 0.04, 'oran'); },
  'avdaki sürü uzakta da uyumaz'() { const w = new SimWorld(), h = w.add(mk()); w.update(100, 0, 0.1); h.urgent = true; for (let i = 0; i < 20; i++) w.update(900, 0, 0.1); assert.equal(h.tier, NEAR); },
  'yer değiştiren varlık yeni yerinde bulunur'() { const w = new SimWorld(), h = w.add(mk()); w.update(100, 0, 0.1); h.x = 500; h.z = 300; w.update(-900, 0, 0.3); assert.equal(h.tier, ASLEEP); w.update(500, 300, 0.3); w.update(500, 300, 0.3); assert.notEqual(h.tier, ASLEEP); },
  'ses: menzildeki gelir, dışındaki gelmez'() { const h = mk(); assert(!h.hear(400, 0, 200)); assert(h.hear(220, 0, 200)); const d0 = Math.hypot(h.x - 220, h.z); for (let i = 0; i < 400; i++) h.walk(0.1); assert(Math.hypot(h.x - 220, h.z) < d0 - 25); },
  'yasak bölgeye girmez'() { const h = mk({ free: x => x > 60 }); for (let i = 0; i < 300; i++) h.advance(60); for (let i = 0; i < 20000; i++) { h.walk(0.2); assert(h.x > 60); } },
  'kayıt: her şey geri gelir'() {
    const a = new SimWorld(), h = a.add(mk()); h.x = 130; h.members[2].alive = false; h.members[3].hp = 2; const c = a.add(new CarSlot({ id: 'c', x: 9, z: 9, yaw: 0, seed: 3, pick: () => 'sedan', present: true })); c.car.fuel = 12.5;
    const d = JSON.parse(JSON.stringify(a.save())), b = new SimWorld(), h2 = b.add(mk()), c2 = b.add(new CarSlot({ id: 'c', x: 9, z: 9, yaw: 0, seed: 3, pick: () => 'sedan', present: false })); b.load(d);
    assert.equal(h2.count, 13); assert.equal(h2.members[3].hp, 2); near(h2.x, 130, 0.1, 'x'); assert.equal(c2.car.fuel, 12.5);
  },
  'boş park yerine zamanla araç gelir, elle bırakılana gelmez'() {
    let n = 0; for (let i = 0; i < 400; i++) { const c = new CarSlot({ id: i, x: 0, z: 0, yaw: 0, seed: i + 1, pick: () => 'van', present: false }); c.advance(1400); if (c.car) n++; } near(n / 400, 1 - Math.exp(-1), 0.08, 'oran');
    const c = new CarSlot({ id: 'x', x: 0, z: 0, yaw: 0, seed: 1, pick: () => 'van', present: false }); c.fixed = true; c.advance(1e6); assert.equal(c.car, null);
  },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('HATA ' + n + ': ' + e.message); } }
process.exit(bad ? 1 : 0);
