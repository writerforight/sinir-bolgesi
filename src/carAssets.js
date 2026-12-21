import * as THREE from 'three';
import { GLTFLoader } from './loaders/GLTFLoader.js';

// Kenney "Car Kit" (CC0) dressed for a dead winter valley: real-world scale, dulled paint,
// a snow cap on the roof, spinning wheels; wrecks are tilted, rusted and surrounded by debris.
const KINDS = { sedan: ['sedan', 4.4], van: ['van', 5.0], suv: ['suv', 4.7], truck: ['truck', 6.5], delivery: ['delivery', 5.8], ambulance: ['ambulance', 5.6], firetruck: ['firetruck', 8.5] };
let cache = null;

export function loadCars() {
  if (cache) return cache;
  const L = new GLTFLoader();
  const files = [...new Set([...Object.values(KINDS).map(k => k[0]), 'debris-door', 'debris-tire', 'debris-bumper'])];
  cache = Promise.all(files.map(f => L.loadAsync(`./assets/cars/${f}.glb`).then(g => [f, g.scene]).catch(() => [f, null]))).then(l => Object.fromEntries(l.filter(([, s]) => s)));
  return cache;
}

const snowMat = new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 0.95, flatShading: true });
export function makeCar(lib, kind, { wreck = false, tint = null } = {}) {
  const def = KINDS[kind] || KINDS.sedan, src = lib?.[def[0]];
  if (!src) return null;
  const car = src.clone(true);
  const box = new THREE.Box3().setFromObject(car), size = box.getSize(new THREE.Vector3());
  const s = def[1] / Math.max(size.x, size.z);
  const root = new THREE.Group();
  car.scale.setScalar(s);
  // Kenney models face +Z; the game faces -Z
  car.rotation.y = Math.PI;
  car.position.y = -box.min.y * s;
  root.add(car);
  car.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.material = o.material.clone();
    o.material.color.set(wreck ? '#6e5a4c' : (tint || '#a7a9ad'));     // dulled / rusted
    o.material.roughness = 0.85; o.material.metalness = wreck ? 0.05 : 0.15;
  });
  // snow on the roof (top of the bounding box)
  const cap = new THREE.Mesh(new THREE.BoxGeometry(size.x * s * 0.72, 0.12, size.z * s * 0.45), snowMat);
  cap.position.y = size.y * s + 0.02; cap.castShadow = true; root.add(cap);
  root.userData.wheels = [];
  car.traverse(o => { if (/wheel/i.test(o.name)) root.userData.wheels.push(o); });
  if (wreck) {
    car.rotation.z = 0.12 + Math.random() * 0.2; car.rotation.x = (Math.random() - 0.5) * 0.15; car.position.y -= 0.25;
    for (const w of root.userData.wheels) if (Math.random() < 0.5) w.visible = false;     // missing wheels
    const drift = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), snowMat);
    drift.scale.set(1.3, 0.5, 1.6); drift.position.set(0.9, 0, 0.6); root.add(drift);
    for (const d of ['debris-door', 'debris-tire', 'debris-bumper']) {
      if (!lib[d] || Math.random() < 0.3) continue;
      const p = lib[d].clone(true); p.scale.setScalar(s); p.position.set((Math.random() - 0.5) * 6, 0.05, (Math.random() - 0.5) * 6); p.rotation.set(Math.random(), Math.random() * 6, Math.random());
      p.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.set('#5e4c40'); o.castShadow = true; } });
      root.add(p);
    }
  }
  root.userData.length = def[1];
  return root;
}
