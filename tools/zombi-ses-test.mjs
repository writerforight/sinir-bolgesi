import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { CALLS, VOICES, renderVoice } from '../src/zombievoice.js';

const SAMPLE_RATE = 48000;
const TYPES = Object.keys(VOICES);
const OUTPUT_DIR = process.argv[2] ? path.resolve(process.argv[2]) : null;

function expectedDurationRange(type, call) {
  if (call === 'idle') return [1.6, 2.6];
  if (call === 'alert') return [0.85, 1.3];
  if (call === 'attack') return [0.5, 0.8];
  if (call === 'hurt') return [0.3, 0.5];
  if (call === 'die') return [1.4, 2.2];
  return type === 'screamer' ? [1.65, 2.3] : [1.1, 1.6];
}

function spectralCentroid(samples, sampleRate) {
  const size = 16384;
  const start = Math.max(0, Math.floor((samples.length - size) / 2));
  const real = new Float64Array(size);
  const imag = new Float64Array(size);

  for (let index = 0; index < size; index += 1) {
    const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / (size - 1));
    real[index] = (samples[start + index] ?? 0) * window;
  }

  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }

  for (let span = 2; span <= size; span <<= 1) {
    const half = span >> 1;
    const angle = -2 * Math.PI / span;
    const stepReal = Math.cos(angle);
    const stepImag = Math.sin(angle);
    for (let offset = 0; offset < size; offset += span) {
      let twiddleReal = 1;
      let twiddleImag = 0;
      for (let index = 0; index < half; index += 1) {
        const even = offset + index;
        const odd = even + half;
        const oddReal = real[odd] * twiddleReal - imag[odd] * twiddleImag;
        const oddImag = real[odd] * twiddleImag + imag[odd] * twiddleReal;
        real[odd] = real[even] - oddReal;
        imag[odd] = imag[even] - oddImag;
        real[even] += oddReal;
        imag[even] += oddImag;
        const nextReal = twiddleReal * stepReal - twiddleImag * stepImag;
        twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal;
        twiddleReal = nextReal;
      }
    }
  }

  let weightedMagnitude = 0;
  let magnitudeSum = 0;
  for (let bin = 1; bin < size / 2; bin += 1) {
    const magnitude = Math.hypot(real[bin], imag[bin]);
    weightedMagnitude += magnitude * bin * sampleRate / size;
    magnitudeSum += magnitude;
  }
  return weightedMagnitude / magnitudeSum;
}

function writeWav(filePath, samples, sampleRate) {
  const dataSize = samples.length * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    wav.writeInt16LE(Math.round(value * 32767), 44 + index * 2);
  }
  fs.writeFileSync(filePath, wav);
}

let cases = 0;
for (const type of TYPES) {
  for (const call of CALLS) {
    const seed = `${type}:${call}:stable`;
    const samples = renderVoice(type, call, SAMPLE_RATE, seed);
    const repeated = renderVoice(type, call, SAMPLE_RATE, seed);
    const changed = renderVoice(type, call, SAMPLE_RATE, `${seed}:other`);

    assert.equal(samples.length, repeated.length, `${type}/${call}: stable length`);
    assert.deepEqual(samples, repeated, `${type}/${call}: deterministic seed`);
    assert.ok(samples.some((sample, index) => sample !== changed[index]), `${type}/${call}: seed changes audio`);
    assert.ok(samples.length > 0, `${type}/${call}: audio is non-empty`);

    let peak = 0;
    let sum = 0;
    for (const sample of samples) {
      assert.ok(Number.isFinite(sample), `${type}/${call}: sample must be finite`);
      peak = Math.max(peak, Math.abs(sample));
      sum += sample;
    }
    const duration = samples.length / SAMPLE_RATE;
    const [minDuration, maxDuration] = expectedDurationRange(type, call);
    assert.ok(peak >= 0.75 && peak <= 0.92, `${type}/${call}: peak ${peak}`);
    assert.ok(Math.abs(samples[0]) < 1e-6, `${type}/${call}: first sample fades from zero`);
    assert.ok(Math.abs(samples.at(-1)) < 1e-6, `${type}/${call}: last sample fades to zero`);
    assert.ok(duration >= minDuration && duration <= maxDuration, `${type}/${call}: duration ${duration}`);
    assert.ok(Math.abs(sum / samples.length) < 0.002, `${type}/${call}: DC offset ${sum / samples.length}`);

    if (OUTPUT_DIR) {
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
      writeWav(path.join(OUTPUT_DIR, `${type}-${call}.wav`), samples, SAMPLE_RATE);
    }
    cases += 1;
  }
}

const brute = renderVoice('brute', 'idle', SAMPLE_RATE, 'centroid-check');
const screamer = renderVoice('screamer', 'idle', SAMPLE_RATE, 'centroid-check');
const bruteCentroid = spectralCentroid(brute, SAMPLE_RATE);
const screamerCentroid = spectralCentroid(screamer, SAMPLE_RATE);
assert.ok(bruteCentroid < screamerCentroid,
  `brute centroid ${bruteCentroid.toFixed(1)} Hz must be below screamer ${screamerCentroid.toFixed(1)} Hz`);

renderVoice('brute', 'idle', SAMPLE_RATE, 'speed-warmup');
const speedStart = performance.now();
renderVoice('brute', 'idle', SAMPLE_RATE, 'speed-check');
const renderTime = performance.now() - speedStart;
assert.ok(renderTime < 40, `2 second render took ${renderTime.toFixed(2)} ms`);

console.log(`Passed ${cases} voice/call cases; brute centroid ${bruteCentroid.toFixed(1)} Hz, screamer ${screamerCentroid.toFixed(1)} Hz; 2 s render ${renderTime.toFixed(2)} ms.`);
if (OUTPUT_DIR) console.log(`Wrote WAV files to ${OUTPUT_DIR}`);
