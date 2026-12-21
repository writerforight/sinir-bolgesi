import * as THREE from 'three';

const STAR_COUNT = 1500;
const STAR_RADIUS = 700;
const NIGHT = new THREE.Color(0xffffff);

function makeGlowTexture(THREE, color, cratered = false) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cratered ? 128 : 64;
  const ctx = canvas.getContext('2d');
  const size = canvas.width, center = size / 2;
  if (cratered) {
    const grad = ctx.createRadialGradient(center, center, size * 0.22, center, center, size * 0.48);
    grad.addColorStop(0, '#fff8dc'); grad.addColorStop(0.78, '#e8dfc7'); grad.addColorStop(1, 'rgba(220,211,188,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(center, center, size * 0.48, 0, Math.PI * 2); ctx.fill();
    for (const [x, y, r] of [[43, 48, 7], [77, 37, 5], [72, 81, 8]]) {
      ctx.fillStyle = 'rgba(105,105,98,0.2)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    const grad = ctx.createRadialGradient(center, center, 0, center, center, center);
    grad.addColorStop(0, color); grad.addColorStop(0.16, color); grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

export function init(game) {
  const { THREE, scene, camera } = game;
  const positions = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const phases = new Float32Array(STAR_COUNT);
  const colors = new Float32Array(STAR_COUNT * 3);
  const palette = [new THREE.Color(0xe4efff), new THREE.Color(0xfff0ce), new THREE.Color(0xffffff)];
  for (let i = 0; i < STAR_COUNT; i++) {
    const y = Math.random();
    const a = Math.random() * Math.PI * 2;
    const r = STAR_RADIUS * Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(a) * r; positions[i * 3 + 1] = y * STAR_RADIUS; positions[i * 3 + 2] = Math.sin(a) * r;
    sizes[i] = 1.5 + Math.random() * 1.5; phases[i] = Math.random() * Math.PI * 2;
    const c = palette[Math.floor(Math.random() * palette.length)]; colors.set([c.r, c.g, c.b], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } }, transparent: true, depthTest: true, depthWrite: false, fog: false,
    vertexShader: 'attribute float aSize; attribute float aPhase; attribute vec3 aColor; varying float vTwinkle; varying vec3 vColor; uniform float uTime; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=aSize; vTwinkle=0.62+0.38*sin(uTime*1.7+aPhase); vColor=aColor; }',
    fragmentShader: 'varying float vTwinkle; varying vec3 vColor; uniform float uOpacity; void main(){ vec2 p=gl_PointCoord-0.5; float d=length(p); if(d>0.5) discard; gl_FragColor=vec4(vColor,uOpacity*vTwinkle*(1.0-smoothstep(0.35,0.5,d))); }',
  }));
  stars.frustumCulled = false; stars.renderOrder = -1; scene.add(stars);
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(THREE, '', true), transparent: true, depthTest: true, depthWrite: false, fog: false }));
  moon.scale.set(30, 30, 1); moon.renderOrder = -1; scene.add(moon);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(THREE, 'rgba(255,239,197,0.18)'), color: 0xffeac2, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, fog: false }));
  moonHalo.scale.set(105, 105, 1); moonHalo.renderOrder = -1; scene.add(moonHalo);
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(THREE, 'rgba(255,213,122,0.8)'), color: 0xffd77e, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, fog: false }));
  sunGlow.scale.set(150, 150, 1); sunGlow.renderOrder = -1; scene.add(sunGlow);
  game.skyfx = { stars, moon, moonHalo, sunGlow, streak: null, streakTimer: 8 + Math.random() * 25, streakAge: 0 };
}

export function update(game, dt) {
  const fx = game.skyfx; if (!fx) return;
  const { THREE, camera, weather = {} } = game;
  const daylight = THREE.MathUtils.clamp(weather.daylight ?? 0, 0, 1);
  const storm = THREE.MathUtils.clamp(weather.storm ?? 0, 0, 1);
  const center = camera.position;
  fx.stars.position.copy(center);
  fx.stars.material.uniforms.uTime.value = game.time || 0;
  fx.stars.material.uniforms.uOpacity.value = (1 - daylight) * (1 - storm * 0.9);
  const sun = weather.sunDir ? weather.sunDir.clone().normalize() : new THREE.Vector3(0, 1, 0);
  const moonDir = weather.sunDir ? sun.clone().negate() : new THREE.Vector3(-0.3, 0.55, -0.78).normalize();
  fx.moon.position.copy(center).addScaledVector(moonDir, 650);
  fx.moonHalo.position.copy(fx.moon.position);
  fx.moon.material.opacity = (1 - daylight) * (1 - storm * 0.8);
  fx.moonHalo.material.opacity = 0.35 * (1 - daylight) * (1 - storm * 0.8);
  fx.sunGlow.position.copy(center).addScaledVector(sun, 680);
  fx.sunGlow.material.opacity = daylight * (1 - storm * 0.85);
  fx.streakTimer -= dt;
  if (!fx.streak && fx.streakTimer <= 0 && daylight < 0.25 && Math.random() < dt * 1.5) {
    const dir = new THREE.Vector3(Math.random() - 0.5, 0.2 + Math.random() * 0.75, Math.random() - 0.5).normalize();
    const side = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    const start = center.clone().addScaledVector(dir, 630).addScaledVector(side, -28);
    const end = start.clone().addScaledVector(side, 56).add(new THREE.Vector3(0, -12, 0));
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    fx.streak = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xe7f4ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, fog: false }));
    fx.streak.renderOrder = -1; game.scene.add(fx.streak); fx.streakAge = 0;
  }
  if (fx.streak) {
    fx.streakAge += dt; fx.streak.material.opacity = Math.max(0, 1 - fx.streakAge / 0.8);
    if (fx.streakAge >= 0.8) { game.scene.remove(fx.streak); fx.streak.geometry.dispose(); fx.streak.material.dispose(); fx.streak = null; fx.streakTimer = 15 + Math.random() * 20; }
  }
}
