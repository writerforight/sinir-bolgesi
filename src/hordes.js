import * as THREE from 'three';
import { mergeGeometries } from './loaders/utils/BufferGeometryUtils.js';

// Distant hordes: crowds of dark silhouettes shambling across the far fields, half lost in the fog.
// They keep their distance (turn away when you come close) and you hear them before you see them.
const GROUPS = 4, PER = 14;

export function init(game) {
  const geo = silhouette();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#1d2125', roughness: 1, flatShading: true }), GROUPS * PER);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  game.scene.add(mesh);
  const groups = [];
  for (let g = 0; g < GROUPS; g++) {
    const members = [];
    for (let i = 0; i < PER; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 11;
      members.push({ ox: Math.cos(a) * r, oz: Math.sin(a) * r, ph: Math.random() * 6.28, s: 0.85 + Math.random() * 0.3, lag: Math.random() * 0.6, sway: 0, bob: 0, lean: 0 });
    }
    groups.push({ c: new THREE.Vector3(), heading: Math.random() * 6.28, members, placed: false, active: false });
  }
  game.hordes = { mesh, groups, soundT: 8 };
}

function place(game, g, from) {
  const w = game.world;
  for (let k = 0; k < 20; k++) {
    const a = Math.random() * 6.28, r = 150 + Math.random() * 110;
    const x = from.x + Math.cos(a) * r, z = from.z + Math.sin(a) * r;
    if (Math.abs(x) > w.size / 2 - 30 || Math.abs(z) > w.size / 2 - 30 || w.onIce(x, z)) continue;
    g.c.set(x, 0, z); g.heading = Math.atan2(from.x - x, from.z - z) + (Math.random() - 0.5) * 2.5;   // drifting roughly past you
    g.placed = true; return;
  }
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), sc = new THREE.Vector3(), p = new THREE.Vector3();
export function update(game, dt) {
  const H = game.hordes;
  if (!H || !game.started) return;
  const mode = game.settings?.zombies ?? 'night';
  const day = game.weather?.daylight ?? 1;
  const want = mode === 'off' ? 0 : day < 0.3 ? GROUPS : 2;   // more out there after dark
  const from = game.player?.onFoot ? game.player.position : game.vehicle.body.position;
  const w = game.world;
  let nearest = null, nd = 1e9;
  H.groups.forEach((g, gi) => {
    g.active = gi < want;
    if (!g.active) { for (let i = 0; i < PER; i++) { m4.makeScale(0, 0, 0); H.mesh.setMatrixAt(gi * PER + i, m4); } g.placed = false; return; }
    if (!g.placed) place(game, g, from);
    const d = Math.hypot(g.c.x - from.x, g.c.z - from.z);
    if (d < 90) g.heading = Math.atan2(g.c.x - from.x, g.c.z - from.z);   // they shy away from you
    else g.heading += (Math.random() - 0.5) * dt * 0.2;
    if (d > 330) place(game, g, from);
    g.c.x += Math.sin(g.heading) * 0.55 * dt; g.c.z += Math.cos(g.heading) * 0.55 * dt;
    if (d < nd) { nd = d; nearest = g; }
    // poses step at the chosen animation rate (whole crowd shares one gate)
    const adt = game.anim ? game.anim.gate(g, dt) : dt;
    g.members.forEach((m, i) => {
      if (adt) {
        m.ph += adt * (2.2 + m.lag);
        m.bob = Math.abs(Math.sin(m.ph)) * 0.08;
        m.sway = Math.sin(m.ph * 0.5) * 0.18;
        m.lean = 0.35 + Math.sin(m.ph * 0.31 + m.lag * 5) * 0.12;
      }
      const x = g.c.x + m.ox, z = g.c.z + m.oz;
      p.set(x, w.heightAt(x, z) + m.bob, z);
      e.set(-m.lean, g.heading + Math.PI + Math.sin(m.ph * 0.2) * 0.3, m.sway);
      q.setFromEuler(e);
      m4.compose(p, q, sc.setScalar(m.s));
      H.mesh.setMatrixAt(gi * PER + i, m4);
    });
  });
  H.mesh.instanceMatrix.needsUpdate = true;
  // their moaning carries a long way
  H.soundT -= dt;
  if (H.soundT <= 0 && nearest && nd < 320) {
    H.soundT = 12 + Math.random() * 14;
    game.events.emit('distantHorde', { pos: nearest.c.clone(), size: PER, dist: nd });
  }
}

// one merged low-poly figure: hunched torso, head, arms reaching forward, legs
function silhouette() {
  const parts = [];
  const torso = new THREE.CapsuleGeometry(0.24, 0.5, 2, 6); torso.translate(0, 1.15, 0); parts.push(torso);
  const head = new THREE.IcosahedronGeometry(0.17, 0); head.translate(0, 1.72, -0.06); parts.push(head);
  for (const s of [-1, 1]) {
    const arm = new THREE.CapsuleGeometry(0.06, 0.55, 2, 5); arm.rotateX(Math.PI / 2 - 0.2); arm.translate(s * 0.3, 1.3, -0.35); parts.push(arm);
    const leg = new THREE.CapsuleGeometry(0.08, 0.7, 2, 5); leg.rotateX(s * 0.15); leg.translate(s * 0.13, 0.45, 0); parts.push(leg);
  }
  const g = mergeGeometries(parts.map(x => x.toNonIndexed()));
  g.computeVertexNormals();
  return g;
}
