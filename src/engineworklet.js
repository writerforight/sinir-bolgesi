import { EngineDSP } from './enginedsp.js';
const NAMES = ['rpm', 'load', 'fire', 'starter', 'rough', 'temp'];
registerProcessor('engine', class extends AudioWorkletProcessor {
  constructor() { super(); this.dsp = new EngineDSP(sampleRate); this.t = { rpm: 0, load: 0, fire: 0, starter: 0, rough: 0, temp: 0 }; this.port.onmessage = e => { if (e.data.profile) this.t.profile = e.data.profile; for (const n of NAMES) if (Number.isFinite(e.data[n])) this.t[n] = e.data[n]; }; }
  process(_, [out]) { this.dsp.render(out[0], out[1], this.t); return true; }
});
