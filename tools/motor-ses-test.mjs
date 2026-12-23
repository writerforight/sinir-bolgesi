// Check engine profiles, spectra, switching, and render cost without a browser.
import assert from 'node:assert/strict';
import { EngineDSP, PROFILES } from '../src/enginedsp.js';

const SR = 48000, BLOCK = 128;
const profiles = Object.keys(PROFILES);
const base = { rpm: 800, load: 0.12, fire: 1, starter: 0, rough: 0.12, temp: 0.5 };

function render(dsp, seconds, controls, collect = false) {
  const ex = new Float32Array(BLOCK), mech = new Float32Array(BLOCK);
  const xs = collect ? [] : null;
  let peak = 0, sum = 0, count = 0;
  const blocks = Math.ceil(seconds * SR / BLOCK);
  for (let b = 0; b < blocks; b++) {
    dsp.render(ex, mech, controls);
    for (let i = 0; i < ex.length; i++) {
      assert(Number.isFinite(ex[i]) && Number.isFinite(mech[i]), 'non-finite sample');
      peak = Math.max(peak, Math.abs(ex[i]), Math.abs(mech[i]));
      if (b * BLOCK + i > blocks * BLOCK - SR * 0.75) {
        sum += ex[i] * ex[i]; count++;
        if (xs) xs.push(ex[i]);
      }
    }
  }
  return { rms: Math.sqrt(sum / Math.max(1, count)), peak, samples: xs };
}

function powerAt(samples, frequency) {
  const omega = 2 * Math.PI * frequency / SR, coeff = 2 * Math.cos(omega);
  let a = 0, b = 0;
  for (const x of samples) { const c = x + coeff * a - b; b = a; a = c; }
  return a * a + b * b - coeff * a * b;
}

function testProfile(profile) {
  const dsp = new EngineDSP(SR);
  const idleTarget = { ...base, profile };
  const idle = render(dsp, 1.45, idleTarget, true);
  const middle = render(dsp, 1.2, { ...base, profile, rpm: 2450, load: 0.62, rough: 0.06 });
  const high = render(dsp, 1.2, { ...base, profile, rpm: 4050, load: 0.95, rough: 0.03 });
  assert(idle.peak < 0.99 && middle.peak < 0.99 && high.peak < 0.99, `${profile} peak ${Math.max(idle.peak, middle.peak, high.peak)}`);
  assert(middle.rms > idle.rms * 1.12, `${profile} throttle did not raise level: idle=${idle.rms}, middle=${middle.rms}`);
  assert(high.rms > idle.rms * 1.35, `${profile} high rpm did not raise level: idle=${idle.rms}, high=${high.rms}`);
  const fundamental = 800 / 120 * PROFILES[profile].cylinders;
  const targetPower = powerAt(idle.samples, fundamental);
  const nearby = [fundamental - 8, fundamental - 5, fundamental + 5, fundamental + 8].map(f => powerAt(idle.samples, f));
  const floor = nearby.reduce((s, x) => s + x, 0) / nearby.length;
  assert(targetPower > floor * 1.4, `${profile} firing fundamental not prominent (${fundamental.toFixed(1)} Hz, ratio ${(targetPower / floor).toFixed(2)})`);
  return { idle: idle.rms, middle: middle.rms, high: high.rms, samples: idle.samples };
}

const results = {};
for (const profile of profiles) results[profile] = testProfile(profile);

for (const profile of profiles) {
  const off = render(new EngineDSP(SR), 0.8, { ...base, profile, rpm: 0, load: 0, fire: 0, starter: 0 }, false);
  assert(off.rms < 0.002, `${profile} motor-off output ${off.rms}`);
}

for (let i = 0; i < profiles.length; i++) for (let j = i + 1; j < profiles.length; j++) {
  const a = results[profiles[i]].samples, b = results[profiles[j]].samples;
  let ab = 0, aa = 0, bb = 0;
  for (let k = 0; k < Math.min(a.length, b.length); k++) { ab += a[k] * b[k]; aa += a[k] ** 2; bb += b[k] ** 2; }
  const correlation = ab / Math.sqrt(aa * bb);
  assert(Math.abs(correlation) < 0.985, `${profiles[i]} and ${profiles[j]} too similar (${correlation})`);
}

{
  const dsp = new EngineDSP(SR), ex = new Float32Array(BLOCK), mech = new Float32Array(BLOCK);
  const controls = { ...base, profile: 'i4', rpm: 1800, load: 0.45 };
  for (let i = 0; i < 80; i++) dsp.render(ex, mech, controls);
  let previous = ex[BLOCK - 1], baseline = 0;
  for (let i = 0; i < 80; i++) {
    dsp.render(ex, mech, controls);
    for (let k = 0; k < BLOCK; k++) { baseline = Math.max(baseline, Math.abs(ex[k] - previous)); previous = ex[k]; }
  }
  controls.profile = 'diesel';
  let first = 0, transitionDelta = 0;
  dsp.render(ex, mech, controls);
  first = Math.abs(ex[0] - previous); transitionDelta = first; previous = ex[0];
  for (let k = 1; k < BLOCK; k++) { transitionDelta = Math.max(transitionDelta, Math.abs(ex[k] - previous)); previous = ex[k]; }
  assert(first < baseline * 1.8 + 0.015, `profile switch jump ${first}, baseline ${baseline}`);
  assert(transitionDelta < baseline * 2.8 + 0.025, `profile transition spike ${transitionDelta}, baseline ${baseline}`);
}

{
  const dsp = new EngineDSP(SR), ex = new Float32Array(BLOCK), mech = new Float32Array(BLOCK);
  const start = performance.now();
  for (let i = 0; i < 1875; i++) dsp.render(ex, mech, { ...base, rpm: 3000, load: 0.8, profile: 'v8' });
  const ratio = (performance.now() - start) / 5000;
  assert(ratio < 0.15, `render load ${(ratio * 100).toFixed(1)}%`);
  console.log(`ok   render load ${(ratio * 100).toFixed(1)}%`);
}

for (const profile of profiles) {
  const r = results[profile];
  console.log(`ok   ${profile}: idle ${r.idle.toFixed(3)}, mid ${r.middle.toFixed(3)}, high ${r.high.toFixed(3)}`);
}
console.log(`ok   profile differences, motor-off silence, and click-free switching`);
