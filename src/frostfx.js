import * as THREE from 'three';

const MAX = 80;
const LIFE = 1.2;

function drawIce(canvas) {
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*.18,w/2,h/2,Math.max(w,h)*.72);
  glow.addColorStop(0,'rgba(230,249,255,0)'); glow.addColorStop(1,'rgba(222,246,255,.25)'); ctx.fillStyle=glow; ctx.fillRect(0,0,w,h);
  // Sparse branching filaments begin densely around the frame and corners.
  const rand = (a,b) => a + Math.random()*(b-a);
  const seeds = Math.max(24, Math.round((w+h)/55));
  ctx.lineWidth = .7; ctx.strokeStyle = 'rgba(190,232,255,.8)'; ctx.shadowColor = 'rgba(205,241,255,.75)'; ctx.shadowBlur = 3;
  for(let n=0;n<seeds;n++) {
    const side=n%4, t=Math.random(), x=side===0?0:side===1?w: t*w, y=side===2?0:side===3?h:t*h;
    const inward=new THREE.Vector2(w/2-x,h/2-y).normalize();
    let px=x, py=y, angle=Math.atan2(inward.y,inward.x), len=rand(35,110);
    ctx.beginPath(); ctx.moveTo(px,py);
    for(let i=0;i<8;i++) { angle += rand(-.34,.34); const step=len/8; px+=Math.cos(angle)*step; py+=Math.sin(angle)*step; ctx.lineTo(px,py);
      if(i>1 && Math.random()<.42) { const bx=px,by=py,ba=angle+rand(-1.1,1.1); ctx.moveTo(bx,by); ctx.lineTo(bx+Math.cos(ba)*step*rand(.5,1.5),by+Math.sin(ba)*step*rand(.5,1.5)); ctx.moveTo(px,py); }
    } ctx.stroke();
  }
  ctx.shadowBlur=0;
}

export function init(game) {
  const canvas=document.createElement('canvas'); canvas.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:3;opacity:0';
  document.body.appendChild(canvas); drawIce(canvas); window.addEventListener('resize',()=>drawIce(canvas));
  const positions=new Float32Array(MAX*3), colors=new Float32Array(MAX*4), velocity=new Float32Array(MAX*3), life=new Float32Array(MAX);
  const geometry=new THREE.BufferGeometry(); geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage)); geometry.setAttribute('color',new THREE.BufferAttribute(colors,4).setUsage(THREE.DynamicDrawUsage));
  const points=new THREE.Points(geometry,new THREE.PointsMaterial({color:0xffffff,size:4,vertexColors:true,transparent:true,depthWrite:false,sizeAttenuation:false})); points.frustumCulled=false; game.scene.add(points);
  game._frostfx={canvas,positions,colors,velocity,life,points,cursor:0,playerTimer:0,npcTimer:0};
}

export function update(game, dt) {
  const s=game._frostfx; if(!s)return;
  const k=THREE.MathUtils.clamp((50-(game.survival?.warmth??50))/50,0,1)*.85+(game.weather?.storm? .15:0); s.canvas.style.opacity=String(Math.min(1,k));
  const cold=(game.weather?.daylight??1)<.25 || (game.survival?.warmth??100)<35;
  function puff(pos,dir) { const i=s.cursor++%MAX,p=i*3,c=i*4; s.positions[p]=pos.x+(dir?.x||0)*.25; s.positions[p+1]=pos.y+1.7+(dir?.y||0)*.25; s.positions[p+2]=pos.z+(dir?.z||0)*.25; s.velocity[p]=(Math.random()-.5)*.24+(dir?.x||0)*.12; s.velocity[p+1]=.18+Math.random()*.15; s.velocity[p+2]=(Math.random()-.5)*.24+(dir?.z||0)*.12; s.life[i]=LIFE; s.colors[c]=.78;s.colors[c+1]=.9;s.colors[c+2]=1;s.colors[c+3]=.8; }
  const player=game.player;
  if(cold && player?.onFoot && player.position) { s.playerTimer-=dt; if(s.playerTimer<=0){ const dir=new THREE.Vector3(); game.camera?.getWorldDirection(dir); puff(player.position,dir); s.playerTimer=player.running?1:2.5; } } else s.playerTimer=0;
  if(cold) { s.npcTimer-=dt; if(s.npcTimer<=0){ for(const npc of (game.npcs?.list||[])) if(npc?.obj?.position && Math.random()<.35) { const p=npc.obj.position; puff(p,null); s.positions[(s.cursor-1)%MAX*3+1]=p.y+1.65; } s.npcTimer=5; } }
  for(let i=0;i<MAX;i++) if(s.life[i]>0) { const p=i*3,c=i*4; s.life[i]=Math.max(0,s.life[i]-dt); const age=1-s.life[i]/LIFE; s.positions[p]+=s.velocity[p]*dt; s.positions[p+1]+=s.velocity[p+1]*dt; s.positions[p+2]+=s.velocity[p+2]*dt; s.colors[c+3]=s.life[i]/LIFE; s.points.material.size=4+age*7; }
  s.points.geometry.attributes.position.needsUpdate=true; s.points.geometry.attributes.color.needsUpdate=true;
}
