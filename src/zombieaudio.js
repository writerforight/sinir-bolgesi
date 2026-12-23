import * as THREE from 'three';
import { VOICES, CALLS } from './zombievoice.js';

// Gives every zombie event a voice: the right creature, from the right side, duller and quieter with
// distance. A crowd is limited to MAX voices at once; a nearer or more urgent call pushes out a weaker one.
const VARIANTS = 3, MAX = 9;
const CALL = { groan: 'idle', alert: 'alert', attack: 'attack', hit: 'hurt', die: 'die', scream: 'scream' };
const LEVEL = { idle: 0.32, alert: 0.55, attack: 0.6, hurt: 0.42, die: 0.55, scream: 0.8 };
const _r = new THREE.Vector3(), _d = new THREE.Vector3();

export function init(game) {
  const Z = game.zombieAudio = { buffers: new Map(), live: [], played: 0 };
  let last = {};
  game.events.on('start', () => {
    const ctx = game.audioCtl?.ctx; if (!ctx || Z.worker) return;
    Z.worker = new Worker(new URL('./voiceworker.js', import.meta.url), { type: 'module' });
    Z.worker.onerror = e => console.warn('zombie voices unavailable:', e.message);
    Z.worker.onmessage = ({ data: { key, data } }) => { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data, 0); (Z.buffers.get(key) || Z.buffers.set(key, []).get(key)).push(b); };
    for (let v = 0; v < VARIANTS; v++) for (const type of Object.keys(VOICES)) for (const call of CALLS) Z.worker.postMessage({ key: type + call, type, call, rate: ctx.sampleRate, seed: v * 97 + 11 });
  });
  game.events.on('zombie', e => {
    const call = CALL[e?.state]; if (!call) return;
    const now = game.time, k = (e.type || 'walker') + call;
    if (now - (last[k] ?? -9) < (call === 'idle' ? 0.5 : 0.09)) return;     // a crowd does not shout in unison
    last[k] = now;
    speak(game, e.type || 'walker', call, e.pos, 1);
  });
  // a horde far away: several throats, only the low part carries
  game.events.on('distantHorde', e => {
    const n = Math.min(4, 2 + Math.floor((e.size || 8) / 6));
    for (let i = 0; i < n; i++) speak(game, i % 3 === 2 ? 'brute' : 'walker', i ? 'idle' : 'alert', e.pos, 1.5, i * 0.45 + Math.random() * 0.5);
  });
}

export function place(dist) { return { gain: 1 / (1 + (dist / 9) ** 1.35), cut: 350 + 13000 * Math.exp(-dist / 38) }; }

function speak(game, type, call, pos, boost, delay = 0) {
  const Z = game.zombieAudio, { ctx, master } = game.audioCtl || {}, list = Z.buffers.get(type + call);
  if (!list?.length || game.paused) return;
  _d.subVectors(pos, game.camera.position); const dist = _d.length(), { gain, cut } = place(dist), level = gain * LEVEL[call] * boost;
  if (level < 0.004) return;
  if (Z.live.length >= MAX) { const w = Z.live.reduce((a, b) => (b.level < a.level ? b : a)); if (w.level >= level) return; w.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); w.src.stop(ctx.currentTime + 0.15); Z.live.splice(Z.live.indexOf(w), 1); }
  const t = ctx.currentTime + delay, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
  src.buffer = list[Math.floor(Math.random() * list.length)]; src.playbackRate.value = 0.9 + Math.random() * 0.2;
  f.type = 'lowpass'; f.frequency.value = cut * (game.player?.cockpit && !game.player.onFoot ? 0.35 : 1); f.Q.value = 0.5;
  _r.setFromMatrixColumn(game.camera.matrixWorld, 0); p.pan.value = dist > 0.1 ? 0.85 * _d.dot(_r) / dist : 0;
  g.gain.value = level; src.connect(f); f.connect(g); g.connect(p); p.connect(master); src.start(t);
  const v = { src, g, level }; Z.live.push(v); Z.played++;
  src.onended = () => { const i = Z.live.indexOf(v); if (i >= 0) Z.live.splice(i, 1); p.disconnect(); };
}
