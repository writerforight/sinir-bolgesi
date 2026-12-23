// Plays the engine model (enginedsp.js) in an AudioWorklet and the small truck sounds around it:
// key, starter relay, gear lever, horn, wipers, rattles. Inside the cab the exhaust is muffled and the
// engine bay comes through the firewall; outside it is open and fades with distance.
import * as THREE from 'three';

let A = null, last = '';
const _p = new THREE.Vector3();

export function init(game) {
  game.engineSound = { ready: false };
  game.events.on('start', () => { build(game).catch(e => console.warn('engine sound unavailable, using the simple one:', e.message)); });
  game.events.on('engine', e => {
    if (!A) return;
    const s = e.state;
    if (s === 'key' || s === 'switch') click(2600, 0.12, 0.018);
    if (s === 'off') { click(1900, 0.13, 0.025); }
    if (s === 'crank') { click(700, 0.3, 0.05); thud(95, 0.22, 0.09); }          // relay and pinion
    if (s === 'release' || s === 'short') click(900, 0.12, 0.04);
    if (s === 'shift') { click(1100, 0.1, 0.03); setTimeout(() => { if (A) { click(800, 0.13, 0.04); thud(80, 0.12, 0.08); } }, 190); }
    if (s === 'stall') thud(48, 0.4, 0.3);
  });
  game.events.on('wiper', e => { if (A && game.player?.cockpit) noise(e.up ? 1500 : 1150, 0.035, 0.34, 0.5); });
  game.events.on('rattle', e => { if (A) { click(1700 + Math.random() * 900, 0.09 * e.k, 0.03); thud(70 + Math.random() * 30, 0.22 * e.k, 0.1); } });
}

async function build(game) {
  const { ctx, master } = game.audioCtl || {};
  if (!ctx?.audioWorklet) throw new Error('no AudioWorklet');
  await ctx.audioWorklet.addModule('./src/engineworklet.js');
  const node = new AudioWorkletNode(ctx, 'engine', { numberOfInputs: 0, outputChannelCount: [2] });
  const split = ctx.createChannelSplitter(2), out = ctx.createGain(), fx = ctx.createGain();
  const filt = (type, f, q = 0.7, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
  const ex = ctx.createGain(), exLp = filt('lowpass', 9000), boom = filt('peaking', 105, 0.9, 0);
  const me = ctx.createGain(), meLp = filt('lowpass', 6000);
  out.gain.value = 0; out.connect(master); fx.connect(master);
  node.connect(split);
  split.connect(ex, 0); ex.connect(exLp); exLp.connect(boom); boom.connect(out);
  split.connect(me, 1); me.connect(meLp); meLp.connect(out);
  // horn: two detuned reeds
  const horn = ctx.createGain(), hf = filt('bandpass', 900, 0.5); horn.gain.value = 0;
  for (const f of [392, 494]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(hf); o.start(); }
  hf.connect(horn); horn.connect(master);
  const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  A = { ctx, node, out, ex, exLp, boom, me, meLp, horn, fx, nb };
  Object.assign(game.engineSound, { ready: true, node, out });
}

function noise(freq, level, dur, q = 1.2) {
  const t = A.ctx.currentTime, n = A.ctx.createBufferSource(), f = A.ctx.createBiquadFilter(), g = A.ctx.createGain();
  n.buffer = A.nb; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + Math.min(0.08, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f); f.connect(g); g.connect(A.fx); n.start(t, Math.random() * 0.5, dur + 0.02);
}
function click(freq, level, dur) { noise(freq, level * 2, dur, 1.6); }
function thud(freq, level, dur) {
  const t = A.ctx.currentTime, o = A.ctx.createOscillator(), g = A.ctx.createGain();
  o.frequency.setValueAtTime(freq * 1.6, t); o.frequency.exponentialRampToValueAtTime(freq * 0.7, t + dur);
  g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(A.fx); o.start(t); o.stop(t + dur + 0.02);
}

const to = (param, v, t = 0.06) => param.setTargetAtTime(v, A.ctx.currentTime, t);

export function update(game) {
  if (!A) return;
  const v = game.vehicle, e = v.engine, p = game.player;
  A.node.port.postMessage({ rpm: e.rpm, load: e.load, fire: e.on ? 1 : 0, starter: e.cranking ? 1 : 0, rough: e.rough, temp: e.temp, profile: v.spec?.profile });
  const inside = !p?.onFoot && p?.cockpit;
  const dist = p?.onFoot ? _p.copy(p.position).distanceTo(v.body.position) : 0;
  const quiet = game.paused || document.hidden ? 0 : 1, vol = game.settings?.volume?.engine ?? 1;
  const far = 1 / (1 + Math.max(0, dist - 2) * 0.13);
  to(A.out.gain, quiet * vol * 0.62 * far);
  to(A.fx.gain, quiet * vol * far);
  to(A.horn.gain, quiet * vol * (v.horn ? 0.16 : 0), 0.012);
  const mode = (inside ? 'in' : 'out') + Math.round(dist);
  if (mode === last) return;
  last = mode;
  to(A.ex.gain, inside ? 0.72 : 1); to(A.exLp.frequency, inside ? 620 : Math.max(700, 9000 / (1 + dist * 0.12))); to(A.boom.gain, inside ? 5 : 0);
  to(A.me.gain, inside ? 0.75 : 0.5); to(A.meLp.frequency, inside ? 1700 : Math.max(500, 6000 / (1 + dist * 0.2)));
}
