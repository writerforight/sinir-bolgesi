import * as THREE from 'three';

// Landmarks that help orientation: a radio mast at the relay cabin (blinking light),
// a half-buried wreck, broken fence lines and a hunting stand on a ridge.
let blink;

export function init(game) {
  const { scene, world } = game;
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.85, ...o });
  const solid = o => o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  const ground = (x, z) => world.heightAt(x, z);

  // --- radio mast: lattice of thin boxes, red/white bands ---
  const relay = [...world.cabins].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).find(c => Math.hypot(c.x, c.z) > 30) || world.cabins[0];
  const mast = new THREE.Group();
  const H = 26, red = M('#c23a2b'), white = M('#e9edf2'), steel = M('#59606a', { metalness: 0.5 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, H, 4), steel);
    leg.position.set(Math.cos(a) * 0.55, H / 2, Math.sin(a) * 0.55);
    mast.add(leg);
  }
  for (let y = 1.5; y < H; y += 2.2) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.25, 1.25), (Math.floor(y / 2.2) % 2) ? red : white);
    band.position.y = y;
    mast.add(band);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.05), steel);
    brace.position.y = y + 1.1; brace.rotation.y = Math.PI / 4;
    mast.add(brace);
  }
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 0.25, 10), white);
  dish.position.set(0.9, H * 0.7, 0); dish.rotation.z = Math.PI / 2.3;
  mast.add(dish);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshStandardMaterial({ color: '#ff3020', emissive: '#ff2010', emissiveIntensity: 2 }));
  lamp.position.y = H + 0.3;
  mast.add(lamp);
  // guy wires
  const wirePts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const wx = Math.cos(a) * 11, wz = Math.sin(a) * 11;
    wirePts.push(0, H * 0.8, 0, wx, 0.2, wz);
  }
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3)), new THREE.LineBasicMaterial({ color: '#3a3f46' }));
  mast.add(wires);
  const mx = relay.x - 7, mz = relay.z + 6;
  mast.position.set(mx, ground(mx, mz) - 0.3, mz);
  solid(mast);
  mast.userData.static = true; lamp.userData.keep = true;
  scene.add(mast);
  world.addCollider({ x: mx, z: mz, y: mast.position.y, r: 1.0 });
  blink = lamp.material;

  // --- half-buried wreck: old station wagon tipped into a drift ---
  const wreck = new THREE.Group();
  const rust = M('#7a4a33'), rust2 = M('#5c3a2a'), glassM = M('#2d3a47', { roughness: 0.3 }), snowM = M('#f1f5fa');
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 4.4), rust); body.position.y = 0.55; wreck.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.6, 2.6), rust2); cab.position.set(0, 1.15, 0.4); wreck.add(cab);
  const ws = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 0.05), glassM); ws.position.set(0, 1.15, -0.92); ws.rotation.x = -0.4; wreck.add(ws);
  const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 2.7), snowM); roofSnow.position.set(0, 1.55, 0.4); wreck.add(roofSnow);
  const drift = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), snowM);
  drift.scale.set(1.2, 0.45, 1.5); drift.position.set(0.9, 0, 1.2); wreck.add(drift);
  for (const [x, z] of [[-0.95, -1.4], [0.95, -1.4], [-0.95, 1.4]]) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.25, 8), M('#24262a'));
    wh.rotation.z = Math.PI / 2; wh.position.set(x, 0.3, z); wreck.add(wh);
  }
  const wx = 95, wz = 70;
  wreck.position.set(wx, ground(wx, wz) - 0.25, wz);
  wreck.rotation.set(0.05, 2.2, 0.18);
  solid(wreck);
  wreck.userData.static = true;
  scene.add(wreck);
  world.addCollider({ x: wx, z: wz, y: wreck.position.y, r: 2.4 });

  // --- broken fence lines (one InstancedMesh for posts, one for rails) ---
  const posts = [], rails = [];
  const fences = [[[20, 30], [70, 42]], [[-40, -40], [-12, -80]], [[130, 10], [160, 60]]];
  for (const [[x0, z0], [x1, z1]] of fences) {
    const n = Math.floor(Math.hypot(x1 - x0, z1 - z0) / 3);
    for (let i = 0; i <= n; i++) {
      if (Math.random() < 0.12) continue;               // gaps
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      posts.push([x, ground(x, z), z, (Math.random() - 0.5) * 0.25]);
      if (i < n && Math.random() > 0.2) {
        const t2 = (i + 0.5) / n, rx = x0 + (x1 - x0) * t2, rz = z0 + (z1 - z0) * t2;
        rails.push([rx, ground(rx, rz), rz, Math.atan2(x1 - x0, z1 - z0), (Math.random() - 0.5) * 0.3]);
      }
    }
  }
  const wood = M('#6b4c36');
  const postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 1.3, 0.16), wood, posts.length);
  const railMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.12, 3.1), wood, rails.length * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  posts.forEach(([x, y, z, tilt], i) => { m4.compose(p.set(x, y + 0.5, z), q.setFromEuler(e.set(tilt, 0, tilt * 0.5)), one); postMesh.setMatrixAt(i, m4); });
  rails.forEach(([x, y, z, yaw, sag], i) => {
    m4.compose(p.set(x, y + 0.55, z), q.setFromEuler(e.set(sag * 0.3, yaw, sag)), one); railMesh.setMatrixAt(i * 2, m4);
    m4.compose(p.set(x, y + 1.0, z), q.setFromEuler(e.set(0, yaw, 0)), one); railMesh.setMatrixAt(i * 2 + 1, m4);
  });
  for (const im of [postMesh, railMesh]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }

  // --- hunting stand on a ridge: four legs, platform, roof ---
  const stand = new THREE.Group();
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.2, 0.14), wood); l.position.set(x * 0.9, 2.1, z * 0.9); l.rotation.set(z * 0.06, 0, -x * 0.06); stand.add(l);
  }
  const plat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.15, 2.2), wood); plat.position.y = 4.2; stand.add(plat);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 0.1), wood); rail.position.set(0, 4.6, -1.05); stand.add(rail);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 0.9, 4), snowM); roof.position.y = 6.0; roof.rotation.y = Math.PI / 4; stand.add(roof);
  const sx = -150, sz = -40;
  stand.position.set(sx, ground(sx, sz), sz);
  solid(stand);
  stand.userData.static = true;
  scene.add(stand);
  world.addCollider({ x: sx, z: sz, y: stand.position.y, r: 1.3 });

  world.landmarks = { mast: mast.position, wreck: wreck.position, stand: stand.position };
}

export function update(game) {
  if (blink) blink.emissiveIntensity = (game.time % 1.6) < 0.25 ? 4 : 0.2;
}
