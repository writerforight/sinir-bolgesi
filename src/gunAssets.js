import * as THREE from 'three';
import { GLTFLoader } from './loaders/GLTFLoader.js';
import { clone as skClone } from './loaders/utils/SkeletonUtils.js';

// CC0 "Flat Guns West" models (Pichuliru). Loaded once; each call returns a dressed clone with
// the same userData contract as weaponModels.js: muzzle, sightHeight, sightZ (+ scope for the rifle).
const FILES = { rifle: 'rifle', shotgun: 'shotgun', pistol: 'pistol', assault: 'assault' };
let cache = null;

export function loadGuns() {
  if (cache) return cache;
  const L = new GLTFLoader();
  cache = Promise.all(Object.entries(FILES).map(([id, f]) => L.loadAsync(`./assets/guns/${f}.glb`).then(g => [id, g.scene]).catch(() => [id, null])))
    .then(list => Object.fromEntries(list.filter(([, s]) => s)));
  return cache;
}

export function makeGun(lib, id, firstPerson) {
  const src = lib?.[id];
  if (!src) return null;
  const g = new THREE.Group();
  const m = skClone(src);
  m.traverse(o => { if (o.isMesh) { o.castShadow = !firstPerson; o.receiveShadow = !firstPerson; o.frustumCulled = false; if (firstPerson) o.renderOrder = 10; } });
  g.add(m);
  const box = new THREE.Box3().setFromObject(m);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, (box.min.y + box.max.y) / 2 + 0.02, box.min.z); g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.sightHeight = box.max.y - 0.01;
  g.userData.sightZ = box.max.z * 0.4;
  g.userData.box = { zmin: box.min.z, zmax: box.max.z, ymin: box.min.y, ymax: box.max.y };   // used to shoulder it (player.js)
  if (id === 'rifle') g.userData.scope = true;
  if (firstPerson) {
    const mitt = new THREE.MeshStandardMaterial({ color: '#323a43', flatShading: true, roughness: 0.9 });
    const r = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), mitt); r.position.set(0.03, box.min.y + 0.02, box.max.z * 0.35); g.add(r);
    const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), mitt); l.position.set(-0.02, box.min.y + 0.04, box.min.z * 0.45); g.add(l);
    g.userData.handL = l;
  }
  return g;
}
