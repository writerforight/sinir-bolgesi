import * as THREE from 'three';

const MAX = 120;
const _world = new THREE.Vector3();
const _local = new THREE.Vector3();
const _impact = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _hood = new THREE.Vector3(0, 0.3, -1.6);

// Crash damage is drawn, not deformed: the paint picks up scrape marks, soot and rust around the
// last few impact points (in the truck's own space) and wears overall as health drops.
// Geometry and normals are never touched, so the model keeps its clean shading.
const HITS = 8;
const uDamage = { value: 0 }, uHits = { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 0, 0)) };
let hitCursor = 0;
const patched = new WeakSet();

function patchMaterials(body) {
  body.traverse(o => {
    if (!o.isMesh || !o.material || patched.has(o.material)) return;
    const m = o.material;
    patched.add(m);
    m.onBeforeCompile = shader => {
      shader.uniforms.uDamage = uDamage; shader.uniforms.uHits = uHits;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBodyPos; varying vec3 vObjPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBodyPos = (modelMatrix * vec4(position, 1.0)).xyz; vObjPos = position * 2.35;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vBodyPos; varying vec3 vObjPos; uniform float uDamage; uniform vec4 uHits[${HITS}];
float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  // world-space hits are stored relative to the truck each frame (see update), so marks stay on the body
  float scrape = 0.0, soot = 0.0;
  for (int i = 0; i < ${HITS}; i++) {
    float d = distance(vBodyPos, uHits[i].xyz);
    float r = 0.35 + uHits[i].w * 0.6;
    float k = (1.0 - smoothstep(r * 0.4, r, d)) * uHits[i].w;
    float streak = step(0.62, vn(vObjPos * vec3(3.0, 40.0, 3.0)));   // horizontal scratch lines
    scrape = max(scrape, k * (0.45 + 0.55 * streak));
    soot = max(soot, k * vn(vObjPos * 6.0));
  }
  float wear = uDamage * smoothstep(0.55, 0.85, vn(vObjPos * 2.2));    // rust/dirt patches grow with damage
  vec3 metal = vec3(0.55, 0.56, 0.58), rust = vec3(0.32, 0.18, 0.10);
  diffuseColor.rgb = mix(diffuseColor.rgb, metal, scrape * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06), soot * 0.55);
  diffuseColor.rgb = mix(diffuseColor.rgb, rust, wear * 0.75);
  diffuseColor.rgb *= 1.0 - uDamage * 0.18;
}`);
    };
    m.needsUpdate = true;
  });
}

export function init(game) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX * 3);
  const colors = new Float32Array(MAX * 4);
  const life = new Float32Array(MAX), duration = new Float32Array(MAX);
  const velocity = new Float32Array(MAX * 3), spread = new Float32Array(MAX);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
  points.frustumCulled = false;
  game.scene.add(points);
  const state = { positions, colors, life, duration, velocity, spread, points, cursor: 0, sparkTimer: 0, hitsLocal: [] };
  game._vehicleDamage = state;
  game.events.on('impact', event => {
    const body = game.vehicle?.body;
    if (!event?.pos || !body || event.foot) return;
    const strength = Math.max(0, Number(event.strength) || 0);
    if (strength < 0.08) return;
    // only impacts that actually touch the truck: project onto its hull (~1.3 m from the centre)
    const dir = _impact.copy(event.pos).sub(body.position);
    const dist = dir.length();
    if (dist > 4.5) return;
    if (dist > 1e-3) dir.multiplyScalar(Math.min(dist, 1.25) / dist);
    const local = body.worldToLocal(_world.copy(body.position).add(dir));
    state.hitsLocal[hitCursor % HITS] = { p: local.clone(), w: Math.min(1, 0.35 + strength) };
    hitCursor++;
  });
}

export function update(game, dt) {
  const state = game._vehicleDamage, body = game.vehicle?.body;
  if (!state || !body) return;
  patchMaterials(body);
  const health = Math.max(0, Math.min(100, game.survival?.health ?? 100));
  if (health >= 100) state.hitsLocal.length = 0;             // repaired: clean paint
  uDamage.value = 1 - health / 100;
  body.updateWorldMatrix(true, false);
  for (let i = 0; i < HITS; i++) {
    const h = state.hitsLocal[i];
    if (h) { _world.copy(h.p).applyMatrix4(body.matrixWorld); uHits.value[i].set(_world.x, _world.y, _world.z, h.w); }
    else uHits.value[i].set(0, -999, 0, 0);
  }

  const emitting = health < 35;
  if (emitting) {
    _normal.copy(_hood).applyMatrix4(body.matrixWorld);   // (never overwrite the constant offset)
    const count = Math.min(8, Math.ceil(dt * 45));
    for (let n = 0; n < count; n++) {
      const i = state.cursor++ % MAX, p = i * 3, c = i * 4;
      state.positions[p] = _normal.x + (Math.random() - 0.5) * 0.16;
      state.positions[p + 1] = _normal.y;
      state.positions[p + 2] = _normal.z + (Math.random() - 0.5) * 0.16;
      state.velocity[p] = (Math.random() - 0.5) * 0.24;
      state.velocity[p + 1] = 0.35 + Math.random() * 0.45;
      state.velocity[p + 2] = (Math.random() - 0.5) * 0.24;
      state.life[i] = state.duration[i] = 1.4 + Math.random() * 1.4;
      state.spread[i] = 0.08 + Math.random() * 0.22;
      const dark = health < 15;
      state.colors[c] = dark ? 0.10 : 0.48;
      state.colors[c + 1] = dark ? 0.10 : 0.50;
      state.colors[c + 2] = dark ? 0.11 : 0.52;
      state.colors[c + 3] = 0.65;
    }
  }
  state.sparkTimer -= dt;
  if (!emitting) _normal.copy(_hood).applyMatrix4(body.matrixWorld);
  if (health <= 0 && state.sparkTimer <= 0) {
    state.sparkTimer = 0.15 + Math.random() * 0.45;
    const i = state.cursor++ % MAX, p = i * 3, c = i * 4;
    state.positions[p] = _normal.x + (Math.random() - 0.5) * 0.5;
    state.positions[p + 1] = _normal.y;
    state.positions[p + 2] = _normal.z + (Math.random() - 0.5) * 0.5;
    state.velocity[p] = (Math.random() - 0.5) * 1.5;
    state.velocity[p + 1] = 0.4 + Math.random() * 1.1;
    state.velocity[p + 2] = (Math.random() - 0.5) * 1.5;
    state.life[i] = state.duration[i] = 0.25 + Math.random() * 0.2;
    state.spread[i] = 0;
    state.colors[c] = 1; state.colors[c + 1] = 0.35; state.colors[c + 2] = 0.04; state.colors[c + 3] = 1;
  }
  const wind = game.weather?.wind;
  for (let i = 0; i < MAX; i++) {
    if (state.life[i] <= 0) continue;
    state.life[i] = Math.max(0, state.life[i] - dt);
    const p = i * 3, c = i * 4, age = 1 - state.life[i] / state.duration[i];
    state.positions[p] += (state.velocity[p] + (wind?.x || 0) * 0.12) * dt;
    state.positions[p + 1] += state.velocity[p + 1] * dt;
    state.positions[p + 2] += (state.velocity[p + 2] + (wind?.z || 0) * 0.12) * dt;
    const widen = state.spread[i] * dt;
    state.positions[p] += (Math.random() - 0.5) * widen;
    state.positions[p + 2] += (Math.random() - 0.5) * widen;
    state.colors[c + 3] = state.life[i] > 0 ? (1 - age) * 0.65 : 0;
  }
  state.points.material.size = health < 15 ? 0.3 : 0.22;
  state.points.geometry.attributes.position.needsUpdate = true;
  state.points.geometry.attributes.color.needsUpdate = true;
}
