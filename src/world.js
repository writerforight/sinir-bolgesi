import * as THREE from 'three';
import { buildTreeGeometries } from './treeModels.js';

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

export const SIZE = 1280;     // world is SIZE x SIZE metres, centred on the origin (streamed in chunks)
const SEG = 352;              // 3.64 m grid
const CHUNKS = 8, CSEG = SEG / CHUNKS, CSIZE = SIZE / CHUNKS, LOAD_R = 2;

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

  const heightAtLate = (x, z) => heightAt(x, z);   // heightAt is a function declaration below (hoisted)
  // ---------- road: a winding packed-snow track that links camp, cabins and landmarks ----------
  const ROUTE = [[0, 0], [20, -16], [40, -22], [72, -8], [98, 40], [96, 78], [140, 128], [80, 156], [0, 128], [-60, 118], [-122, 112], [-160, 60], [-152, -30], [-110, -110], [-62, -158], [10, -130], [36, -60], [30, -24]];
  const curve = new THREE.CatmullRomCurve3(ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const roadPts = curve.getSpacedPoints(Math.round(curve.getLength() / 2));
  // smooth the road's own height so it rolls gently instead of copying every bump
  const rawH = roadPts.map(q => heightRaw(q.x, q.z));
  roadPts.forEach((q, i) => {
    let sum = 0, n = 0;
    for (let k = -10; k <= 10; k++) { sum += rawH[(i + k + rawH.length) % rawH.length]; n++; }
    q.y = sum / n;
  });
  const RC = 10, roadGrid = new Map();
  roadPts.forEach((q, i) => { const k = `${Math.floor(q.x / RC)},${Math.floor(q.z / RC)}`; (roadGrid.get(k) || roadGrid.set(k, []).get(k)).push(i); });
  function roadNear(x, z) {            // → { d, i } distance to the nearest road sample
    const gx = Math.floor(x / RC), gz = Math.floor(z / RC);
    let best = 1e9, bi = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const i of roadGrid.get(`${gx + a},${gz + b}`) || []) { const d = Math.hypot(roadPts[i].x - x, roadPts[i].z - z); if (d < best) { best = d; bi = i; } }
    }
    return { d: best, i: bi };
  }
  const onRoad = (x, z) => roadNear(x, z).d < 2.6;
  const cabinSpots = [[38, -30], [-120, 85], [150, 140], [-60, -170], [210, -60]];
  const stations = findStations(roadPts, cabinSpots);
  const padOf = (x, z) => stations.find(p => Math.hypot(x - p.x, z - p.z) < 19);

  // ---------- terrain: one height grid for the whole map, meshes built per chunk near the camera ----------
  const N1 = SEG + 1, H = new Float32Array(N1 * N1);
  for (let iz = 0; iz < N1; iz++) for (let ix = 0; ix < N1; ix++) {
    const x = -SIZE / 2 + ix * (SIZE / SEG), z = -SIZE / 2 + iz * (SIZE / SEG);
    let h = heightRaw(x, z);
    const pad = padOf(x, z);                              // filling stations stand on level ground
    if (pad) h = pad.y + (h - pad.y) * THREE.MathUtils.smoothstep(Math.hypot(x - pad.x, z - pad.z), 13, 19);
    const r = roadNear(x, z);
    if (r.i >= 0 && r.d < 9) h = h + (roadPts[r.i].y - 0.15 - h) * (1 - THREE.MathUtils.smoothstep(r.d, 3.5, 9));   // road bed
    H[iz * N1 + ix] = h;
  }
  const STEPG = SIZE / SEG;
  const NRM = new Float32Array(N1 * N1 * 3), COL = new Float32Array(N1 * N1 * 3);
  {
    const snow = new THREE.Color('#f4f7fc'), snowBlue = new THREE.Color('#dbe6f3'), snowWarm = new THREE.Color('#fbf8f2'), rock = new THREE.Color('#6f7479'), rockDark = new THREE.Color('#55595e');
    const c = new THREE.Color(), nv = new THREE.Vector3();
    const Hg = (ix, iz) => H[Math.min(SEG, Math.max(0, iz)) * N1 + Math.min(SEG, Math.max(0, ix))];
    for (let iz = 0; iz < N1; iz++) for (let ix = 0; ix < N1; ix++) {
      nv.set(Hg(ix - 1, iz) - Hg(ix + 1, iz), 2 * STEPG, Hg(ix, iz - 1) - Hg(ix, iz + 1)).normalize();
      const i = iz * N1 + ix; NRM[i * 3] = nv.x; NRM[i * 3 + 1] = nv.y; NRM[i * 3 + 2] = nv.z;
      const x = -SIZE / 2 + ix * STEPG, z = -SIZE / 2 + iz * STEPG, ny = nv.y;
      const n = vnoise(x * 0.11, z * 0.11), n2 = vnoise(x * 0.5 + 9, z * 0.5);
      if (ny < 0.74) c.copy(rock).lerp(rockDark, n);
      else {
        c.copy(snow).lerp(snowBlue, THREE.MathUtils.clamp(n * 0.55 + (1 - ny) * 2.2, 0, 1)).lerp(snowWarm, Math.max(0, n2 - 0.6));
        if (ny < 0.84) c.lerp(rock, (0.84 - ny) * 3);
      }
      COL[i * 3] = c.r; COL[i * 3 + 1] = c.g; COL[i * 3 + 2] = c.b;
    }
  }
  // ambientCG Snow006 (CC0) as a tiling detail layer on top of the painted vertex colours
  const texL = new THREE.TextureLoader();
  const tex = (f, srgb) => { const t = texL.load('./assets/tex/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0,
    map: tex('snow_color.jpg', true), normalMap: tex('snow_normal.jpg'), normalScale: new THREE.Vector2(0.45, 0.45) });   // matte, not icy
  // build a grid patch [ix0..ix0+n] x [iz0..iz0+n] with stride
  function patch(ix0, iz0, n, stride, drop = 0) {
    const cnt = (n + 1) * (n + 1), pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), col = new Float32Array(cnt * 3), idx = [];
    const uv = new Float32Array(cnt * 2);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const gx = ix0 + i * stride, gz = iz0 + j * stride, g = gz * N1 + gx, o = (j * (n + 1) + i) * 3;
      pos[o] = -SIZE / 2 + gx * STEPG; pos[o + 1] = H[g] - drop; pos[o + 2] = -SIZE / 2 + gz * STEPG;
      nor[o] = NRM[g * 3]; nor[o + 1] = NRM[g * 3 + 1]; nor[o + 2] = NRM[g * 3 + 2];
      col[o] = COL[g * 3]; col[o + 1] = COL[g * 3 + 1]; col[o + 2] = COL[g * 3 + 2];
      const u2 = (j * (n + 1) + i) * 2; uv[u2] = pos[o] / 6; uv[u2 + 1] = pos[o + 2] / 6;   // texture tiles every 6 m
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + (n + 1), d = a + 1, c2 = b + 1;
      idx.push(a, b, d, b, c2, d);                       // same diagonal as heightAt()
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
  // far landscape: one coarse mesh slightly lowered, so near chunks always draw on top of it
  const terrain = new THREE.Mesh(patch(0, 0, SEG / 4, 4, 1.2), terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);
  const chunks = new Map();                               // "cx,cz" → { mesh, veg: [] }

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

  // Grid-exact height (same triangles as the chunk meshes) so wheels sit on the visible surface.
  const step = SIZE / SEG;
  function vert(ix, iz) { return H[iz * N1 + ix]; }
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

  // road surface: a ribbon that hugs the ground, with tyre ruts painted into a small texture
  {
    const W = 2.4, pos = [], uv = [], idx = [];
    let along = 0;
    for (let i = 0; i <= roadPts.length; i++) {
      const q = roadPts[i % roadPts.length], qn = roadPts[(i + 1) % roadPts.length];
      const t = new THREE.Vector3(qn.x - q.x, 0, qn.z - q.z).normalize();
      const sx = -t.z, sz = t.x;
      for (const side of [-1, 1]) {
        const x = q.x + sx * W * side, z = q.z + sz * W * side;
        pos.push(x, 0, z); uv.push(side < 0 ? 0 : 1, along / 6);
      }
      if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      along += i < roadPts.length ? q.distanceTo(qn) : 0;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    rg.setIndex(idx);
    const rp = rg.attributes.position;
    for (let i = 0; i < rp.count; i++) rp.setY(i, heightAtLate(rp.getX(i), rp.getZ(i)) + 0.05);
    rg.computeVertexNormals();
    const road = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    road.receiveShadow = true;
    scene.add(road);
    // orange snow poles every ~24 m, alternating sides: they mark the road in a storm
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, 1.8, 5); poleGeo.translate(0, 0.9, 0);
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: '#ff7a2a', emissive: '#5a1d00', roughness: 0.5 }), Math.ceil(roadPts.length / 12));
    let pc = 0;
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < roadPts.length; i += 12) {
      const q = roadPts[i], qn = roadPts[(i + 1) % roadPts.length];
      if (Math.hypot(q.x, q.z) < 9) continue;                      // the truck starts here: no pole through its bonnet
      const t = new THREE.Vector3(qn.x - q.x, 0, qn.z - q.z).normalize(), side = (i / 12) % 2 ? 1 : -1;
      const x = q.x - t.z * 3.4 * side, z = q.z + t.x * 3.4 * side;
      m4.makeTranslation(x, heightAtLate(x, z) - 0.1, z);
      poles.setMatrixAt(pc++, m4);
    }
    poles.count = pc;
    poles.castShadow = true;
    scene.add(poles);
  }

  // ---------- vegetation: six tree types, placed once for the whole map, drawn per chunk ----------
  const TREE = buildTreeGeometries();
  // far LOD: a 2-cone low-poly tree (~40 triangles) with a snow cap, used beyond the nearest ring
  const LITE = (() => {
    const parts = [];
    const c1 = new THREE.ConeGeometry(1.8, 4.2, 6, 1); c1.translate(0, 3.0, 0);
    const c2 = new THREE.ConeGeometry(1.1, 2.6, 6, 1); c2.translate(0, 5.0, 0);
    const tr = new THREE.CylinderGeometry(0.2, 0.28, 1.4, 5); tr.translate(0, 0.7, 0);
    const out = [], col = [];
    for (const [g, c] of [[tr, [0.3, 0.22, 0.17]], [c1, [0.16, 0.3, 0.24]], [c2, [0.85, 0.89, 0.93]]]) {
      const n = g.toNonIndexed(); const p = n.attributes.position;
      for (let i = 0; i < p.count; i++) { out.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(...c); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals(); return g;
  })();
  const liteMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const vegMats = {};
  for (const k of Object.keys(TREE)) vegMats[k] = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  const rand = rng(1337);
  const trees = [];                                       // colliders (also rocks, cabins, …)
  const veg = [];                                         // { kind, x, y, z, s, rot, lean }
  const AREA = (SIZE / 640) ** 2;
  for (let tries = 0; veg.length < 2600 * AREA && tries < 30000 * AREA; tries++) {
    const x = (rand() - 0.5) * SIZE * 0.94, z = (rand() - 0.5) * SIZE * 0.94;
    if (Math.hypot(x, z) < 22 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.15 || roadNear(x, z).d < 7) continue;
    const forest = fbm(x * 0.012 + 40, z * 0.012 - 9, 3);
    const ny = normalAt(x, z).y;
    if (ny < 0.8) continue;
    let kind;
    const r = rand(), wet = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 2.2;
    if (forest > 0.47) kind = r < 0.62 ? 'spruce' : r < 0.8 ? 'pineTall' : r < 0.9 ? 'youngFir' : r < 0.96 ? 'deadPine' : 'birch';
    else if (rand() < 0.12) kind = wet || r < 0.3 ? 'birch' : r < 0.55 ? 'deadPine' : r < 0.8 ? 'snowBush' : 'youngFir';
    else continue;
    const s = kind === 'snowBush' ? 0.7 + rand() * 0.8 : 0.75 + rand() * 0.55;
    const y = heightAt(x, z);
    veg.push({ kind, x, y, z, s, rot: rand() * 6.28, lean: kind === 'deadPine' ? (rand() - 0.5) * 0.2 : (rand() - 0.5) * 0.04 });
    if (kind !== 'snowBush') trees.push({ x, z, y, r: (kind === 'pineTall' ? 0.35 : kind === 'birch' ? 0.22 : 0.42) * s });
  }
  const offPad = t => !stations.some(p => Math.hypot(t.x - p.x, t.z - p.z) < 15.5);
  for (const a of [veg, trees]) a.splice(0, a.length, ...a.filter(offPad));
  // bucket vegetation by chunk
  const vegByChunk = new Map();
  const chunkKey = (x, z) => `${Math.floor((x + SIZE / 2) / CSIZE)},${Math.floor((z + SIZE / 2) / CSIZE)}`;
  for (const t of veg) { const k = chunkKey(t.x, t.z); (vegByChunk.get(k) || vegByChunk.set(k, []).get(k)).push(t); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const e3 = new THREE.Euler();
  function buildVeg(key, lite) {
    const groups = {}, meshes = [];
    const list = vegByChunk.get(key) || [];
    if (lite) {
      // distant ring: 40% of the conifers as cheap trees, no shadows
      const keep = list.filter((t, i) => (t.kind === 'spruce' || t.kind === 'pineTall' || t.kind === 'youngFir') && i % 5 < 2);
      if (keep.length) {
        const im = new THREE.InstancedMesh(LITE, liteMat, keep.length);
        keep.forEach((t, i) => { q.setFromEuler(e3.set(0, t.rot, 0)); m.compose(v.set(t.x, t.y - 0.15, t.z), q, s.setScalar(t.s * (t.kind === 'pineTall' ? 1.6 : t.kind === 'youngFir' ? 0.5 : 1.05))); im.setMatrixAt(i, m); });
        im.computeBoundingSphere(); scene.add(im); meshes.push(im);
      }
      return meshes;
    }
    for (const t of list) (groups[t.kind] ||= []).push(t);
    for (const [kind, list] of Object.entries(groups)) {
      const im = new THREE.InstancedMesh(TREE[kind].geometry, vegMats[kind], list.length);
      list.forEach((t, i) => { q.setFromEuler(e3.set(t.lean, t.rot, t.lean * 0.5)); m.compose(v.set(t.x, t.y - 0.15, t.z), q, s.setScalar(t.s)); im.setMatrixAt(i, m); });
      im.castShadow = kind !== 'snowBush'; im.receiveShadow = true;
      im.computeBoundingSphere();
      scene.add(im); meshes.push(im);
    }
    return meshes;
  }
  function loadChunk(cx, cz, lite) {
    const key = `${cx},${cz}`;
    const have = chunks.get(key);
    if (have) {
      if (have.lite !== lite) { for (const im of have.veg) { scene.remove(im); im.dispose(); } have.veg = buildVeg(key, lite); have.lite = lite; }
      return;
    }
    const mesh = new THREE.Mesh(patch(cx * CSEG, cz * CSEG, CSEG, 1), terrainMat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    chunks.set(key, { mesh, veg: buildVeg(key, lite), lite });
  }
  function unloadChunk(key) {
    const c = chunks.get(key);
    scene.remove(c.mesh); c.mesh.geometry.dispose();
    for (const im of c.veg) { scene.remove(im); im.dispose(); }
    chunks.delete(key);
  }
  function streamChunks(pos) {
    const ccx = Math.floor((pos.x + SIZE / 2) / CSIZE), ccz = Math.floor((pos.z + SIZE / 2) / CSIZE);
    for (let dz = -LOAD_R; dz <= LOAD_R; dz++) for (let dx = -LOAD_R; dx <= LOAD_R; dx++) {
      const cx = ccx + dx, cz = ccz + dz;
      if (cx >= 0 && cz >= 0 && cx < CHUNKS && cz < CHUNKS) loadChunk(cx, cz, Math.max(Math.abs(dx), Math.abs(dz)) >= 2);
    }
    for (const key of [...chunks.keys()]) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - ccx) > LOAD_R || Math.abs(cz - ccz) > LOAD_R) unloadChunk(key);
    }
  }
  streamChunks(new THREE.Vector3(0, 0, 0));
  const rp0 = null;   // (old per-map tree meshes removed)

  // ---------- rocks ----------
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) rp.setXYZ(i, rp.getX(i) * (0.8 + hash(i, 3) * 0.5), rp.getY(i) * (0.6 + hash(i, 5) * 0.4), rp.getZ(i) * (0.8 + hash(i, 7) * 0.5));
  rockGeo.computeVertexNormals();
  const rocks = [];
  for (let i = 0; i < 220 * AREA; i++) {
    const x = (rand() - 0.5) * SIZE * 0.9, z = (rand() - 0.5) * SIZE * 0.9;
    if (Math.hypot(x, z) < 25 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r || roadNear(x, z).d < 5) continue;
    const rock = { x, z, y: heightAt(x, z), s: 0.5 + rand() * rand() * 3.2, rot: rand() * 6.28 };
    if (offPad(rock)) rocks.push(rock);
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
  for (const [x, z] of cabinSpots) {
    const cab = makeCabin();
    const y = Math.min(heightAt(x - 3, z - 3), heightAt(x + 3, z + 3), heightAt(x - 3, z + 3), heightAt(x + 3, z - 3));
    cab.position.set(x, y, z);
    cab.rotation.y = hash(x, z) * 6.28;
    cab.userData.static = true;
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
    return t;
  }
  function removeCollider(t) {
    for (const a of [trees, grid.get(`${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`)]) { const i = a ? a.indexOf(t) : -1; if (i >= 0) a.splice(i, 1); }
  }
  function collidersNear(x, z) {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get(`${gx + i},${gz + j}`); if (a) out.push(...a); }
    return out;
  }

  game.world = { stations, sky, streamChunks, chunks, road: { points: roadPts, onRoad, near: roadNear }, onRoad, size: SIZE, lake: LAKE, onIce, addCollider, removeCollider, heightAt, normalAt, trees, cabins, collidersNear, sun, hemi, terrain, fbm, vnoise };
}

export function update(game) {
  const w0 = game.world;
  const f = game.player?.onFoot ? game.player.position : game.vehicle?.body.position;
  if (f) w0.streamChunks(f);                    // build nearby chunks, release far ones
  // keep the shadow camera centred on the action
  const w = game.world, tgt = f;                // (it used to stay with the truck: no shadows once you walked away)
  if (!tgt) return;
  // weather.js may steer the sun with game.weather.sunDir (unit vector toward the sun)
  const sd = game.weather?.sunDir;
  if (sd) w.sun.position.set(tgt.x + sd.x * 120, tgt.y + Math.max(8, sd.y * 120), tgt.z + sd.z * 120);
  else w.sun.position.set(tgt.x + 60, tgt.y + 90, tgt.z + 40);
  w.sky.position.copy(game.camera.position);
  w.sun.target.position.copy(tgt);
}

// Two filling stations beside the road, far apart, where the ground is flattest and nothing else stands.
// z axis of a station (yaw) points at the road.
function findStations(pts, cabins) {
  const keep = [[0, 0, 60], [95, 70, 34], [-150, -40, 34], [LAKE.x, LAKE.z, LAKE.r * 1.6 + 16], ...cabins.map(([x, z]) => [x, z, 40])], all = [];
  for (let i = 0; i < pts.length; i += 2) for (const side of [-1, 1]) {
    const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l * side, nz = (b.x - a.x) / l * side;
    const x = a.x + nx * 14, z = a.z + nz * 14, y = a.y - 0.15;
    if (keep.some(([kx, kz, r]) => Math.hypot(x - kx, z - kz) < r) || pts.some(p => Math.hypot(p.x - x, p.z - z) < 12.5)) continue;
    let bump = 0; for (let k = 0; k < 12; k++) for (const r of [8, 16]) bump = Math.max(bump, Math.abs(heightRaw(x + Math.cos(k * 0.5236) * r, z + Math.sin(k * 0.5236) * r) - y));
    all.push({ x, z, y, yaw: Math.atan2(-nx, -nz), bump });
  }
  all.sort((a, b) => a.bump - b.bump);
  const first = all[0], second = all.find(p => Math.hypot(p.x - first.x, p.z - first.z) > 170);
  return [first, second].filter(Boolean);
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

function roadTexture() {
  // packed snow with two darker tyre ruts and a speckle of grit
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#c2c7cf'; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${90 + Math.random() * 40},${85 + Math.random() * 30},${80},${Math.random() * 0.25})`; x.fillRect(Math.random() * 64, Math.random() * 256, 1.5, 1.5); }
  for (const cx of [17, 47]) {
    const g = x.createLinearGradient(cx - 7, 0, cx + 7, 0);
    g.addColorStop(0, 'rgba(95,100,112,0)'); g.addColorStop(0.5, 'rgba(95,100,112,0.75)'); g.addColorStop(1, 'rgba(95,100,112,0)');
    x.fillStyle = g; x.fillRect(cx - 7, 0, 14, 256);
  }
  // soft edges blending into the snow
  const e = x.createLinearGradient(0, 0, 64, 0);
  e.addColorStop(0, 'rgba(244,247,252,1)'); e.addColorStop(0.12, 'rgba(244,247,252,0)'); e.addColorStop(0.88, 'rgba(244,247,252,0)'); e.addColorStop(1, 'rgba(244,247,252,1)');
  x.fillStyle = e; x.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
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

export function makeCabin() {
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
