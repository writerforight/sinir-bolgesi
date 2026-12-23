// Engine sound as a small physical sketch: a V8 fires eight times per two crank turns, the pulses run
// through two exhaust pipes of different length and a muffler. Nothing here touches the browser, so
// tools/arac-ses.mjs can render the same code to a WAV file.
// Outputs: exhaust (heard outside) and mechanical (valves, intake, starter; heard in the engine bay).
const TAU = Math.PI * 2;
const BANK = [0, 1, 1, 0, 1, 0, 0, 1];          // cross-plane firing order: uneven per bank, hence the burble

class Pipe {                                    // delay line with a damped reflection from the open end
  constructor(sr, seconds, refl, damp) { this.b = new Float32Array(Math.max(2, Math.round(sr * seconds))); this.i = 0; this.r = refl; this.d = damp; this.lp = 0; }
  run(x) { const o = this.b[this.i]; this.lp += (o - this.lp) * this.d; const y = x + this.lp * this.r; this.b[this.i] = y; if (++this.i >= this.b.length) this.i = 0; return y; }
}
class Band {                                    // band-pass biquad
  constructor(sr, f, q) { this.sr = sr; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(f, q); }
  set(f, q) { const w = TAU * f / this.sr, a = Math.sin(w) / (2 * q), n = 1 + a; this.b0 = a / n; this.a1 = -2 * Math.cos(w) / n; this.a2 = (1 - a) / n; }
  run(x) { const y = this.b0 * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}

export class EngineDSP {
  constructor(sr) {
    this.sr = sr; this.cyc = 0; this.slot = -1; this.seed = 1234567;
    this.env = [0, 0]; this.s1 = [0, 0]; this.s2 = [0, 0]; this.pop = 0;
    this.pipes = [new Pipe(sr, 0.0107, -0.52, 0.42), new Pipe(sr, 0.0124, -0.52, 0.38)];
    this.heads = [new Pipe(sr, 0.0021, 0.35, 0.6), new Pipe(sr, 0.0025, 0.35, 0.6)];
    this.m1 = this.m2 = 0; this.dc = 0; this.dcx = 0; this.nz = 0;
    this.f1 = new Band(sr, 74, 1.1); this.f2 = new Band(sr, 152, 1.4); this.f3 = new Band(sr, 310, 1.6);
    this.rasp = new Band(sr, 520, 0.55); this.rasp2 = new Band(sr, 1050, 0.7); this.intake = new Band(sr, 430, 1.3); this.hiss = new Band(sr, 1500, 0.7);
    this.valve = new Band(sr, 2900, 1.1); this.block = new Band(sr, 620, 1.2);
    this.st = new Band(sr, 900, 0.6);
    this.tick = 0; this.half = -1; this.inEnv = 0; this.stPh = 0; this.stEnv = 0; this.fan = 0; this.lope = 0;
    this.cyl = Array.from({ length: 8 }, () => 0.88 + this.rnd() * 0.24);      // no two cylinders are alike
    this.p = { rpm: 0, load: 0, fire: 0, starter: 0, rough: 0, temp: 0 };
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  // t: target values { rpm, load, fire, starter, rough, temp }; smoothed here to avoid zipper noise
  render(ex, mech, t) {
    const n = ex.length, sr = this.sr, p = this.p;
    const k = 1 - Math.exp(-1 / (sr * 0.012));
    for (let i = 0; i < n; i++) {
      p.rpm += (t.rpm - p.rpm) * k; p.load += (t.load - p.load) * k; p.fire += (t.fire - p.fire) * k; p.starter += (t.starter - p.starter) * k;
      const rough = t.rough, load = p.load, w = this.rnd() * 2 - 1;

      // crank rotation; while cranking, every compression stroke slows it down (rr-rr-rr)
      const comp = Math.sin(TAU * (this.cyc * 8 % 1));
      this.lope += (w * 0.9 - this.lope) * 0.0006;
      const rpm = Math.max(0, p.rpm * (1 + p.starter * 0.28 * comp + this.lope * (1 - load) * (1 + rough * 2)));
      this.cyc += rpm / 120 / sr; if (this.cyc >= 1) this.cyc -= 1;

      // a cylinder opens its exhaust valve
      const slot = this.cyc * 8 | 0;
      if (slot !== this.slot && rpm > 5) {
        this.slot = slot;
        const idleAmp = 0.42 + 0.58 * load;
        let a = (0.13 + p.fire * (idleAmp - 0.13)) * this.cyl[slot] * (1 + (this.rnd() - 0.5) * (0.16 + 0.22 * (1 - load)));
        if (p.fire > 0.5 && this.rnd() < rough * 0.35) a *= 0.12;               // misfire
        this.env[BANK[slot]] += a;
        if (p.fire > 0.5 && load < 0.06 && p.rpm > 2300 && this.rnd() < 0.09) this.pop = 0.5 + this.rnd() * 0.6;   // overrun crackle
        this.inEnv += 0.25 + load;
      }
      const period = 15 / Math.max(rpm, 60);                                   // seconds between firings
      const dec = Math.exp(-1 / (sr * Math.min(0.011, Math.max(0.0016, period * 0.38))));
      const att = 1 - Math.exp(-1 / (sr * (0.0011 - 0.0006 * load)));
      let s = 0, edge = 0;
      for (let b = 0; b < 2; b++) {
        this.env[b] *= dec;
        this.s1[b] += (this.env[b] - this.s1[b]) * att; this.s2[b] += (this.s1[b] - this.s2[b]) * att;
        const q = this.s2[b] * (1 + w * (0.16 + 0.3 * load)) + (b ? 0 : this.pop * w * 0.8);
        s += this.pipes[b].run(this.heads[b].run(q)); edge += this.s1[b] - this.s2[b] + (q - this.s2[b]) * 0.35;
      }
      this.pop *= 1 - 1 / (sr * 0.006);

      // muffler: opens with load and speed
      const fc = 240 + 850 * load + p.rpm * 0.1, g = 1 - Math.exp(-TAU * fc / sr);
      this.m1 += (s - this.m1) * g; this.m2 += (this.m1 - this.m2) * g;
      let y = this.m2 * 0.75 + this.m1 * 0.12 + this.f1.run(s) * 0.55 + this.f2.run(s) * 0.5 + this.f3.run(s) * (0.18 + 0.3 * load);
      const hp = y - this.dcx + 0.9965 * this.dc; this.dcx = y; this.dc = hp;  // remove the steady flow
      // pulse edges carry the bark in the range small speakers can actually play
      const r = p.rpm / 5200, bark = (this.rasp.run(edge + hp * hp * 0.25) * (4.8 - 0.8 * load) + this.rasp2.run(edge) * (1.5 + 0.7 * load)) * (0.35 + 0.65 * p.fire);
      ex[i] = Math.tanh((hp * 0.75 + bark) * (0.7 + 0.4 * load) * (0.8 + 1.1 * r)) * 0.8;

      // engine bay
      const half = this.cyc * 16 | 0;
      if (half !== this.half) { this.half = half; if (rpm > 40) this.tick = (0.35 + this.rnd() * 0.65) * (1 + (1 - t.temp) * 0.7); }
      this.tick *= 1 - 1 / (sr * 0.0013);
      this.inEnv *= 1 - 1 / (sr * Math.max(0.002, period * 0.6));
      this.nz += (w - this.nz) * 0.12;
      let m = this.valve.run(this.tick * w) * (0.16 + 0.3 * r) + this.block.run(this.tick * w + s * 0.15) * 0.3;
      m += this.intake.run(this.inEnv * (0.5 + w * 0.7)) * (0.05 + 0.5 * load) * 0.55 + this.hiss.run(w) * load * r * 0.16;
      m += this.nz * r * r * 0.1;                                                // cooling fan
      // starter motor: pinion on the ring gear
      const on = p.starter;
      if (on > 0.002) {
        this.stPh += rpm / 60 * 152 / sr; if (this.stPh >= 1) this.stPh -= 1;
        const saw = this.stPh * 2 - 1, body = Math.tanh(saw * 1.6) * 0.5 + Math.sin(TAU * this.stPh * 2) * 0.35 + Math.sin(TAU * this.stPh * 0.5) * 0.3 + w * 0.3;
        m += this.st.run(body) * on * (0.55 - 0.3 * comp) * 1.1;
      }
      mech[i] = Math.tanh(m);
    }
  }
}
