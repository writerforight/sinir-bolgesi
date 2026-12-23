// Renders the engine sound offline: node tools/arac-ses.mjs <out.wav>. Left = exhaust, right = engine bay.
import { writeFileSync } from 'node:fs';
import { EngineDSP } from '../src/enginedsp.js';
import { makeEngine, stepEngine } from '../src/drivetrain.js';
const sr = 48000, N = 128, dsp = new EngineDSP(sr), e = makeEngine(), log = [];
let speed = 0, thr = 0; const T = 26, L = new Float32Array(T * sr), R = new Float32Array(T * sr);
for (let s = 0; s + N <= T * sr; s += N) {
  const t = s / sr, dt = N / sr;
  const key = t > 1 && t < 4 && !e.on || t > 23.5 && t < 23.7, gas = t > 8 && t < 17 ? 1 : 0;
  thr += (gas - thr) * dt * 6;
  speed = Math.max(0, speed + (thr * e.power * 3.4 * Math.max(0.25, 1 - speed / 38) - 0.05 * speed - (t > 20 ? 5 : 0)) * dt);
  for (const n of stepEngine(e, { key, throttle: thr, speed, slip: 0, grounded: true, fuel: 50, health: 100, cold: 0.6 }, dt)) log.push(t.toFixed(2) + ' ' + n + (n === 'shift' ? ' → ' + e.shiftTo : ''));
  dsp.render(L.subarray(s, s + N), R.subarray(s, s + N), { rpm: e.rpm, load: e.load, fire: e.on ? 1 : 0, starter: e.cranking ? 1 : 0, rough: e.rough, temp: e.temp });
}
const buf = Buffer.alloc(44 + L.length * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + L.length * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(L.length * 4, 40);
for (let i = 0; i < L.length; i++) { buf.writeInt16LE(Math.round(L[i] * 32000), 44 + i * 4); buf.writeInt16LE(Math.round(R[i] * 32000), 46 + i * 4); }
writeFileSync(process.argv[2] || 'motor.wav', buf);
console.log(log.join('\n'));
