const PI2 = Math.PI * 2;
const BLOCK = 128;

export const VOICES = {
  walker: { baseFrequency: 82, formantScale: 0.91, growl: 0.42, breath: 0.2, duration: 1.0 },
  runner: { baseFrequency: 132, formantScale: 1.08, growl: 0.24, breath: 0.3, duration: 0.92 },
  brute: { baseFrequency: 52, formantScale: 0.73, growl: 0.78, breath: 0.16, duration: 1.04 },
  screamer: { baseFrequency: 310, formantScale: 1.2, growl: 0.3, breath: 0.48, duration: 0.96 },
  frozen: { baseFrequency: 76, formantScale: 0.84, growl: 0.5, breath: 0.38, duration: 1.02 },
  crawler: { baseFrequency: 68, formantScale: 0.8, growl: 0.66, breath: 0.34, duration: 1.06 },
};

export const CALLS = ['idle', 'alert', 'attack', 'hurt', 'die', 'scream'];

const CALL_DURATION = {
  idle: 2.2,
  alert: 1.1,
  attack: 0.66,
  hurt: 0.42,
  die: 1.85,
  scream: 1.95,
};

const VOWELS = [
  [290, 2050, 2850, 3750, 4650],
  [390, 1450, 2550, 3500, 4400],
  [760, 1250, 2650, 3650, 4750],
  [450, 900, 2450, 3300, 4300],
  [330, 760, 2250, 3150, 4050],
];

function makeRandom(seed) {
  let state;
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    state = seed >>> 0;
  } else {
    const text = String(seed ?? 'zombie');
    state = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      state = Math.imul(state ^ text.charCodeAt(i), 16777619) >>> 0;
    }
  }

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

function pitchShape(call, progress, chaos) {
  if (call === 'idle') {
    return 0.98 - 0.26 * Math.sin(progress * Math.PI * 0.72) + 0.12 * progress;
  }
  if (call === 'alert') return 0.66 + 0.92 * smoothstep(progress);
  if (call === 'attack') return 1.34 - 0.63 * smoothstep(progress);
  if (call === 'hurt') return 1.28 - 0.72 * smoothstep(progress);
  if (call === 'die') return 1.12 - 0.7 * smoothstep(progress);
  if (chaos) return 1.18 + 1.0 * smoothstep(progress);
  return 1.3 - 0.68 * smoothstep(progress);
}

function setBiquad(state, frequency, q, sampleRate) {
  const hz = Math.max(40, Math.min(sampleRate * 0.44, frequency));
  const omega = PI2 * hz / sampleRate;
  const alpha = Math.sin(omega) / (2 * q);
  const norm = 1 / (1 + alpha);
  state.b0 = alpha * norm;
  state.b1 = 0;
  state.b2 = -alpha * norm;
  state.a1 = -2 * Math.cos(omega) * norm;
  state.a2 = (1 - alpha) * norm;
}

function filterSample(filter, input) {
  const output = filter.b0 * input + filter.b1 * filter.x1 + filter.b2 * filter.x2
    - filter.a1 * filter.y1 - filter.a2 * filter.y2;
  filter.x2 = filter.x1;
  filter.x1 = input;
  filter.y2 = filter.y1;
  filter.y1 = output;
  return output;
}

function glottalFlow(phase, open, close) {
  if (phase < open) return 0.5 - 0.5 * Math.cos(Math.PI * phase / open);
  if (phase < open + close) {
    const x = (phase - open) / close;
    return 0.5 + 0.5 * Math.cos(Math.PI * x);
  }
  return 0;
}

export function renderVoice(type, call, sampleRate, seed) {
  const voice = VOICES[type];
  if (!voice) throw new RangeError(`Unknown voice type: ${type}`);
  if (!Object.hasOwn(CALL_DURATION, call)) throw new RangeError(`Unknown call: ${call}`);
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) {
    throw new RangeError('sampleRate must be at least 8000 Hz');
  }

  const random = makeRandom(seed);
  const isScream = call === 'scream';
  const durationBase = isScream && type !== 'screamer' ? 1.35 : CALL_DURATION[call];
  const durationJitter = 0.97 + random() * 0.06;
  const duration = durationBase * voice.duration * durationJitter;
  const length = Math.max(1, Math.round(duration * sampleRate));
  const output = new Float32Array(length);
  const formants = Array.from({ length: 5 }, () => ({
    b0: 0, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0,
  }));
  const chest = { b0: 0, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 };
  const nose = { b0: 0, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 };
  const qValues = [5.1, 6.2, 7.0, 7.7, 8.5];
  const weights = [0.8, -2.6, 1.9, -0.8, 0.3];   // alternating signs: parallel formants otherwise cancel between their peaks
  const open = 0.62;
  const close = 0.2;
  let phase = 0;
  let ventPhase = 0;
  let cycleJitter = 1;
  let cycleLevel = 1;
  let pulseAlive = true;
  let previousFlow = 0;
  let previousExcitation = 0;
  let ventPreviousFlow = 0;
  let crackleTail = 0;
  const screamerChaos = isScream && type === 'screamer';
  const notchHz = 920;
  const notchOmega = PI2 * notchHz / sampleRate;
  const notchRadius = 0.985;
  nose.b0 = 1;
  nose.b1 = -2 * Math.cos(notchOmega);
  nose.b2 = 1;
  nose.a1 = -2 * notchRadius * Math.cos(notchOmega);
  nose.a2 = notchRadius * notchRadius;
  setBiquad(chest, Math.max(82, voice.baseFrequency * 1.55), 1.8, sampleRate);

  for (let blockStart = 0; blockStart < length; blockStart += BLOCK) {
    const progress = (blockStart + BLOCK * 0.5) / length;
    const vowelPosition = progress * (VOWELS.length - 1);
    const vowelIndex = Math.min(VOWELS.length - 2, Math.floor(vowelPosition));
    const vowelMix = vowelPosition - vowelIndex;
    for (let formantIndex = 0; formantIndex < formants.length; formantIndex += 1) {
      const startHz = VOWELS[vowelIndex][formantIndex];
      const endHz = VOWELS[vowelIndex + 1][formantIndex];
      const hz = (startHz + (endHz - startHz) * vowelMix) * voice.formantScale;
      setBiquad(formants[formantIndex], hz, qValues[formantIndex], sampleRate);
    }

    const blockEnd = Math.min(length, blockStart + BLOCK);
    for (let index = blockStart; index < blockEnd; index += 1) {
      const t = index / length;
      const progressNow = index / Math.max(1, length - 1);
      const shape = pitchShape(call, progressNow, screamerChaos);
      const tremolo = screamerChaos
        ? 1 + 0.12 * Math.sin(PI2 * (7.2 * t + 0.17 * Math.sin(PI2 * 1.7 * t)))
        : 1 + 0.025 * Math.sin(PI2 * (4.1 * t + 0.3));
      const pitch = voice.baseFrequency * shape * tremolo;

      phase += pitch * cycleJitter / sampleRate;
      if (phase >= 1) {
        phase -= 1;
        const jitterWidth = screamerChaos ? 0.085 : 0.025 + voice.growl * 0.022;
        cycleJitter = 1 + (random() * 2 - 1) * jitterWidth;
        cycleLevel = 0.88 + random() * 0.24;
        pulseAlive = random() > voice.growl * 0.18;
      }

      ventPhase += pitch * 0.5 / sampleRate;
      if (ventPhase >= 1) ventPhase -= 1;
      const flow = pulseAlive ? glottalFlow(phase, open, close) : 0;
      const ventFlow = glottalFlow(ventPhase, open, close);
      const glottalEdge = flow - previousFlow;
      const ventEdge = ventFlow - ventPreviousFlow;
      previousFlow = flow;
      ventPreviousFlow = ventFlow;
      const ventModulation = 1 + voice.growl * 0.2 * Math.sin(PI2 * ventPhase);
      let excitation = (glottalEdge * sampleRate / pitch * 0.2 + 0.1 * flow)
        * cycleLevel * ventModulation;
      excitation += voice.growl * 0.07 * ventEdge * sampleRate / (pitch * 0.5);
      const breathGate = 0.12 + 0.88 * Math.max(flow, ventFlow * voice.growl);
      excitation += (random() * 2 - 1) * voice.breath * breathGate * 0.34;

      if (type === 'frozen') {
        if (random() < 0.00024) {
          crackleTail = (0.55 + random() * 0.5) * (random() < 0.5 ? -1 : 1);
        }
        excitation += crackleTail;
        crackleTail *= 0.986;
      } else if (type === 'crawler') {
        excitation += (random() * 2 - 1) * 0.075 * (0.4 + 0.6 * Math.sin(PI2 * 8.5 * t) ** 2);
      }

      // pre-emphasis: without it nearly everything sits below 400 Hz, where small speakers are silent
      const bright = (excitation - 0.86 * previousExcitation) * 2.2 + excitation * 0.1;
      previousExcitation = excitation;
      const clipped = Math.tanh(bright * 1.7) / 1.7;
      let filtered = 0;
      for (let formantIndex = 0; formantIndex < formants.length; formantIndex += 1) {
        filtered += filterSample(formants[formantIndex], clipped) * weights[formantIndex];
      }
      filtered += filterSample(chest, clipped) * 0.22;
      filtered = filterSample(nose, filtered);

      const attackSeconds = call === 'idle' || call === 'die' ? 0.055 : 0.018;
      const releaseSeconds = call === 'idle' || call === 'die' ? 0.12 : 0.045;
      const attack = Math.min(1, (index / sampleRate) / attackSeconds);
      const release = Math.min(1, ((length - 1 - index) / sampleRate) / releaseSeconds);
      const envelope = Math.sin(Math.min(1, attack, release) * Math.PI * 0.5) ** 2;
      const transient = call === 'attack' ? 1 + 0.28 * Math.exp(-t * 15) : 1;
      const outputSample = Math.tanh(filtered * 0.7) * envelope * transient;
      output[index] = Number.isFinite(outputSample) ? outputSample : 0;
    }
  }

  let weightedSum = 0;
  let envelopeSum = 0;
  let peak = 0;
  for (let index = 0; index < length; index += 1) {
    const t = index / length;
    const attackSeconds = call === 'idle' || call === 'die' ? 0.055 : 0.018;
    const releaseSeconds = call === 'idle' || call === 'die' ? 0.12 : 0.045;
    const attack = Math.min(1, (index / sampleRate) / attackSeconds);
    const release = Math.min(1, ((length - 1 - index) / sampleRate) / releaseSeconds);
    const envelope = Math.sin(Math.min(1, attack, release) * Math.PI * 0.5) ** 2;
    const transient = call === 'attack' ? 1 + 0.28 * Math.exp(-t * 15) : 1;
    weightedSum += output[index];
    envelopeSum += envelope * transient;
  }
  const dcCorrection = envelopeSum > 0 ? weightedSum / envelopeSum : 0;

  for (let index = 0; index < length; index += 1) {
    const t = index / length;
    const attackSeconds = call === 'idle' || call === 'die' ? 0.055 : 0.018;
    const releaseSeconds = call === 'idle' || call === 'die' ? 0.12 : 0.045;
    const attack = Math.min(1, (index / sampleRate) / attackSeconds);
    const release = Math.min(1, ((length - 1 - index) / sampleRate) / releaseSeconds);
    const envelope = Math.sin(Math.min(1, attack, release) * Math.PI * 0.5) ** 2;
    const transient = call === 'attack' ? 1 + 0.28 * Math.exp(-t * 15) : 1;
    const corrected = output[index] - dcCorrection * envelope * transient;
    output[index] = corrected;
    peak = Math.max(peak, Math.abs(corrected));
  }

  const targetPeak = 0.81 + random() * 0.08;
  const gain = peak > 1e-12 ? targetPeak / peak : 1;
  for (let index = 0; index < length; index += 1) output[index] *= gain;
  output[0] = 0;
  output[length - 1] = 0;
  return output;
}
