import * as THREE from 'three';

// Imprints in the snow: tyre ruts, boot prints and (via game.tracks.add) animal tracks.
// One InstancedMesh ring buffer; old marks slowly fill back in with snow.
const MAX = 2400;
const FADE_TIME = 150;           // seconds until a mark is gone
const SNOW = new THREE.Color('#eef2f8');
const KINDS = {
  tyre: { w: 0.36, l: 0.62, color: new THREE.Color('#aab8c9') },
  boot: { w: 0.16, l: 0.3, color: new THREE.Color('#b6c3d3') },
  hoof: { w: 0.11, l: 0.15, color: new THREE.Color('#b0bdcd') },
  paw: { w: 0.12, l: 0.13, color: new THREE.Color('#b0bdcd') },
};

let mesh, born, base, head = 0;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();

export function init(game) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  m4.makeScale(0, 0, 0);
  for (let i = 0; i < MAX; i++) { mesh.setMatrixAt(i, m4); mesh.setColorAt(i, SNOW); }
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  game.scene.add(mesh);
  born = new Float32Array(MAX).fill(-1e9);
  base = Array.from({ length: MAX }, () => new THREE.Color());

  game.tracks = {
    // x, z: world position; yaw: heading (radians, 0 = -z); kind: tyre | boot | hoof | paw
    add(x, z, yaw, kind = 'boot', scale = 1, len = 0) {
      const k = KINDS[kind] || KINDS.boot;
      const w = game.world;
      w.normalAt(x, z, n);
      p.set(x, w.heightAt(x, z) + 0.03, z);
      q.setFromUnitVectors(up, n);
      qy.setFromAxisAngle(up, yaw);
      q.multiply(qy);
      s.set(k.w * scale, 1, Math.max(k.l * scale, len));
      m4.compose(p, q, s);
      mesh.setMatrixAt(head, m4);
      base[head].copy(k.color);
      mesh.setColorAt(head, k.color);
      born[head] = game.time;
      head = (head + 1) % MAX;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };

  // boot prints alternate left/right of the walking line
  let foot = 1;
  game.events.on('step', e => {
    const pl = game.player, yaw = pl.model.rotation.y;
    foot = -foot;
    const ox = Math.cos(yaw) * 0.13 * foot, oz = -Math.sin(yaw) * 0.13 * foot;
    game.tracks.add(e.pos.x + ox, e.pos.z + oz, yaw, 'boot');
  });
}

const last = [];
let fadeAcc = 0;
export function update(game, dt) {
  const v = game.vehicle;
  if (!game.started || !v) return;
  const yaw = new THREE.Euler().setFromQuaternion(v.body.quaternion, 'YXZ').y;
  v.wheels.forEach((w, i) => {
    if (!w.onGround) { last[i] = null; return; }
    const lp = last[i];
    if (!lp) { last[i] = w.worldPos.clone(); return; }
    const d = Math.hypot(w.worldPos.x - lp.x, w.worldPos.z - lp.z);
    if (d > 0.5) {
      const heading = Math.atan2(-(w.worldPos.x - lp.x), -(w.worldPos.z - lp.z));
      game.tracks.add((w.worldPos.x + lp.x) / 2, (w.worldPos.z + lp.z) / 2, d > 3 ? yaw : heading, 'tyre', 1, Math.min(d * 1.08, 1.2));
      lp.copy(w.worldPos);
    }
  });

  // snow slowly fills old marks back in (update colours a few times a second)
  fadeAcc += dt;
  if (fadeAcc < 0.5) return;
  fadeAcc = 0;
  const now = game.time, fill = 1 + (game.weather?.snow || 0) * 2;
  for (let i = 0; i < MAX; i++) {
    const age = (now - born[i]) * fill;
    if (age < 0 || age > FADE_TIME * 1.2) continue;
    const t = Math.min(1, age / FADE_TIME);
    c.copy(base[i]).lerp(SNOW, t * t);
    mesh.setColorAt(i, c);
  }
  mesh.instanceColor.needsUpdate = true;
}
