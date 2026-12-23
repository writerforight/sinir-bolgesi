const TAU = Math.PI * 2;
const PROFILE_NAMES = ['i4', 'i6', 'v8', 'diesel'];

export const PROFILES = {
  i4: {
    cylinders: 4, firingOrder: [1, 3, 4, 2], banks: [0, 1, 1, 0],
    pipeLengths: [0.0084, 0.0097], muffler: { cutoff: 360, load: 590, rpm: 0.065, reflection: -0.44 },
    body: [[68, 1.15, 0.36], [126, 1.3, 0.3], [218, 1.5, 0.17]],
    tick: { frequency: 2050, level: 0.19 }, turbo: false, gain: 0.78, rasp: 0.72,
  },
  i6: {
    cylinders: 6, firingOrder: [1, 5, 3, 6, 2, 4], banks: [0, 1, 0, 1, 0, 1],
    pipeLengths: [0.0105, 0.0128], muffler: { cutoff: 330, load: 650, rpm: 0.07, reflection: -0.48 },
    body: [[62, 1.05, 0.42], [116, 1.25, 0.32], [204, 1.45, 0.18]],
    tick: { frequency: 2250, level: 0.2 }, turbo: false, gain: 0.84, rasp: 0.78,
  },
  v8: {
    cylinders: 8, firingOrder: [1, 5, 4, 2, 6, 3, 7, 8], banks: [0, 1, 1, 0, 1, 0, 0, 1],
    pipeLengths: [0.0107, 0.0124], muffler: { cutoff: 285, load: 760, rpm: 0.075, reflection: -0.52 },
    body: [[64, 1.05, 0.58], [112, 1.25, 0.42], [188, 1.5, 0.24]],
    tick: { frequency: 1850, level: 0.15 }, turbo: false, gain: 1.0, rasp: 0.69,
  },
  diesel: {
    cylinders: 6, firingOrder: [1, 5, 3, 6, 2, 4], banks: [0, 1, 0, 1, 0, 1],
    pipeLengths: [0.0142, 0.0171], muffler: { cutoff: 250, load: 860, rpm: 0.055, reflection: -0.58 },
    body: [[56, 1.0, 0.55], [104, 1.2, 0.43], [172, 1.45, 0.29]],
    tick: { frequency: 2850, level: 0.34 }, turbo: true, gain: 0.86, rasp: 0.55,
  },
};

class Pipe {
  constructor(sr, seconds, reflection, damp) {
    this.b = new Float32Array(Math.max(2, Math.round(sr * seconds)));
    this.i = 0; this.r = reflection; this.d = damp; this.lp = 0;
  }
  run(x) {
    const o = this.b[this.i];
    this.lp += (o - this.lp) * this.d;
    this.b[this.i] = x;
    if (++this.i >= this.b.length) this.i = 0;
    return x + this.lp * this.r;
  }
  clear() { this.b.fill(0); this.i = 0; this.lp = 0; }
}

class EarlyReflections {
  constructor(sr) {
    this.b = new Float32Array(Math.ceil(sr * 0.011)); this.i = 0;
    this.taps = [
      [Math.max(1, Math.round(sr * 0.0027)), 0.16],
      [Math.max(1, Math.round(sr * 0.0044)), -0.105],
      [Math.max(1, Math.round(sr * 0.0065)), 0.075],
      [Math.max(1, Math.round(sr * 0.0087)), -0.045],
    ];
  }
  run(x) {
    this.b[this.i] = x;
    let y = x;
    for (let j = 0; j < this.taps.length; j++) {
      const index = (this.i - this.taps[j][0] + this.b.length) % this.b.length;
      y += this.b[index] * this.taps[j][1];
    }
    if (++this.i >= this.b.length) this.i = 0;
    return y;
  }
  clear() { this.b.fill(0); this.i = 0; }
}

class Band {
  constructor(sr, f, q) {
    this.sr = sr; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(f, q);
  }
  set(f, q) {
    const w = TAU * f / this.sr, a = Math.sin(w) / (2 * q), n = 1 + a;
    this.b0 = a / n; this.a1 = -2 * Math.cos(w) / n; this.a2 = (1 - a) / n;
  }
  run(x) {
    const y = this.b0 * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
  clear() { this.x1 = this.x2 = this.y1 = this.y2 = 0; }
}

class Voice {
  constructor(sr, profile, random) {
    this.sr = sr; this.profile = profile; this.random = random;
    this.pipes = [
      new Pipe(sr, profile.pipeLengths[0], profile.muffler.reflection, 0.42),
      new Pipe(sr, profile.pipeLengths[1], profile.muffler.reflection, 0.38),
    ];
    this.heads = [new Pipe(sr, 0.0021, 0.31, 0.6), new Pipe(sr, 0.0025, 0.31, 0.6)];
    this.early = new EarlyReflections(sr);
    this.body = profile.body.map(([f, q]) => new Band(sr, f, q));
    this.rasp = new Band(sr, 530, 0.62); this.rasp2 = new Band(sr, 920, 0.76);
    this.intake = new Band(sr, 155, 1.0); this.valve = new Band(sr, profile.tick.frequency, 1.15);
    this.block = new Band(sr, 520, 1.15); this.hiss = new Band(sr, 1550, 0.8);
    this.turbo = new Band(sr, 3350, 0.82); this.turbo2 = new Band(sr, 5100, 0.9);
    this.starterBand = new Band(sr, 900, 0.65);
    this.cyl = Array.from({ length: profile.cylinders }, () => 0.9 + random() * 0.2);
    this.offsets = Array.from({ length: profile.cylinders }, () => (random() - 0.5) * 0.0014);
    this.clear(0);
  }
  clear(phase) {
    this.env0 = this.env1 = this.s10 = this.s11 = this.s20 = this.s21 = 0;
    this.pop = this.inEnv = this.tick = this.tickEnv = this.m1 = this.m2 = 0;
    this.dc = this.dcx = this.stPh = 0;
    this.slot = Math.floor(phase * this.profile.cylinders);
    for (const p of this.pipes) p.clear();
    for (const p of this.heads) p.clear();
    this.early.clear();
    for (const b of this.body) b.clear();
    this.rasp.clear(); this.rasp2.clear(); this.intake.clear(); this.valve.clear();
    this.block.clear(); this.hiss.clear(); this.turbo.clear(); this.turbo2.clear(); this.starterBand.clear();
  }
  run(phase, rpm, load, fire, starter, rough, temp, noise, comp, lift) {
    const prof = this.profile, sr = this.sr;
    const position = phase * prof.cylinders, next = this.slot + 1;
    if (position >= next + this.offsets[next % prof.cylinders] && rpm > 5) {
      this.slot = next;
      const at = next % prof.cylinders;
      const cylinder = prof.firingOrder[at] - 1;
      const bank = prof.banks[at];
      const idleAmp = 0.31 + 0.69 * load;
      let a = fire * (0.105 + idleAmp * 0.38) * this.cyl[cylinder] * (1 + (noise * 0.5) * (0.1 + 0.2 * (1 - load)));
      if (fire > 0.5 && this.random() < rough * 0.22) a *= 0.18;
      if (bank === 0) this.env0 += a; else this.env1 += a;
      this.inEnv += 0.25 + load * 0.85;
      this.tickEnv += prof.tick.level * (0.7 + load * 0.5) * (1 + (1 - temp) * 0.5) * (0.86 + this.random() * 0.28);
      if (fire > 0.5 && lift > 0.2 && load < 0.12 && rpm > 1700 && this.random() < 0.42) this.pop = 0.35 + this.random() * 0.25;
      else if (fire > 0.5 && load < 0.05 && rpm > 2500 && this.random() < 0.0018) this.pop = 0.3 + this.random() * 0.28;
    }

    const period = 120 / (Math.max(rpm, 60) * prof.cylinders);
    const dec = Math.exp(-1 / (sr * Math.min(0.012, Math.max(0.0017, period * 0.42))));
    const att = 1 - Math.exp(-1 / (sr * (0.00125 - 0.00055 * load)));
    this.env0 *= dec; this.env1 *= dec;
    this.s10 += (this.env0 - this.s10) * att; this.s20 += (this.s10 - this.s20) * att;
    this.s11 += (this.env1 - this.s11) * att; this.s21 += (this.s11 - this.s21) * att;
    const vibrato = 1 + noise * (0.11 + 0.16 * load);
    const q0 = this.s20 * vibrato + this.pop * noise * 0.55;
    const q1 = this.s21 * vibrato - this.pop * noise * 0.42;
    const a0 = this.pipes[0].run(this.heads[0].run(q0));
    const a1 = this.pipes[1].run(this.heads[1].run(q1));
    const s = this.early.run(a0 + a1);
    const edge = (this.s10 - this.s20) + (this.s11 - this.s21) + (q0 - this.s20 + q1 - this.s21) * 0.25;
    this.pop *= 1 - 1 / (sr * 0.007);

    const fc = Math.min(sr * 0.22, prof.muffler.cutoff + prof.muffler.load * load + prof.muffler.rpm * rpm);
    const g = 1 - Math.exp(-TAU * fc / sr);
    this.m1 += (s - this.m1) * g; this.m2 += (this.m1 - this.m2) * g;
    let body = 0;
    for (let j = 0; j < this.body.length; j++) body += this.body[j].run(s) * prof.body[j][2];
    const hp0 = this.m2 * 0.55 + this.m1 * 0.15 + body * 0.78;
    const hp = hp0 - this.dcx + 0.997 * this.dc; this.dcx = hp0; this.dc = hp;
    const bark = this.rasp.run(edge + hp * Math.abs(hp) * 0.12) * prof.rasp * (0.35 + 0.65 * fire)
      + this.rasp2.run(edge) * prof.rasp * (0.28 + 0.2 * load);
    const drive = 0.72 + 0.36 * load + 0.22 * Math.min(1.2, rpm / 4300);
    const asym = load * 0.045 * hp * Math.abs(hp);
    const level = 0.65 + 1.05 * load + 0.22 * Math.min(1.3, rpm / 3200);
    const exhaust = Math.tanh((hp * 0.88 + bark * 0.62 + asym) * drive) * prof.gain * 0.83 * level;

    this.tick *= Math.exp(-1 / (sr * 0.0013));
    this.tick += this.tickEnv;
    this.tickEnv *= Math.exp(-1 / (sr * 0.0022));
    this.inEnv *= Math.exp(-1 / (sr * Math.max(0.002, period * 0.72)));
    let mech = this.valve.run(this.tick * noise) * (0.1 + 0.2 * Math.min(1.3, rpm / 2800));
    mech += this.block.run(this.tick * noise + s * 0.13) * 0.24;
    mech += this.intake.run(this.inEnv * (0.36 + noise * 0.72)) * (0.06 + 0.52 * load);
    mech += this.hiss.run(noise) * load * Math.min(1, rpm / 4200) * 0.075;
    if (prof.turbo) {
      const spool = Math.min(1.2, rpm / 3200) * (0.12 + load * 0.88);
      mech += (this.turbo.run(noise) * 0.65 + this.turbo2.run(noise) * 0.38) * spool * 0.28;
    }
    const r = rpm / 5200;
    mech += noise * r * r * 0.045;
    if (starter > 0.002) {
      this.stPh += rpm / 60 * 152 / sr;
      if (this.stPh >= 1) this.stPh -= 1;
      const saw = this.stPh * 2 - 1;
      const starterSound = Math.tanh(saw * 1.6) * 0.5 + Math.sin(TAU * this.stPh * 2) * 0.35 + Math.sin(TAU * this.stPh * 0.5) * 0.3 + noise * 0.3;
      mech += this.starterBand.run(starterSound) * starter * (0.48 - 0.24 * comp);
    }
    this.outEx = exhaust;
    this.outMech = Math.tanh(mech * 0.85) * prof.gain * 0.72;
  }
}

export class EngineDSP {
  constructor(sr) {
    this.sr = sr; this.cyc = 0; this.seed = 1234567; this.weights = { i4: 0, i6: 0, v8: 1, diesel: 0 };
    this.targetProfile = 'v8'; this.profileK = 1 - Math.exp(-1 / (sr * 0.085));
    this.voices = Object.fromEntries(Object.entries(PROFILES).map(([name, profile]) => [name, new Voice(sr, profile, () => this.rnd())]));
    this.lope = 0; this.lastLoadTarget = 0; this.lift = 0;
    this.p = { rpm: 0, load: 0, fire: 0, starter: 0, rough: 0, temp: 0 };
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  render(ex, mech, t) {
    const n = ex.length, sr = this.sr, p = this.p;
    const k = 1 - Math.exp(-1 / (sr * 0.012));
    const requested = typeof t.profile === 'string' && Object.prototype.hasOwnProperty.call(PROFILES, t.profile) ? t.profile : 'v8';
    if (requested !== this.targetProfile) {
      this.targetProfile = requested;
      if (this.weights[requested] < 0.00001) this.voices[requested].clear(this.cyc);
    }
    const roughTarget = Number.isFinite(t.rough) ? t.rough : 0;
    const tempTarget = Number.isFinite(t.temp) ? t.temp : 0;
    const loadTarget = Number.isFinite(t.load) ? t.load : 0;
    const rpmTarget = Number.isFinite(t.rpm) ? t.rpm : 0;
    const fireTarget = Number.isFinite(t.fire) ? t.fire : 0;
    const starterTarget = Number.isFinite(t.starter) ? t.starter : 0;
    if (this.lastLoadTarget - loadTarget > 0.16) this.lift = 1;
    this.lastLoadTarget = loadTarget;
    for (let i = 0; i < n; i++) {
      p.rpm += (rpmTarget - p.rpm) * k; p.load += (loadTarget - p.load) * k;
      p.fire += (fireTarget - p.fire) * k; p.starter += (starterTarget - p.starter) * k;
      p.rough += (roughTarget - p.rough) * k; p.temp += (tempTarget - p.temp) * k;
      const load = Math.max(0, p.load), noise = this.rnd() * 2 - 1;
      const comp = Math.sin(TAU * (this.cyc * 8 % 1));
      this.lope += (noise * 0.9 - this.lope) * 0.0007;
      const rpm = Math.max(0, p.rpm * (1 + p.starter * 0.24 * comp + this.lope * (1 - load) * (1 + p.rough * 1.7)));
      this.cyc += rpm / 120 / sr;
      const rough = Math.max(0, Math.min(1, p.rough));
      this.lift *= Math.exp(-1 / (sr * 0.18));
      let exSample = 0, mechSample = 0, weightSum = 0;
      for (const name of PROFILE_NAMES) {
        const old = this.weights[name], target = name === this.targetProfile ? 1 : 0;
        let weight = old + (target - old) * this.profileK;
        if (weight < 1e-7) weight = 0;
        this.weights[name] = weight;
        if (weight === 0) continue;
        const voice = this.voices[name];
        voice.run(this.cyc, rpm, load, p.fire, p.starter, rough, p.temp, noise, comp, this.lift);
        exSample += voice.outEx * weight; mechSample += voice.outMech * weight; weightSum += weight;
      }
      if (weightSum > 0 && Math.abs(weightSum - 1) > 0.0001) { exSample /= weightSum; mechSample /= weightSum; }
      ex[i] = exSample;
      mech[i] = mechSample;
    }
  }
}
