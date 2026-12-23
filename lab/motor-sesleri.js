// Engine sound candidates: same drive (start, idle, two revs, pull away, stop), different engines.
import { EngineDSP, PROFILES } from '../src/enginedsp.js';
import { makeEngine, stepEngine } from '../src/drivetrain.js';
const P = PROFILES, mk = (base, o) => ({ ...base, ...o, muffler: { ...base.muffler, ...(o.muffler || {}) }, tick: { ...base.tick, ...(o.tick || {}) } });
// rpm: speed of the engine compared with the game's · eq: [type, Hz, dB, Q] · mech: share of engine-bay noise · grit: distortion
export const OPTIONS = [
  { name: 'Şu anki kamyonet', note: 'V8, oyundaki hali', p: P.v8, rpm: 1, mech: 0.5, eq: [] },
  { name: 'Ağır V8', note: 'kalın, tembel, yumuşak', p: mk(P.v8, { pipeLengths: [0.0152, 0.0179], muffler: { cutoff: 190, load: 420, rpm: 0.045, reflection: -0.6 }, body: [[46, 1, 0.8], [84, 1.2, 0.55], [150, 1.4, 0.22]], rasp: 0.3 }), rpm: 0.78, mech: 0.25, eq: [['lowshelf', 110, 5], ['highshelf', 2200, -8]] },
  { name: 'Açık egzozlu V8', note: 'sert, hırçın, gürültülü', p: mk(P.v8, { pipeLengths: [0.0068, 0.0081], muffler: { cutoff: 700, load: 2300, rpm: 0.2, reflection: -0.35 }, rasp: 1.7 }), rpm: 1.1, mech: 0.3, grit: 2.6, eq: [['peaking', 420, 5, 0.8]] },
  { name: 'Eski küçük araba', note: '4 silindir, tıkırtılı, ince', p: mk(P.i4, { pipeLengths: [0.0058, 0.0066], tick: { frequency: 2700, level: 0.5 }, rasp: 1.1, body: [[95, 1.2, 0.3], [180, 1.4, 0.4], [310, 1.6, 0.3]] }), rpm: 1.05, mech: 0.9, rough: 0.25, eq: [['lowshelf', 130, -5], ['peaking', 900, 4, 0.9]] },
  { name: 'Sıralı 6', note: 'pürüzsüz, akıcı uğultu', p: mk(P.i6, { banks: [0, 0, 0, 0, 0, 0], muffler: { cutoff: 420, load: 900, rpm: 0.1, reflection: -0.5 }, tick: { level: 0.06 }, rasp: 0.5 }), rpm: 1.2, mech: 0.25, eq: [['peaking', 260, 4, 0.8]] },
  { name: 'Eski dizel kamyon', note: 'takırtılı, turbo ıslıklı', p: mk(P.diesel, { tick: { frequency: 2100, level: 0.75 } }), rpm: 0.68, mech: 1.1, eq: [['lowshelf', 90, 4], ['peaking', 1500, 4, 1]] },
  { name: 'Traktör', note: '2 silindir, tek tek patlayan', p: mk(P.diesel, { cylinders: 2, firingOrder: [1, 2], banks: [0, 0], pipeLengths: [0.0118, 0.013], turbo: false, rasp: 0.9, tick: { frequency: 1500, level: 0.5 } }), rpm: 0.72, mech: 0.7, eq: [['peaking', 180, 4, 1]] },
  { name: 'Sessiz modern', note: 'boğuk, geride kalan', p: mk(P.i4, { muffler: { cutoff: 170, load: 260, rpm: 0.03, reflection: -0.4 }, tick: { level: 0.05 }, rasp: 0.18 }), rpm: 0.95, mech: 0.35, eq: [['highshelf', 900, -10]] },
];
export const T = 15;
export function render(o, sr) {
  const keep = P.v8; P.v8 = o.p; const dsp = new EngineDSP(sr); P.v8 = keep;
  const N = 128, len = Math.floor(T * sr / N) * N, ex = new Float32Array(len), me = new Float32Array(len), e = makeEngine(), dt = N / sr;
  let speed = 0, thr = 0, started = 0;
  for (let s = 0; s < len; s += N) {
    const t = s / sr; if (e.on && !started) started = t;
    const u = started ? t - started : -1;                      // seconds since the engine caught
    const gas = (u > 2 && u < 2.5) || (u > 3.6 && u < 4.2) ? 0.8 : u > 5.8 && u < 9.8 ? 1 : 0, driving = u > 5.5;
    thr += (gas - thr) * dt * 7;
    speed = driving ? Math.max(0, speed + (thr * e.power * 3.8 * Math.max(0.25, 1 - speed / 38) - 0.05 * speed - (u > 10.4 ? 7 : 0)) * dt) : 0;
    stepEngine(e, { key: (t > 0.3 && !started) || (t > T - 0.9 && t < T - 0.7), throttle: thr, speed, slip: 0, grounded: driving, fuel: 50, health: 100, cold: 0.3 }, dt);
    dsp.render(ex.subarray(s, s + N), me.subarray(s, s + N), { rpm: e.rpm * (e.cranking ? 1 : o.rpm), load: e.load, fire: e.on ? 1 : 0, starter: e.cranking ? 1 : 0, rough: Math.max(e.rough, o.rough || 0), temp: e.temp, profile: 'v8' });
  }
  const out = new Float32Array(len), g = o.grit;
  for (let i = 0; i < len; i++) { const x = g ? Math.tanh(ex[i] * g) / Math.sqrt(g) : ex[i]; out[i] = x + me[i] * o.mech; }
  return { out, started };
}
