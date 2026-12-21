import * as THREE from 'three';

const COUNT = 12;
const GOLD = new THREE.Color('#ffd9a0');

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,174,76,0.72)');
  gradient.addColorStop(0.28, 'rgba(255,145,48,0.30)');
  gradient.addColorStop(1, 'rgba(255,120,25,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function init(game) {
  const beams = [];
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: GOLD } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uAlpha; uniform vec3 uColor; varying vec2 vUv; void main(){ float edge=pow(max(0.0,1.0-abs(vUv.x*2.0-1.0)),2.0); float ends=smoothstep(0.0,0.16,vUv.y)*(1.0-smoothstep(0.72,1.0,vUv.y)); float pulse=0.82+0.18*sin(uTime*0.55+vUv.y*5.0); float a=uAlpha*edge*ends*pulse; gl_FragColor=vec4(uColor,a); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,   // fog:true on a ShaderMaterial without fog uniforms throws every frame and freezes rendering
  });
  for (let i=0;i<COUNT;i++) {
    const mesh=new THREE.Mesh(geometry,material);
    mesh.frustumCulled=false;
    game.scene.add(mesh);
    beams.push({mesh, phase:i*2.31, radius:7+((i*17)%19), angle:i*2.399, width:2+((i*7)%4)});
  }
  const glowTexture=makeGlowTexture();
  const glows=[];
  for (const cab of game.world?.cabins || []) {
    const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:0xffa04b,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:0}));
    halo.scale.set(8,8,1);
    halo.position.set(-1.4,1.7,2.6);
    cab.obj.add(halo);
    const pool=new THREE.Mesh(new THREE.CircleGeometry(2.8,24),new THREE.MeshBasicMaterial({color:0xff963e,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    pool.rotation.x=-Math.PI/2; pool.position.set(0,0.035,4.0); cab.obj.add(pool);
    glows.push({halo,pool});
  }
  game._lightshafts={beams,material,glows,glowTexture,center:new THREE.Vector3()};
}

export function update(game, dt) {
  const s=game._lightshafts; if(!s) return;
  const w=game.weather||{}, daylight=THREE.MathUtils.clamp(w.daylight??1,0,1), storm=w.storm||0;
  const visibility=THREE.MathUtils.smoothstep(daylight,0.15,0.3)*(1-THREE.MathUtils.smoothstep(daylight,0.55,0.75))*(1-THREE.MathUtils.smoothstep(storm,0.25,0.8));
  s.material.uniforms.uAlpha.value=visibility*0.09; s.material.uniforms.uTime.value=game.time||0;
  const dir=(w.sunDir?.isVector3?w.sunDir.clone():new THREE.Vector3(0.6,0.5,0.4)).normalize();
  const cam=game.camera.position;
  for(const b of s.beams){
    const m=b.mesh, side=new THREE.Vector3().crossVectors(dir,new THREE.Vector3(0,1,0)).normalize();
    if(side.lengthSq()<0.01) side.set(1,0,0);
    const drift=Math.sin((game.time||0)*0.12+b.phase)*1.5;
    m.position.copy(cam).addScaledVector(dir,24+Math.sin(b.phase)*14).addScaledVector(side,Math.cos(b.angle)*b.radius+drift).add(new THREE.Vector3(0,Math.sin(b.angle)*b.radius,0));
    m.scale.set(b.width,40,1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.clone().negate()); m.rotateZ(b.angle);
    m.visible=visibility>0.005;
  }
  const night=1-THREE.MathUtils.smoothstep(daylight,0.18,0.3);
  for(const g of s.glows){g.halo.material.opacity=night*0.48; g.pool.material.opacity=night*0.16;}
}
