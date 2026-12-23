// Petrol bookkeeping without a browser: node --experimental-default-type=module tools/yakit-test.mjs
import assert from 'node:assert/strict';
import { Tank, FieldTank, Pump, transfer, wreckFuel, RATE, CAN } from '../src/sim/fuel.js';
import { CARS } from '../src/carspecs.js';
import { CarSlot } from '../src/sim/carslot.js';
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} / ${b}`);
const T = {
  'litre kaybolmaz, yoktan var olmaz'() { const car = { fuel: 40 }, inv = { fuel: 3 }, a = new FieldTank(50, car, 'fuel', true), b = new FieldTank(CAN, inv, 'fuel'); const sum = a.litres + b.litres; for (let i = 0; i < 5000; i++) { transfer(i % 3 ? a : b, i % 3 ? b : a, 2, 0.05 * (i % 7)); near(a.litres + b.litres, sum); assert(a.litres >= -1e-9 && b.litres <= CAN + 1e-9); } },
  'taşmaz, eksiye düşmez'() { const a = new Tank(50, 6), b = new Tank(20, 17); near(transfer(a, b, 100, 1), 3); near(a.litres, 3); near(b.litres, 20); near(transfer(a, b, 100, 1), 0); near(transfer(b, a, 1000, 1), 20); near(a.litres, 23); },
  'sonuç kare hızına bağlı değil'() { const run = n => { const a = new Tank(60, 44), b = new Tank(20, 1); for (let i = 0; i < n * 4; i++) transfer(a, b, RATE.siphon, 1 / n); return b.litres; }; near(run(15), run(240)); },
  'pompa bitmez, depoyu ağzına kadar doldurur'() { const o = { fuel: 0 }, t = new FieldTank(CARS.firetruck.tank, o, 'fuel', true); let s = 0; while (t.room > 1e-9) { transfer(new Pump(), t, RATE.pump, 0.05); s += 0.05; } near(o.fuel, 100); assert(s < 40, s + ' sn'); },
  'büyük araç aynı yüzdede daha çok litre taşır'() { const l = k => new FieldTank(CARS[k].tank, { fuel: 50 }, 'fuel', true).litres; assert(l('mini') < l('sedan') && l('sedan') < l('truck') && l('truck') < l('firetruck')); for (const c of Object.values(CARS)) assert(c.tank >= 30 && c.tank <= 250); },
  'hurdada az benzin olur; yanmışta hiç'() { let n = 0, s = 0; for (let i = 0; i < 4000; i++) { const f = wreckFuel(Math.random(), Math.random(), 'rust'); if (!f) n++; s += f; assert(f <= 14); } assert(n > 1000 && n < 1400); assert(s / 4000 > 4 && s / 4000 < 7); assert.equal(wreckFuel(0.9, 0.9, 'burnt'), 0); },
  'terk edilmiş aracın benzini kendine ait'() { const c = new CarSlot({ id: 'c', x: 0, z: 0, yaw: 0, seed: 3, pick: () => 'sedan', present: true }), t = new FieldTank(50, c.car, 'fuel', true); t.litres = 9; near(c.car.fuel, 18); near(JSON.parse(JSON.stringify(c.save())).c.fuel, 18); },
};
let bad = 0; for (const [n, f] of Object.entries(T)) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('HATA ' + n + ': ' + e.message); } } process.exit(bad ? 1 : 0);
