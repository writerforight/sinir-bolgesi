import * as THREE from 'three';

// ---------- noise ----------
function hash(x, z) {
  let h = (x * 374761393 + z * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, oct = 5) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(x * f, z * f); f *= 2.03; amp *= 0.5; }
  return s;
}
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

export const SIZE = 640;      // world is SIZE x SIZE metres, centred on the origin
const SEG = 176;

// Analytic height so physics and mesh agree.
// Frozen lake: a flat sheet of ice in a shallow bowl.
export const LAKE = { x: -80, z: 70, r: 38 };
function heightBase(x, z) {
  const n = fbm(x * 0.006 + 11, z * 0.006 + 7);
  const hills = (n - 0.45) * 46;
  const detail = (fbm(x * 0.03, z * 0.03, 3) - 0.5) * 3.2;
  const r = Math.hypot(x, z);
  const edge = Math.max(0, r - SIZE * 0.36) / (SIZE * 0.14);         // mountains toward the rim
  const ridge = Math.pow(Math.min(edge, 1.6), 2) * 55 * (0.6 + fbm(x * 0.012, z * 0.012, 3));
  const flat = Math.max(0, 1 - r / 60);                               // calm spawn valley
  return (hills + detail) * (1 - flat * 0.85) + ridge;
}
LAKE.level = heightBase(LAKE.x, LAKE.z) - 2.2;
function heightRaw(x, z) {
  const h = heightBase(x, z);
  const d = Math.hypot(x - LAKE.x, z - LAKE.z) / LAKE.r;
  if (d >= 1.6) return h;
  const t = THREE.MathUtils.smoothstep(d, 0.92, 1.6);   // 0 on the ice, 1 beyond the bank
  return LAKE.level - 0.6 * (1 - t) + (h - LAKE.level + 0.6) * t;
}

export function init(game) {
  const { scene } = game;

  // ---------- sky, fog, light ----------
  const skyTop = new THREE.Color('#9fb4cc'), skyLow = new THREE.Color('#dfe6ee');
  scene.background = skyLow.clone();
  scene.fog = new THREE.Fog(skyLow, 60, 420);

  const skyGeo = new THREE.SphereGeometry(800, 24, 12);
  const skyCol = [];
  const pos = skyGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / 500, 0, 1);
    const c = skyLow.clone().lerp(skyTop, Math.pow(t, 0.6));
    skyCol.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCol, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight('#dfe9ff', '#7d8796', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.1);
  sun.position.set(60, 90, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // ---------- terrain ----------
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightRaw(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const tg = geo.toNonIndexed();           // flat shading with per-face colors
  tg.computeVertexNormals();
  const tp = tg.attributes.position, tn = tg.attributes.normal;
  const cols = new Float32Array(tp.count * 3);
  const snow = new THREE.Color('#f3f6fb'), snowShade = new THREE.Color('#d6e0ec'), rock = new THREE.Color('#6f7479'), rockDark = new THREE.Color('#55595e');
  const c = new THREE.Color();
  for (let i = 0; i < tp.count; i += 3) {
    const ny = tn.getY(i);
    const x = tp.getX(i), z = tp.getZ(i);
    const n = vnoise(x * 0.15, z * 0.15);
    if (ny < 0.78) c.copy(rock).lerp(rockDark, n);
    else c.copy(snow).lerp(snowShade, n * 0.6 + (1 - ny) * 1.5);
    for (let k = 0; k < 3; k++) { cols[(i + k) * 3] = c.r; cols[(i + k) * 3 + 1] = c.g; cols[(i + k) * 3 + 2] = c.b; }
  }
  tg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ice sheet with a few crack lines
  const ice = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r * 1.02, 40), new THREE.MeshStandardMaterial({ color: '#b9d9ec', roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.93 }));
  ice.rotation.x = -Math.PI / 2;
  ice.position.set(LAKE.x, LAKE.level + 0.02, LAKE.z);
  ice.receiveShadow = true;
  scene.add(ice);
  const crackPts = [];
  const cr = rng(91);
  for (let k = 0; k < 14; k++) {
    let a = cr() * 6.28, rr = cr() * LAKE.r * 0.7, x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr;
    let dir = cr() * 6.28;
    for (let j = 0; j < 6; j++) {
      const nx = x + Math.cos(dir) * 3.5, nz = z + Math.sin(dir) * 3.5;
      if (Math.hypot(nx - LAKE.x, nz - LAKE.z) > LAKE.r * 0.95) break;
      crackPts.push(x, LAKE.level + 0.05, z, nx, LAKE.level + 0.05, nz);
      x = nx; z = nz; dir += (cr() - 0.5) * 1.2;
    }
  }
  const crackGeo = new THREE.BufferGeometry();
  crackGeo.setAttribute('position', new THREE.Float32BufferAttribute(crackPts, 3));
  scene.add(new THREE.LineSegments(crackGeo, new THREE.LineBasicMaterial({ color: '#eaf6ff', transparent: true, opacity: 0.7 })));
  const onIce = (x, z) => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r;

  // Mesh-exact height (barycentric on the PlaneGeometry triangles) so wheels sit on the visible surface.
  const step = SIZE / SEG;
  function vert(ix, iz) { return p.getY(iz * (SEG + 1) + ix); }
  function heightAt(x, z) {
    const fx = THREE.MathUtils.clamp((x + SIZE / 2) / step, 0, SEG - 1e-4);
    const fz = THREE.MathUtils.clamp((z + SIZE / 2) / step, 0, SEG - 1e-4);
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const u = fx - ix, v = fz - iz;
    const h00 = vert(ix, iz), h10 = vert(ix + 1, iz), h01 = vert(ix, iz + 1), h11 = vert(ix + 1, iz + 1);
    // PlaneGeometry splits each quad along the (ix,iz+1)-(ix+1,iz) diagonal
    if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }
  const _n = new THREE.Vector3();
  function normalAt(x, z, out = _n) {
    const e = 0.8;
    out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e));
    return out.normalize();
  }

  // ---------- trees (instanced) ----------
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.6, 6); trunkGeo.translate(0, 0.8, 0);
  const foliage = mergeCones([
    { r: 1.9, h: 2.6, y: 1.2 }, { r: 1.45, h: 2.2, y: 2.6 }, { r: 0.95, h: 1.8, y: 3.9 }, { r: 0.5, h: 1.2, y: 5.0 },
  ]);
  const rand = rng(1337);
  const trees = [];
  const MAXT = 1400;
  for (let tries = 0; trees.length < MAXT && tries < 20000; tries++) {
    const x = (rand() - 0.5) * SIZE * 0.92, z = (rand() - 0.5) * SIZE * 0.92;
    const r = Math.hypot(x, z);
    if (r < 22 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.15) continue;
    const forest = fbm(x * 0.012 + 40, z * 0.012 - 9, 3);
    if (forest < 0.47 && rand() > 0.06) continue;
    if (normalAt(x, z).y < 0.82) continue;
    trees.push({ x, z, y: heightAt(x, z), s: 0.75 + rand() * 0.75, rot: rand() * 6.28, r: 0.6 });
  }
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#5a3f2e', flatShading: true }), trees.length);
  const leafMesh = new THREE.InstancedMesh(foliage, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }), trees.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  trees.forEach((t, i) => {
    q.setFromAxisAngle(v.set(0, 1, 0), t.rot);
    s.setScalar(t.s);
    m.compose(v.set(t.x, t.y - 0.2, t.z), q, s);
    trunkMesh.setMatrixAt(i, m); leafMesh.setMatrixAt(i, m);
    t.r = 0.45 * t.s;
  });
  for (const im of [trunkMesh, leafMesh]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }

  // ---------- dead trees and snowy bushes for variety ----------
  {
    const deadGeo = mergeSimple(buildDeadTree());
    const dead = [];
    for (let tries = 0; dead.length < 160 && tries < 4000; tries++) {
      const x = (rand() - 0.5) * SIZE * 0.9, z = (rand() - 0.5) * SIZE * 0.9;
      if (Math.hypot(x, z) < 30 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.1 || normalAt(x, z).y < 0.85) continue;
      dead.push({ x, z, y: heightAt(x, z), s: 0.8 + rand() * 0.7, rot: rand() * 6.28, lean: (rand() - 0.5) * 0.25 });
    }
    const deadMesh = new THREE.InstancedMesh(deadGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }), dead.length);
    dead.forEach((t, i) => {
      q.setFromEuler(new THREE.Euler(t.lean, t.rot, t.lean * 0.5));
      m.compose(v.set(t.x, t.y - 0.1, t.z), q, s.setScalar(t.s));
      deadMesh.setMatrixAt(i, m);
      trees.push({ x: t.x, z: t.z, y: t.y, r: 0.3 * t.s });
    });
    deadMesh.castShadow = deadMesh.receiveShadow = true;
    scene.add(deadMesh);

    const bushGeo = new THREE.IcosahedronGeometry(1, 0);
    const bc = [];
    const leaf = new THREE.Color('#3a5d49'), white = new THREE.Color('#eef3f8');
    const nb = bushGeo.toNonIndexed(); const np = nb.attributes.position;
    for (let i = 0; i < np.count; i += 3) {
      const cy = (np.getY(i) + np.getY(i + 1) + np.getY(i + 2)) / 3;
      const cc = cy > 0.15 ? white : leaf;
      for (let k = 0; k < 3; k++) bc.push(cc.r, cc.g, cc.b);
    }
    nb.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
    nb.computeVertexNormals();
    const bushes = [];
    for (let tries = 0; bushes.length < 420 && tries < 6000; tries++) {
      const x = (rand() - 0.5) * SIZE * 0.9, z = (rand() - 0.5) * SIZE * 0.9;
      if (Math.hypot(x, z) < 14 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r || normalAt(x, z).y < 0.85) continue;
      if (fbm(x * 0.012 + 40, z * 0.012 - 9, 3) < 0.42 && rand() > 0.3) continue;   // mostly at forest edges
      bushes.push({ x, z, y: heightAt(x, z), s: 0.35 + rand() * 0.55, rot: rand() * 6.28 });
    }
    const bushMesh = new THREE.InstancedMesh(nb, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }), bushes.length);
    bushes.forEach((b, i) => {
      q.setFromEuler(new THREE.Euler(0, b.rot, 0));
      m.compose(v.set(b.x, b.y + b.s * 0.35, b.z), q, s.set(b.s * 1.3, b.s * 0.8, b.s * 1.2));
      bushMesh.setMatrixAt(i, m);
    });
    bushMesh.castShadow = true; bushMesh.receiveShadow = true;
    scene.add(bushMesh);
  }

  // ---------- rocks ----------
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) rp.setXYZ(i, rp.getX(i) * (0.8 + hash(i, 3) * 0.5), rp.getY(i) * (0.6 + hash(i, 5) * 0.4), rp.getZ(i) * (0.8 + hash(i, 7) * 0.5));
  rockGeo.computeVertexNormals();
  const rocks = [];
  for (let i = 0; i < 220; i++) {
    const x = (rand() - 0.5) * SIZE * 0.9, z = (rand() - 0.5) * SIZE * 0.9;
    if (Math.hypot(x, z) < 25 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r) continue;
    rocks.push({ x, z, y: heightAt(x, z), s: 0.5 + rand() * rand() * 3.2, rot: rand() * 6.28 });
  }
  const rockMesh = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: '#80858b', flatShading: true, roughness: 1 }), rocks.length);
  rocks.forEach((r, i) => {
    q.setFromEuler(new THREE.Euler(r.rot * 0.3, r.rot, 0));
    m.compose(v.set(r.x, r.y + r.s * 0.15, r.z), q, s.setScalar(r.s));
    rockMesh.setMatrixAt(i, m);
    if (r.s > 1.2) trees.push({ x: r.x, z: r.z, y: r.y, r: r.s * 0.85, rock: true });
  });
  rockMesh.castShadow = rockMesh.receiveShadow = true;
  scene.add(rockMesh);

  // ---------- a few abandoned cabins ----------
  const cabins = [];
  const cabinSpots = [[38, -30], [-120, 85], [150, 140], [-60, -170], [210, -60]];
  for (const [x, z] of cabinSpots) {
    const cab = makeCabin();
    const y = Math.min(heightAt(x - 3, z - 3), heightAt(x + 3, z + 3), heightAt(x - 3, z + 3), heightAt(x + 3, z - 3));
    cab.position.set(x, y, z);
    cab.rotation.y = hash(x, z) * 6.28;
    scene.add(cab);
    cabins.push({ x, z, y, obj: cab });
    trees.push({ x, z, y, r: 3.6, cabin: true });
  }

  // spatial grid for colliders
  const CELL = 16;
  const grid = new Map();
  for (const t of trees) {
    const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
    (grid.get(k) || grid.set(k, []).get(k)).push(t);
  }
  function addCollider(t) {
    trees.push(t);
    const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
    (grid.get(k) || grid.set(k, []).get(k)).push(t);
  }
  function collidersNear(x, z) {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get(`${gx + i},${gz + j}`); if (a) out.push(...a); }
    return out;
  }

  game.world = { sky, size: SIZE, lake: LAKE, onIce, addCollider, heightAt, normalAt, trees, cabins, collidersNear, sun, hemi, terrain, fbm, vnoise };
}

export function update(game) {
  // keep the shadow camera centred on the action
  const w = game.world, tgt = game.vehicle?.body.position;
  if (!tgt) return;
  // weather.js may steer the sun with game.weather.sunDir (unit vector toward the sun)
  const sd = game.weather?.sunDir;
  if (sd) w.sun.position.set(tgt.x + sd.x * 120, tgt.y + Math.max(8, sd.y * 120), tgt.z + sd.z * 120);
  else w.sun.position.set(tgt.x + 60, tgt.y + 90, tgt.z + 40);
  w.sky.position.copy(game.camera.position);
  w.sun.target.position.copy(tgt);
}

function buildDeadTree() {
  // grey-brown trunk with a few bare branches, snow on top of the branches
  const parts = [];
  const bark = new THREE.Color('#6d6259'), barkD = new THREE.Color('#544a42'), snowC = new THREE.Color('#eef3f8');
  const trunk = new THREE.CylinderGeometry(0.12, 0.26, 5.5, 5); trunk.translate(0, 2.75, 0);
  parts.push([trunk, bark]);
  const br = [[1.8, 0.7, 1.6, 0.9], [2.6, -0.8, 1.3, 2.4], [3.4, 0.9, 1.1, 4.1], [4.2, -0.6, 0.9, 5.3], [3.0, 0.5, 0.8, 1.2]];
  for (const [y, tilt, len, rot] of br) {
    const b = new THREE.CylinderGeometry(0.03, 0.07, len, 4);
    b.translate(0, len / 2, 0);
    b.rotateZ(tilt); b.rotateY(rot); b.translate(0, y, 0);
    parts.push([b, barkD]);
  }
  const cap = new THREE.ConeGeometry(0.14, 0.3, 5); cap.translate(0, 5.6, 0);
  parts.push([cap, snowC]);
  return parts;
}

function mergeSimple(parts) {
  const pos = [], col = [];
  for (const [g0, c] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); col.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

function mergeCones(layers) {
  const pos = [], col = [];
  const green = new THREE.Color('#2f5a45'), green2 = new THREE.Color('#3b6b50'), snowC = new THREE.Color('#eef3f8');
  for (const L of layers) {
    const g = new THREE.ConeGeometry(L.r, L.h, 7, 3).toNonIndexed();
    g.translate(0, L.y + L.h / 2, 0);
    g.computeVertexNormals();
    const a = g.attributes.position, nn = g.attributes.normal;
    for (let i = 0; i < a.count; i += 3) {
      // faces pointing up-ish get snow on them
      // the upper third of each layer carries a snow cap, plus the odd drift lower down
      const cy = (a.getY(i) + a.getY(i + 1) + a.getY(i + 2)) / 3;
      const rel = (cy - L.y) / L.h;
      const cc = rel > 0.56 || (rel > 0.25 && hash(i, L.y * 10 | 0) > 0.7) ? snowC : (i / 3) % 2 ? green : green2;
      for (let k = 0; k < 3; k++) { pos.push(a.getX(i + k), a.getY(i + k), a.getZ(i + k)); col.push(cc.r, cc.g, cc.b); }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

function makeCabin() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4a35', flatShading: true });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#4c3426', flatShading: true });
  const snowM = new THREE.MeshStandardMaterial({ color: '#f1f5fa', flatShading: true });
  const walls = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 5), wood);
  walls.position.y = 1.5;
  g.add(walls);
  for (let i = 0; i < 6; i++) { // log lines
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 6.3, 5), woodDark);
    log.rotation.z = Math.PI / 2; log.position.set(0, 0.25 + i * 0.5, 2.55);
    g.add(log);
  }
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 4.4, 2.2, 4, 1), snowM);
  roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.95); roof.position.y = 4.1;
  g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2, 0.1), woodDark);
  door.position.set(1.2, 1, 2.52);
  g.add(door);
  const win = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 0.1), new THREE.MeshStandardMaterial({ color: '#ffb35c', emissive: '#ff9a3c', emissiveIntensity: 0.6 }));
  win.position.set(-1.4, 1.7, 2.52);
  g.add(win);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2, 0.7), new THREE.MeshStandardMaterial({ color: '#7b7f86', flatShading: true }));
  chimney.position.set(-1.8, 4.6, -0.8);
  g.add(chimney);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.chimneyTop = new THREE.Vector3(-1.8, 5.7, -0.8);
  return g;
}
