import * as THREE from 'three';
import { CARS } from './carspecs.js';
import { buildArt, buildWheel, parts } from './carbody.js';
import { bake } from './bake.js';
import { mulberry } from './sim/core.js';

// A wreck grown from a seed: which car, how it ended (rust, fire, roll-over, sunk in a drift), which
// wheels are gone, where it is dented, what lies around it. Same seed, same wreck.
export const STATES = { rust: 0.5, sunk: 0.22, burnt: 0.16, rolled: 0.12 };
export const WRECK_KINDS = ['mini', 'sedan', 'sedan', 'suv', 'van', 'truck', 'delivery', 'ambulance'];
export function wreckPlan(seed) {
  const r = mulberry(seed), kind = WRECK_KINDS[Math.floor(r() * WRECK_KINDS.length)]; let x = r(), state = 'rust';
  for (const [k, p] of Object.entries(STATES)) { if (x < p) { state = k; break; } x -= p; }
  if (state === 'rolled' && ['truck', 'delivery', 'ambulance'].includes(kind)) state = 'sunk';
  return { kind, state, side: r() < 0.5 ? -1 : 1, roof: r() < 0.45, wheels: [0, 1, 2, 3].map(() => r() < (state === 'burnt' ? 0.55 : 0.4) ? 0 : r() < 0.35 ? 2 : 1), dents: 3 + Math.floor(r() * 4), seed };   // wheels: 0 gone, 1 fine, 2 flat and bent
}
const plain = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
const scrap = new THREE.MeshStandardMaterial({ color: '#5a4a40' });
const snow = new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 0.95, flatShading: true }), mats = new Map();
const PAINT = { rust: ['#8a6a55', '#8d8f8c', '#75705f', '#7d5f52'], sunk: ['#8b9196', '#7d7468'], burnt: ['#3a3532'], rolled: ['#8a7565', '#7f8a8c'] }, RUST = new THREE.Color('#6b3a22'), SOOT = new THREE.Color('#1d1b1a');

export function buildWreck(plan) {
  const s = CARS[plan.kind], r = mulberry(plan.seed + 7), art = buildArt(plan.kind, 0); if (!art) return null;
  const g = new THREE.Group(), shell = new THREE.Group(), paint = new THREE.Color(PAINT[plan.state][Math.floor(r() * PAINT[plan.state].length)]);
  const dents = Array.from({ length: plan.dents }, () => { const a = r() * 6.283; return { p: new THREE.Vector3(Math.cos(a) * s.half.x, (r() - 0.2) * s.h * 0.5, Math.sin(a) * s.half.z), r: 0.5 + r() * 0.8, d: 0.12 + r() * 0.3 }; });
  const f = [r() * 9, r() * 9, r() * 9], v = new THREE.Vector3(), c = new THREE.Color();
  for (const o of art.userData.shell) {
    const geo = o.geometry.clone(), p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      for (const d of dents) { const k = Math.exp(-v.distanceToSquared(d.p) / (d.r * d.r)) * d.d; v.x -= Math.sign(d.p.x) * k * Math.min(1, Math.abs(v.x)); v.z -= Math.sign(d.p.z) * k * 0.7; v.y -= k * 0.35; }
      p.setXYZ(i, v.x, v.y, v.z);
      const n = Math.sin(v.x * 3.1 + f[0]) * Math.sin(v.y * 4.3 + f[1]) * Math.sin(v.z * 2.3 + f[2]) + 0.35 * Math.sin(v.z * 9 + v.x * 7);
      c.copy(paint).lerp(plan.state === 'burnt' ? SOOT : RUST, THREE.MathUtils.clamp(0.25 + n * 1.1 - v.y * 0.35, 0, 0.92)); col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    let m = mats.get(o.material.map); if (!m) { m = o.material.clone(); m.color.set('#ffffff'); m.vertexColors = true; m.roughness = 0.95; m.metalness = 0.05; m.flatShading = true; mats.set(o.material.map, m); }
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; shell.add(mesh);
  }
  s.mounts.forEach(([x, , z], i) => { if (!plan.wheels[i]) return; const w = buildWheel(s, x < 0); w.position.set(x, s.wheelR - s.H - (plan.wheels[i] === 2 ? 0.06 : 0), z); if (plan.wheels[i] === 2) w.rotation.set(0, (i < 2 ? 0.5 : 0.1) * plan.side, 0.22 * Math.sign(x)); shell.add(w); });
  // it rests on the corners that lost their wheel
  const drop = plan.wheels.map(k => k ? 0 : s.wheelR * 0.75), [fl, fr, bl, br] = drop, W = s.w * 0.92, L = s.mounts[2][2] - s.mounts[0][2];
  shell.rotation.set(-(fl + fr - bl - br) / 2 / L, 0, (fl + bl - fr - br) / 2 / W); shell.position.y = -(fl + fr + bl + br) / 4 - 0.08;
  const mound = (x, z, sx, sy, sz) => { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), snow); b.position.set(x, -s.H - sy * 0.25, z); b.scale.set(sx, sy, sz); b.rotation.y = r() * 6; b.receiveShadow = true; g.add(b); };
  if (plan.state === 'rolled') { shell.rotation.z += plan.roof ? Math.PI : plan.side * 1.5; shell.position.y = plan.roof ? s.h * 0.62 - s.H : s.w * 0.5 - s.H; mound(plan.side * s.w * 0.6, 0, 1.2, 0.5, s.l * 0.36); }
  else {
    if (plan.state === 'sunk') { shell.position.y -= 0.32; shell.rotation.x += 0.07 * plan.side; shell.rotation.z += 0.09; for (const k of [-0.3, 0.32]) mound(plan.side * s.w * 0.52, s.l * k, 1.1 + r() * 0.4, 0.95, s.l * 0.26); }
    else mound(plan.side * s.w * 0.55, s.l * (r() - 0.5) * 0.5, 0.9, 0.45, s.l * 0.28);
    if (plan.state !== 'burnt') { const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), snow); cap.scale.set(s.w * 0.4, 0.2, s.l * 0.2); cap.position.set(0, s.h - s.H - 0.07, s.l * 0.06); shell.add(cap); }
  }
  const lib = parts();
  for (const d of ['debris-door', 'debris-tire', 'debris-bumper']) { if (!lib?.[d] || r() < 0.4) continue; const p = lib[d].clone(true), a = r() * 6.283; p.scale.setScalar(s.scale[0]); p.position.set(Math.cos(a) * (s.w * 0.5 + 0.9), 0.1 - s.H, Math.sin(a) * (s.l * 0.5 + 0.5)); p.rotation.set(r() * 0.5 - 0.25, r() * 6, d === 'debris-tire' ? 1.4 : r() * 0.4); p.traverse(o => { if (o.isMesh) { o.material = scrap; } }); g.add(p); }
  g.add(shell);
  // everything without a texture shares one vertex-coloured material: a wreck costs two or three draw calls
  g.traverse(o => {
    if (!o.isMesh || o.material.vertexColors) return;
    const geo = o.geometry.clone(), n = geo.attributes.position.count, a = new Float32Array(n * 3), k = o.material.color;
    for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.geometry = geo; o.material = plain; o.castShadow = o.receiveShadow = true;
  });
  return bake(g);
}
