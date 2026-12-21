import * as THREE from 'three';

let ctx, master, musicGain, ambienceGain, motorGain, wheelGain;
let nodes = [], started = false, muted = false, nextNote = 0, chordIndex = 0, nextEvent = 0, nextHowl = 0, nextFire = 0, nightActive = false, echoDelay;
const chords = [[0,3,7,10],[5,8,0,3],[2,5,9,0],[7,10,2,5]];
const scale = [0,3,5,7,10,12,15,17,19];
function target(p, v, t=.15) { p.setTargetAtTime(v, ctx.currentTime, t); }
function osc(freq, type='sine', gain=0) { const o=ctx.createOscillator(), g=ctx.createGain(); o.type=type; o.frequency.value=freq; g.gain.value=gain; o.connect(g); g.connect(master); o.start(); nodes.push(o,g); return {o,g}; }
function noiseSource() { const n=ctx.createBufferSource(), b=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate), a=b.getChannelData(0); for(let i=0;i<a.length;i++) a[i]=Math.random()*2-1; n.buffer=b;n.loop=true;n.start();nodes.push(n);return n; }
function voice(freq, when, amp, tone='sine', dur=3) { const o=ctx.createOscillator(), g=ctx.createGain();o.type=tone;o.frequency.value=freq;g.gain.setValueAtTime(.0001,when);g.gain.linearRampToValueAtTime(amp,when+.08);g.gain.exponentialRampToValueAtTime(.0001,when+dur);o.connect(g);g.connect(musicGain);o.start(when);o.stop(when+dur+.1); }
function playChord() { const root=[196,174.61,220,164.81][chordIndex%4], ints=chords[chordIndex%4]; for(const i of ints) voice(root*Math.pow(2,i/12),ctx.currentTime,.019,'triangle',7); chordIndex++; if(Math.random()<.78){const n=scale[Math.floor(Math.random()*scale.length)];voice(523.25*Math.pow(2,n/12),ctx.currentTime+.2,.038,Math.random()<.5?'sine':'triangle',2.8);} }
export function init(game) {
 game.events.on('start',()=>{ if(started)return; started=true; ctx=new AudioContext(); master=ctx.createGain();master.gain.value=.72; const comp=ctx.createDynamicsCompressor();comp.threshold.value=-24;comp.ratio.value=3;master.connect(comp);comp.connect(ctx.destination);
 musicGain=ctx.createGain();musicGain.gain.value=.55;musicGain.connect(master);ambienceGain=ctx.createGain();ambienceGain.gain.value=.11;ambienceGain.connect(master);motorGain=ctx.createGain();motorGain.connect(master);wheelGain=ctx.createGain();wheelGain.connect(master);
 const rev=ctx.createConvolver(), ir=ctx.createBuffer(2,ctx.sampleRate*2,ctx.sampleRate);for(let c=0;c<2;c++){let a=ir.getChannelData(c);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/a.length,2);}rev.buffer=ir;musicGain.connect(rev);rev.connect(master);
 echoDelay=ctx.createDelay(1.2);echoDelay.delayTime.value=.38;const fb=ctx.createGain();fb.gain.value=.18;echoDelay.connect(master);echoDelay.connect(fb);fb.connect(echoDelay);
 const wind=noiseSource(), wf=ctx.createBiquadFilter();wf.type='lowpass';wf.frequency.value=500;wind.connect(wf);wf.connect(ambienceGain);
 const grit=noiseSource(), gf=ctx.createBiquadFilter();gf.type='lowpass';gf.frequency.value=900;grit.connect(gf);gf.connect(wheelGain);
 const mn=noiseSource(), mf=ctx.createBiquadFilter();mf.type='lowpass';mf.frequency.value=180;mn.connect(mf);mf.connect(motorGain);
 const a=osc(42,'sawtooth'),b=osc(63,'triangle');a.g.connect(motorGain);b.g.connect(motorGain);a.g.gain.value=.0001;b.g.gain.value=.0001;
 game.events.on('impact',e=>thump(e?.strength||.5,false));game.events.on('land',e=>thump(e?.strength||.5,true));
 game.events.on('step',e=>stepSound(e?.running, game.weather?.snow||0));
 game.events.on('shot',()=>rifleSound());
 game.events.on('pickup',()=>{oneShotNoise(.085,.12,2600);const x=osc(880,'sine',.0001);target(x.g.gain,.04,.025);target(x.g.gain,.0001,.35);x.o.stop(ctx.currentTime+.5);});
 game.events.on('refuel',()=>{oneShotNoise(.055,.7,760);});
 game.events.on('cook',()=>{for(let i=0;i<5;i++)setTimeout(()=>oneShotNoise(.025+Math.random()*.025,.055,2100),i*75);});
 game.events.on('playerHurt',()=>{oneShotNoise(.12,.2,520);const x=osc(95,'sine',.0001);target(x.g.gain,.07,.02);target(x.g.gain,.0001,.45);x.o.stop(ctx.currentTime+.6);});
 game.events.on('enterVehicle',()=>doorSound(false));
 game.events.on('exitVehicle',()=>doorSound(true));
 game.events.on('night',e=>{nightActive=Boolean(e?.active);nextHowl=ctx.currentTime+10;});
 game.events.on('wildlife',e=>{if(e?.kind==='wolf'&&e?.state==='stalk')wolfHowl(.72);});
 game.events.on('reload',e=>{
  if(!ctx)return;
  if(e?.stage==='out'){oneShotNoise(.10,.055,3200);oneShotNoise(.075,.16,1250);}
  else if(e?.stage==='in'){const x=osc(190,'triangle',.0001);x.o.frequency.exponentialRampToValueAtTime(82,ctx.currentTime+.075);target(x.g.gain,.12,.004);target(x.g.gain,.0001,.075);x.o.stop(ctx.currentTime+.1);oneShotNoise(.025,.045,1900);}
  else if(e?.stage==='bolt'){const t=ctx.currentTime;oneShotNoise(.065,.065,2700);const x=osc(310,'square',.0001);x.o.frequency.exponentialRampToValueAtTime(120,t+.08);target(x.g.gain,.075,.006);target(x.g.gain,.0001,.09);x.o.stop(t+.12);setTimeout(()=>{if(!ctx)return;oneShotNoise(.045,.055,2300);const y=osc(145,'triangle',.0001);target(y.g.gain,.09,.004);target(y.g.gain,.0001,.07);y.o.stop(ctx.currentTime+.09);},105);}
 });
 game.events.on('zombie',e=>{
  if(!ctx)return;
  const player=game.player?.onFoot?game.player.position:game.vehicle?.body?.position;
  const distance=e?.pos&&player?.distanceTo?player.distanceTo(e.pos):0;
  const volume=1/(1+distance*.035), t=ctx.currentTime;
  if(e?.state==='groan'||e?.state==='die'){
   const die=e.state==='die',o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter(),lfo=ctx.createOscillator(),lg=ctx.createGain();
   o.type='sawtooth';o.frequency.setValueAtTime(die?125:72,t);if(die)o.frequency.exponentialRampToValueAtTime(38,t+1.15);f.type='lowpass';f.frequency.value=die?430:310;
   lfo.type='sine';lfo.frequency.value=die?5.2:3.1;lg.gain.value=die?8:5;lfo.connect(lg);lg.connect(o.frequency);
   g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime((die?.12:.095)*volume,t+.12);g.gain.setValueAtTime((die?.12:.095)*volume,t+(die?.65:1.05));g.gain.exponentialRampToValueAtTime(.0001,t+(die?1.35:1.45));o.connect(f);f.connect(g);g.connect(master);o.start(t);lfo.start(t);o.stop(t+(die?1.4:1.5));lfo.stop(t+(die?1.4:1.5));
  }else if(e?.state==='attack'){oneShotNoise(.11*volume,.22,720);}
  else if(e?.state==='hit'){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(105,t);o.frequency.exponentialRampToValueAtTime(42,t+.12);g.gain.setValueAtTime(.12*volume,t);g.gain.exponentialRampToValueAtTime(.0001,t+.2);o.connect(g);g.connect(master);o.start(t);o.stop(t+.22);oneShotNoise(.035*volume,.07,950);}
 });
 addEventListener('keydown',e=>{if(e.code==='KeyM'&&!e.repeat){muted=!muted;target(musicGain.gain,muted?0:.55,.08);}});
 nextNote=ctx.currentTime+.4;nextEvent=ctx.currentTime+8;nextHowl=ctx.currentTime+12;nextFire=ctx.currentTime+4;game._audio={a,b,wf,gf,mf}; });
}
function oneShotNoise(level, duration, cutoff=1200, delay=false){if(!ctx)return;const t=ctx.currentTime,n=ctx.createBufferSource(),b=ctx.createBuffer(1,Math.max(1,Math.floor(ctx.sampleRate*duration)),ctx.sampleRate),a=b.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*(1-i/a.length);n.buffer=b;const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=cutoff;const g=ctx.createGain();g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);n.connect(f);f.connect(g);g.connect(master);if(delay&&echoDelay)g.connect(echoDelay);n.start(t);n.stop(t+duration+.01);}
function stepSound(running,snow){if(!ctx)return;oneShotNoise((running?.07:.045)*(.45+snow*.55),.09,running?900:620,false);const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=running?68:54;g.gain.setValueAtTime(.05,t);g.gain.exponentialRampToValueAtTime(.0001,t+.11);o.connect(g);g.connect(master);o.start(t);o.stop(t+.12);}
function rifleSound(){if(!ctx)return;oneShotNoise(.34,.22,4800,true);const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();o.type='sawtooth';o.frequency.setValueAtTime(125,t);o.frequency.exponentialRampToValueAtTime(32,t+.2);g.gain.setValueAtTime(.28,t);g.gain.exponentialRampToValueAtTime(.0001,t+.25);o.connect(g);g.connect(master);g.connect(echoDelay);o.start(t);o.stop(t+.27);}
function doorSound(open){if(!ctx)return;thump(open?.45:.7,false);oneShotNoise(open?.045:.025,.08,open?1100:750);}
function wolfHowl(scale=1){if(!ctx)return;const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();o.type='sine';o.frequency.setValueAtTime(260,t);o.frequency.linearRampToValueAtTime(520,t+1.25);o.frequency.exponentialRampToValueAtTime(190,t+3.1);f.type='lowpass';f.frequency.value=1400;g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.045*scale,t+.35);g.gain.setValueAtTime(.045*scale,t+2.2);g.gain.exponentialRampToValueAtTime(.0001,t+3.3);o.connect(f);f.connect(g);g.connect(master);g.connect(echoDelay);o.start(t);o.stop(t+3.35);}
function thump(s,land){if(!ctx)return;const t=ctx.currentTime, o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(land?75:52,t);o.frequency.exponentialRampToValueAtTime(land?35:28,t+.22);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.16*Math.min(1,s),t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+.35);o.connect(g);g.connect(master);o.start(t);o.stop(t+.4);}
export function update(game,dt){if(!started||!ctx)return;const t=ctx.currentTime,v=game.vehicle||{},d=game._audio;if(t>=nextNote){playChord();nextNote=t+5+Math.random()*3;}if(t>=nextEvent){if(Math.random()<.5){const x=osc(900+Math.random()*500,'sine');target(x.g.gain,.012,.02);x.o.frequency.exponentialRampToValueAtTime(500,t+1.5);target(x.g.gain,.0001,1.3);x.o.stop(t+1.8);}else{const x=osc(220,'sine');x.o.frequency.setValueAtTime(220,t);x.o.frequency.exponentialRampToValueAtTime(90,t+2.2);target(x.g.gain,.025,.1);target(x.g.gain,.0001,2.4);x.o.stop(t+2.8);}nextEvent=t+18+Math.random()*28;}
 const wind=game.weather?.wind?.length()||0,snow=game.weather?.snow||0;target(ambienceGain.gain,.025+Math.min(1,wind/7)*.085);
 const listener=game.player?.onFoot?game.player.position:game.vehicle?.body.position, camp=game.world?.camp?.position;if(camp&&listener&&listener.distanceTo(camp)<22&&t>=nextFire){oneShotNoise(.018+Math.random()*.02,.035,1800);nextFire=t+1.1+Math.random()*2.8;}if(nightActive&&t>=nextHowl){const p=game.player?.onFoot?game.player.position:game.vehicle?.body.position;const close=(game.wildlife?.animals||[]).some(a=>a.kind==='wolf'&&a.position.distanceTo(p)<180);if(close)wolfHowl(.55);nextHowl=t+38+Math.random()*30;}target(d.wf.frequency,300+wind*100);const rpm=v.rpm||0;target(d.a.o.frequency,38+rpm*100);target(d.b.o.frequency,58+rpm*145);target(d.a.g.gain,.015+rpm*.06+Math.abs(v.throttle||0)*.035);target(d.b.g.gain,.009+rpm*.035);target(d.mf.frequency,100+rpm*180);target(motorGain.gain,.8);const speed=Math.abs(v.speed||0), slip=(v.wheels||[]).reduce((a,w)=>a+(w.onGround?(w.slip||0):0),0)/4;target(wheelGain.gain,Math.min(.12,speed*.002+slip*.05+snow*.01));}
