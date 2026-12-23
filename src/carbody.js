import * as THREE from 'three';
import { GLTFLoader } from './loaders/GLTFLoader.js';
import { loadCars } from './carAssets.js';
import { bake } from './bake.js';
import { CARS } from './carspecs.js';

// Models for carspecs.js: buildArt(kind) gives the bodywork around the physics origin, buildWheel one wheel.
const TINTS = ['#c9ccd1', '#b9a68f', '#8fa3a8', '#a88f86', '#9aa38c', '#d6d0c2'];
let ready = null, lib = null, pickup = null;
export function loadBodies() {
  return ready ||= Promise.all([
    loadCars().then(l => { lib = l; }),
    new GLTFLoader().loadAsync('./assets/models/pickup-truck-cc0.glb').then(({ scene }) => {
      scene.traverse(o => { if (o.isMesh) { cutOutWheels(o.geometry); if (o.material) { o.material.roughness = 0.72; o.material.metalness = 0.12; } } });
      pickup = scene;
    }).catch(e => console.error('Pickup GLB could not load:', e)),
  ]);
}

const snow = new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 0.95, flatShading: true });
export function buildArt(kind, tint = 0) {
  const s = CARS[kind], art = new THREE.Group();
  if (kind === 'pickup') {
    if (!pickup) return null;
    const m = pickup.clone(true); art.add(m); art.rotation.y = Math.PI; art.scale.setScalar(2.35);
    m.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
  } else {
    const src = lib?.[s.model]; if (!src) return null;
    const m = src.clone(true), drop = [];
    m.traverse(o => { if (/^wheel-(front|back)-/.test(o.name)) drop.push(o); });
    for (const o of drop) o.parent.remove(o);
    const inner = new THREE.Group(); inner.add(m); inner.scale.set(...s.scale); inner.rotation.y = Math.PI; inner.position.y = -s.H;
    const mats = new Map();
    m.traverse(o => { if (o.isMesh) { let k = mats.get(o.material); if (!k) { k = o.material.clone(); k.color.set(TINTS[tint % TINTS.length]); k.roughness = 0.7; k.metalness = 0.15; mats.set(o.material, k); } o.material = k; } });
    art.add(inner); bake(art); splitForCab(art, s);
  }
  art.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return art;
}

// From the driver's seat the closed, opaque model would block the view: show only the bonnet there.
// cabin.js switches between userData.shell and userData.hood.
function splitForCab(art, s) {
  const eyeY = s.cab.y + 0.64 * s.cab.s, eyeZ = s.cab.z, shell = art.children.filter(o => o.isMesh), hood = [];
  for (const o of shell) {
    const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count, keep = [];
    for (let i = 0; i < n; i += 3) {
      const t = [0, 1, 2].map(k => idx ? idx.getX(i + k) : i + k);
      if (t.every(k => p.getY(k) < eyeY - 0.3 && p.getZ(k) < eyeZ - 0.75)) keep.push(...t);
    }
    if (!keep.length) continue;
    const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(o.geometry.attributes)) g.setAttribute(k, a); g.setIndex(keep);
    const m = new THREE.Mesh(g, o.material); m.visible = false; art.add(m); hood.push(m);
  }
  Object.assign(art.userData, { shell, hood });
}

const wheelMat = { tyre: new THREE.MeshStandardMaterial({ color: '#1e2024', flatShading: true, roughness: 0.95 }), hub: new THREE.MeshStandardMaterial({ color: '#b8bcc2', flatShading: true, metalness: 0.6, roughness: 0.4 }), block: new THREE.MeshStandardMaterial({ color: '#2c2f34', flatShading: true }), bolt: new THREE.MeshStandardMaterial({ color: '#555a60' }) };
export function buildWheel(s, leftSide) {
  const g = new THREE.Group(), R = s.wheelR, W = s.wheelW;
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(R, R, W, 14), wheelMat.tyre).rotation.z = Math.PI / 2;
  add(new THREE.CylinderGeometry(R * 0.57, R * 0.57, W + 0.02, 6), wheelMat.hub).rotation.z = Math.PI / 2;
  for (let i = 0; i < 12; i++) {                       // tread blocks make the spin readable
    const a = i / 12 * Math.PI * 2, b = add(new THREE.BoxGeometry(W + 0.02, R * 0.2, R * 0.34), wheelMat.block);
    b.position.set(0, Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95); b.rotation.x = -a;
  }
  add(new THREE.BoxGeometry(0.05, 0.08, 0.08), wheelMat.bolt).position.set((leftSide ? -1 : 1) * (W / 2 + 0.02), R * 0.3, 0);
  return bake(g);
}

// a parked vehicle: bodywork, still wheels, a cap of snow on the roof
export function buildParked(kind, tint) {
  const s = CARS[kind], g = new THREE.Group(), art = buildArt(kind, tint);
  if (!art) return null;
  g.add(art);
  const wheels = new THREE.Group();
  for (const [x, y, z] of s.mounts) { const w = buildWheel(s, x < 0); w.position.set(x, s.wheelR - s.H, z); wheels.add(w); }
  g.add(bake(wheels));
  if (kind !== 'pickup') { const cap = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.68, 0.1, s.l * 0.36), snow); cap.position.set(0, s.h - s.H + 0.02, s.l * 0.06); cap.castShadow = true; g.add(cap); }
  return g;
}

// Remove the tyre/rim triangles from the merged pickup mesh (source units, before scaling).
function cutOutWheels(geo) {
  const centres = [-0.517, 0.608], R = 0.19, X = 0.29, YC = -0.24;
  const pos = geo.attributes.position, a = geo.index?.array, keep = [];
  if (!a) return;
  for (let t = 0; t < a.length; t += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += pos.getX(a[t + k]) / 3; cy += pos.getY(a[t + k]) / 3; cz += pos.getZ(a[t + k]) / 3; }
    if (!(Math.abs(cx) > X && centres.some(zc => Math.hypot(cy - YC, cz - zc) < R))) keep.push(a[t], a[t + 1], a[t + 2]);
  }
  geo.setIndex(keep);
}

const _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
// standing pose on the slope
export function pose(w, c, s, pos, quat) {
  pos.set(c.x, w.heightAt(c.x, c.z) + s.H, c.z);
  w.normalAt(c.x, c.z, _n);
  quat.setFromUnitVectors(_up, _n).multiply(_q.setFromAxisAngle(_up, c.yaw));
  pos.addScaledVector(_n, s.H * (1 - _n.y));
}
// a car is solid as a row of circles along its length
export function carColliders(w, c, s) {
  const r = s.half.x, n = Math.max(2, Math.ceil(s.l / (r * 1.6))), out = [];
  for (let i = 0; i < n; i++) { const k = (i / (n - 1) * 2 - 1) * (s.half.z - r); out.push(w.addCollider({ x: c.x + Math.sin(c.yaw) * k, z: c.z + Math.cos(c.yaw) * k, y: w.heightAt(c.x, c.z), r, rock: true, car: true })); }
  return out;
}
export const parts = () => lib;
