// Ignition, gearbox and sound checks without a browser:
//   node --experimental-default-type=module tools/arac-test.mjs
import assert from 'node:assert/strict';
import { makeEngine, stepEngine, wheelRpm, REDLINE, RATIOS } from '../src/drivetrain.js';
import { EngineDSP } from '../src/enginedsp.js';
const DT = 1 / 60, base = { key: false, auto: false, throttle: 0, speed: 0, slip: 0, grounded: true, fuel: 50, health: 100, cold: 0.5 };
const run = (e, sec, o = {}, each) => { const ev = []; for (let t = 0; t < sec; t += DT) { const i = { ...base, ...o }; each?.(i, t); ev.push(...stepEngine(e, i, DT)); assert(Number.isFinite(e.rpm) && e.rpm >= 0 && e.rpm <= REDLINE, 'rpm in range'); } return ev; };
const started = (o = {}) => { const e = makeEngine(); run(e, 4, { ...o, key: true }); run(e, 1, o); return e; };
const T = {
  'motor kapalıyken güç yok'() { const e = makeEngine(); run(e, 3, { throttle: 1 }); assert.equal(e.on, false); assert.equal(e.power, 0); assert.equal(e.rpm, 0); },
  'kısa dokunuş çalıştırmaz'() { const e = makeEngine(); const ev = run(e, 0.4, { key: true }); ev.push(...run(e, 0.5)); assert.equal(e.on, false); assert(ev.includes('short')); },
  'basılı tutunca bir kez çalışır, tuşu bırakmadan kapanmaz'() { const e = makeEngine(); const ev = run(e, 8, { key: true }); assert.equal(e.on, true); assert.deepEqual(ev.filter(x => ['key', 'crank', 'catch', 'off'].includes(x)), ['key', 'crank', 'catch']); },
  'çalışırken T kapatır, yeniden çalıştırır'() { const e = started(); assert(run(e, 0.1, { key: true }).includes('off')); assert.equal(e.on, false); run(e, 3); assert(e.rpm < 5, 'winds down'); run(e, 4, { key: true }); assert.equal(e.on, true); },
  'kapatırken T basılı kalsa da yeniden marş basmaz'() { const e = started(); const ev = run(e, 5, { key: true }); assert(!ev.includes('crank')); assert.equal(e.on, false); },
  'rölanti 700-1050'() { const e = started(); run(e, 5, {}, () => {}); assert(e.rpm > 700 && e.rpm < 1050, e.rpm); assert.equal(e.gear, 0); },
  'yakıtsız çalışmaz'() { const e = makeEngine(); const ev = run(e, 6, { key: true, fuel: 0 }); assert.equal(e.on, false); assert.equal(ev.filter(x => x === 'nofuel').length, 1); },
  'yakıt bitince stop eder'() { const e = started(); assert(run(e, 3, { fuel: 0, throttle: 1 }).includes('stall')); assert.equal(e.on, false); },
  'soğuk ve hasarlı marş uzar'() { const time = o => { const e = makeEngine(); if (o.temp) e.temp = o.temp; let t = 0; while (!e.on && t < 9) { stepEngine(e, { ...base, ...o, key: true }, DT); t += DT; } return t; }; const warm = time({ temp: 1 }), cold = time({ cold: 1 }), hurt = time({ cold: 1, health: 20 }); assert(warm < cold && cold < hurt && hurt < 4, [warm, cold, hurt].join()); },
  'otomatik kontak gazla çalıştırır'() { const e = makeEngine(); run(e, 4, { auto: true, throttle: 1 }); assert.equal(e.on, true); },
  'tam gazda 1→5, vites avlanması yok'() { const e = started(); let v = 0; const ev = run(e, 40, { throttle: 1 }, i => { v = Math.min(33, v + 1.2 * DT * 1); i.speed = v; }); assert.equal(e.gear, 5); assert.equal(ev.filter(x => x === 'shift').length, 5); },
  'sabit hızlarda vites avlanmaz'() { for (let v = 1; v < 33; v += 0.7) for (const throttle of [0, 0.5, 1]) { const e = started(); run(e, 12, { speed: v, throttle: Math.max(throttle, 0.15) }); assert(!run(e, 10, { speed: v, throttle: Math.max(throttle, 0.15) }).includes('shift'), `hunting at ${v}`); } },
  'geri vites ve durunca boş'() { const e = started(); run(e, 1, { throttle: -0.55 }); assert.equal(e.gear, -1); run(e, 2); assert.equal(e.gear, 0); run(e, 1, { throttle: 1 }); assert.equal(e.gear, 1); },
  'vites geçişinde güç kesilir'() { const e = started(); stepEngine(e, { ...base, throttle: 1 }, DT); assert(e.shift > 0 && e.power < 0.3); },
  'havada kesiciye dayanır'() { const e = started(); run(e, 5, { throttle: 1, grounded: false }); assert(e.rpm > 4500); },
  'düşük kare hızında kararlı'() { const e = makeEngine(); for (let i = 0; i < 200; i++) stepEngine(e, { ...base, key: i < 80, throttle: i > 90 ? 1 : 0, speed: i > 90 ? 12 : 0 }, 1 / 20); assert(e.on && e.rpm > 800 && e.rpm <= REDLINE); },
  'ses: kırpılmaz, NaN yok, gazla yükselir, kapalıyken susar'() {
    const lv = (t, sec = 1.5) => { const d = new EngineDSP(48000), a = new Float32Array(128), b = new Float32Array(128); let s = 0, n = 0, pk = 0; for (let i = 0; i < sec * 375; i++) { d.render(a, b, t); if (i > 190) for (let k = 0; k < 128; k++) { assert(Number.isFinite(a[k] + b[k])); s += a[k] ** 2; n++; pk = Math.max(pk, Math.abs(a[k]), Math.abs(b[k])); } } assert(pk < 0.99, 'clipping ' + pk); return Math.sqrt(s / n); };
    const o = { load: 0, fire: 1, starter: 0, rough: 0, temp: 0.5 };
    const idle = lv({ ...o, rpm: 800 }), full = lv({ ...o, rpm: 3500, load: 1 }), off = lv({ ...o, rpm: 0, fire: 0 }); lv({ ...o, rpm: 5200, load: 1, rough: 0.8 });
    assert(idle > 0.03, 'idle audible ' + idle); assert(full > idle * 2); assert(off < 0.002, 'silent when off ' + off); },
  'ses: gerçek zamandan çok hızlı'() { const d = new EngineDSP(48000), a = new Float32Array(128), b = new Float32Array(128), t0 = performance.now(); for (let i = 0; i < 1875; i++) d.render(a, b, { rpm: 3000, load: 1, fire: 1, starter: 0, rough: 0, temp: 1 }); const r = (performance.now() - t0) / 5000; assert(r < 0.15, 'load ' + r); console.log('   ses işlemci yükü %' + (r * 100).toFixed(1)); },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('HATA ' + n + ': ' + e.message); } }
process.exit(bad ? 1 : 0);
