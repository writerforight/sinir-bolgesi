// Recorded gun sounds (The Free Firearm Sound Library + SpringySpringo reloads, CC0).
// Plays shots/reloads with distance falloff, a distance lowpass, slight pitch variation and a
// valley echo for long guns. When these are loaded, audio.js skips its synthesized gun sounds.
const FILES = ['rifle', 'shotgun', 'pistol', 'assault', 'reload_rifle', 'reload_pistol', 'pump'];
let ctx, out, echo, buf = {};

export function init(game) {
  game.events.on('start', async () => {
    ctx = new AudioContext();
    out = ctx.createGain(); out.gain.value = 0.9 * (game.settings?.volume?.master ?? 1);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    out.connect(comp); comp.connect(ctx.destination);
    echo = ctx.createDelay(1.5); echo.delayTime.value = 0.55;
    const fb = ctx.createGain(); fb.gain.value = 0.28; const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 1400;
    echo.connect(ef); ef.connect(fb); fb.connect(echo); ef.connect(out);
    await Promise.all(FILES.map(async f => {
      try { buf[f] = await ctx.decodeAudioData(await (await fetch(`./assets/sfx/${f}.ogg`)).arrayBuffer()); } catch { /* keep synth */ }
    }));
    game.realSfx = Object.keys(buf).length > 0;
  });
  const listener = () => game.player?.onFoot ? game.player.position : game.vehicle.body.position;
  const play = (name, pos, { gain = 1, rate = 1, echoAmt = 0, delay = 0 } = {}) => {
    if (!ctx || !buf[name]) return;
    const d = pos ? pos.distanceTo(listener()) : 0;
    const src = ctx.createBufferSource(); src.buffer = buf[name];
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 16000 / (1 + d * 0.04));
    const g = ctx.createGain(); g.gain.value = gain / (1 + d * 0.035);
    src.connect(lp); lp.connect(g); g.connect(out);
    if (echoAmt) { const eg = ctx.createGain(); eg.gain.value = echoAmt * Math.min(1, 0.4 + d * 0.01); g.connect(eg); eg.connect(echo); }
    src.start(ctx.currentTime + delay);
  };
  game.events.on('shot', e => {
    if (!e || e.quiet || e.silent) return;
    if (e.soldier) { for (let i = 0; i < 3; i++) play('assault', e.origin, { gain: 0.8, echoAmt: 0.5, delay: i * 0.095 }); return; }
    const w = e.weapon || 'rifle';
    if (w === 'rifle') play('rifle', e.origin, { gain: 1, echoAmt: 0.6 });
    else if (w === 'shotgun') play('shotgun', e.origin, { gain: 1, echoAmt: 0.5 });
    else if (w === 'pistol') play('pistol', e.origin, { gain: 0.8, echoAmt: 0.25 });
  });
  game.events.on('reload', e => {
    const w = e.weapon || game.weapons?.current;
    const at = game.player?.position;
    if (e.stage === 'out') play(w === 'pistol' ? 'reload_pistol' : 'reload_rifle', at, { gain: 0.7 });
    if (e.stage === 'pump' || (e.stage === 'bolt' && w === 'shotgun')) play('pump', at, { gain: 0.8 });
    if (e.stage === 'bolt' && w === 'rifle') play('pump', at, { gain: 0.6, rate: 1.35 });
  });
}
