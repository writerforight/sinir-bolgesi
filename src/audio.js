import * as THREE from 'three';

let ctx, master, musicGain, ambienceGain, motorGain, wheelGain;
let nodes = [], started = false, muted = false, nextNote = 0, chordIndex = 0, nextEvent = 0;
const chords = [[0,3,7,10],[5,8,0,3],[2,5,9,0],[7,10,2,5]];
const scale = [0,3,5,7,10,12,15,17,19];
function target(p, v, t=.15) { p.setTargetAtTime(v, ctx.currentTime, t); }
function osc(freq, type='sine', gain=0) { const o=ctx.createOscillator(), g=ctx.createGain(); o.type=type; o.frequency.value=freq; g.gain.value=gain; o.connect(g); g.connect(master); o.start(); nodes.push(o,g); return {o,g}; }
function noiseSource() { const n=ctx.createBufferSource(), b=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate), a=b.getChannelData(0); for(let i=0;i<a.length;i++) a[i]=Math.random()*2-1; n.buffer=b;n.loop=true;n.start();nodes.push(n);return n; }
function voice(freq, when, amp, tone='sine', dur=3) { const o=ctx.createOscillator(), g=ctx.createGain();o.type=tone;o.frequency.value=freq;g.gain.setValueAtTime(.0001,when);g.gain.linearRampToValueAtTime(amp,when+.08);g.gain.exponentialRampToValueAtTime(.0001,when+dur);o.connect(g);g.connect(musicGain);o.start(when);o.stop(when+dur+.1); }
function playChord() { const root=[196,174.61,220,164.81][chordIndex%4], ints=chords[chordIndex%4]; for(const i of ints) voice(root*Math.pow(2,i/12),ctx.currentTime,.012,'triangle',7); chordIndex++; if(Math.random()<.78){const n=scale[Math.floor(Math.random()*scale.length)];voice(523.25*Math.pow(2,n/12),ctx.currentTime+.2,.025,Math.random()<.5?'sine':'triangle',2.8);} }
export function init(game) {
 game.events.on('start',()=>{ if(started)return; started=true; ctx=new AudioContext(); master=ctx.createGain();master.gain.value=.72; const comp=ctx.createDynamicsCompressor();comp.threshold.value=-24;comp.ratio.value=3;master.connect(comp);comp.connect(ctx.destination);
 musicGain=ctx.createGain();musicGain.gain.value=.55;musicGain.connect(master);ambienceGain=ctx.createGain();ambienceGain.gain.value=.11;ambienceGain.connect(master);motorGain=ctx.createGain();motorGain.connect(master);wheelGain=ctx.createGain();wheelGain.connect(master);
 const rev=ctx.createConvolver(), ir=ctx.createBuffer(2,ctx.sampleRate*3,ctx.sampleRate);for(let c=0;c<2;c++){let a=ir.getChannelData(c);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/a.length,2);}rev.buffer=ir;musicGain.connect(rev);rev.connect(master);
 const wind=noiseSource(), wf=ctx.createBiquadFilter();wf.type='lowpass';wf.frequency.value=500;wind.connect(wf);wf.connect(ambienceGain);
 const grit=noiseSource(), gf=ctx.createBiquadFilter();gf.type='lowpass';gf.frequency.value=900;grit.connect(gf);gf.connect(wheelGain);
 const mn=noiseSource(), mf=ctx.createBiquadFilter();mf.type='lowpass';mf.frequency.value=180;mn.connect(mf);mf.connect(motorGain);
 const a=osc(42,'sawtooth'),b=osc(63,'triangle');a.g.connect(motorGain);b.g.connect(motorGain);a.g.gain.value=.0001;b.g.gain.value=.0001;
 game.events.on('impact',e=>thump(e?.strength||.5,false));game.events.on('land',e=>thump(e?.strength||.5,true));
 addEventListener('keydown',e=>{if(e.code==='KeyM'&&!e.repeat){muted=!muted;target(musicGain.gain,muted?0:.55,.08);}});
 nextNote=ctx.currentTime+.4;nextEvent=ctx.currentTime+8;game._audio={a,b,wf,gf,mf}; });
}
function thump(s,land){if(!ctx)return;const t=ctx.currentTime, o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(land?75:52,t);o.frequency.exponentialRampToValueAtTime(land?35:28,t+.22);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.16*Math.min(1,s),t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+.35);o.connect(g);g.connect(master);o.start(t);o.stop(t+.4);}
export function update(game,dt){if(!started||!ctx)return;const t=ctx.currentTime,v=game.vehicle||{},d=game._audio;if(t>=nextNote){playChord();nextNote=t+5+Math.random()*3;}if(t>=nextEvent){if(Math.random()<.5){const x=osc(900+Math.random()*500,'sine');target(x.g.gain,.012,.02);x.o.frequency.exponentialRampToValueAtTime(500,t+1.5);target(x.g.gain,.0001,1.3);x.o.stop(t+1.8);}else{const x=osc(220,'sine');x.o.frequency.setValueAtTime(220,t);x.o.frequency.exponentialRampToValueAtTime(90,t+2.2);target(x.g.gain,.025,.1);target(x.g.gain,.0001,2.4);x.o.stop(t+2.8);}nextEvent=t+18+Math.random()*28;}
 const wind=game.weather?.wind?.length()||0,snow=game.weather?.snow||0;target(ambienceGain.gain,.035+Math.min(1,wind/7)*.12);target(d.wf.frequency,300+wind*100);const rpm=v.rpm||0;target(d.a.o.frequency,38+rpm*100);target(d.b.o.frequency,58+rpm*145);target(d.a.g.gain,.015+rpm*.06+Math.abs(v.throttle||0)*.035);target(d.b.g.gain,.009+rpm*.035);target(d.mf.frequency,100+rpm*180);target(motorGain.gain,.8);const speed=Math.abs(v.speed||0), slip=(v.wheels||[]).reduce((a,w)=>a+(w.onGround?(w.slip||0):0),0)/4;target(wheelGain.gain,Math.min(.12,speed*.002+slip*.05+snow*.01));}
