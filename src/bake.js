import * as THREE from 'three';
import { mergeGeometries } from './loaders/utils/BufferGeometryUtils.js';

// Static batching: merge all plain meshes under a group into one mesh per material.
// Dozens of small parts (fences, crates, walls) become a handful of draw calls.
// Skinned/instanced meshes, lights and anything marked userData.keep stay as they are.
// materials that look the same share a bucket even if they are separate objects
const sig = m => [m.type, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.vertexColors, m.transparent, m.opacity, m.map?.uuid, m.normalMap?.uuid, m.side, m.flatShading, m.blending, m.depthWrite].join('|');

export function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(), remove = [];
  group.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.userData.keep || !o.geometry?.attributes?.position) return;
    for (let p = o.parent; p && p !== group; p = p.parent) if (p.userData.keep) return;
    const m = o.material;
    if (Array.isArray(m)) return;
    const key = sig(m) + (o.castShadow ? 's' : '') + (o.receiveShadow ? 'r' : '');
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const keepCol = !!m.vertexColors;
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name) && !(keepCol && name === 'color')) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (keepCol && !g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    (buckets.get(key) || buckets.set(key, { m, cast: o.castShadow, recv: o.receiveShadow, list: [] }).get(key)).list.push(g);
    remove.push(o);
  });
  // lines (wire, barbed wire): strips → segments, one LineSegments per material
  const lineBuckets = new Map();
  group.traverse(o => {
    if (!o.isLine || o.userData.keep) return;
    const p = o.geometry.attributes.position; if (!p) return;
    const mtx = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), v = new THREE.Vector3(), out = [];
    const idx = o.geometry.index;
    const get = i => v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(mtx).toArray();
    const n = idx ? idx.count : p.count;
    if (o.isLineSegments) for (let i = 0; i < n; i++) out.push(...get(i));
    else for (let i = 0; i < n - 1; i++) out.push(...get(i), ...get(i + 1));
    const lk = sig(o.material);
    (lineBuckets.get(lk) || lineBuckets.set(lk, { m: o.material, pts: [] }).get(lk)).pts.push(...out);
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const { m, pts } of lineBuckets.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.LineSegments(g, m));
  }
  for (const { m, cast, recv, list } of buckets.values()) {
    const merged = list.length > 1 ? mergeGeometries(list, false) : list[0];
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = cast; mesh.receiveShadow = recv;
    group.add(mesh);
  }
  return group;
}
