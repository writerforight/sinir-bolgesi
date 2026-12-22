import * as THREE from 'three';
import { TYPES, EYES, SIL, SIL_ICE, pickType, buildBody, applyPose, movePuppet, moveHeap, glowTexture } from './zombies.js';

// Distant hordes: crowds of pitch-black zombies shambling across the far fields, half lost in the fog.
// Same bodies, glowing eyes and KUKLA/YIĞIN gaits as the hunting zombies (zombies.js), but drawn
// with instancing: one hidden template skeleton per body kind is posed per member, and every part's
// world matrix is copied into an InstancedMesh → a few dozen draw calls for the whole crowd.
// They keep their distance (turn away when you come close) and you hear them before you see them.
const GROUPS = 4, PER = 14;

export function init(game) {
  const N = GROUPS * PER;
  const templates = new Map();
  const tpl = (type) => {
    const d = TYPES[type], key = (d.body === TYPES.walker.body ? 'heavy' : d.body === TYPES.runner.body ? 'thin' : type) + (d.ice ? '-ice' : '');
    let T = templates.get(key);
    if (T) return T;
    const root = new THREE.Group();
    const body = buildBody(d.body, d.ice ? SIL_ICE : SIL);
    root.add(body.pivot);
    const eyeL = new THREE.Object3D(), eyeR = new THREE.Object3D();
    eyeL.position.set(-0.042, 0.18, 0.115); eyeR.position.set(0.042, 0.18, 0.115);
    body.neck.add(eyeL, eyeR);
    const parts = [];
    root.traverse(o => { if (o.isMesh) parts.push(o); });
    const inst = parts.map(m => {
      const im = new THREE.InstancedMesh(m.geometry, m.material, N);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false; im.count = 0;
      game.scene.add(im);
      return im;
    });
    T = { key, root, body, parts, inst, eyeL, eyeR, n: 0 };
    templates.set(key, T);
    return T;
  };

  // eyes: two glowing dots per member, a fixed pixel size so they still read as eyes 250 m out
  const eyePos = new Float32Array(N * 2 * 3), eyeCol = new Float32Array(N * 2 * 3);
  const eyeGeo = new THREE.BufferGeometry();
  eyeGeo.setAttribute('position', new THREE.BufferAttribute(eyePos, 3).setUsage(THREE.DynamicDrawUsage));
  eyeGeo.setAttribute('color', new THREE.BufferAttribute(eyeCol, 3).setUsage(THREE.DynamicDrawUsage));
  const eyeMat = new THREE.PointsMaterial({ map: glowTexture(), size: 10, sizeAttenuation: false, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const eyes = new THREE.Points(eyeGeo, eyeMat);
  eyes.frustumCulled = false;
  game.scene.add(eyes);

  const groups = [];
  let seed = 9001;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let g = 0; g < GROUPS; g++) {
    const members = [];
    for (let i = 0; i < PER; i++) {
      let type = pickType(rnd());
      if (type === 'crawler') type = 'walker';                       // the crowd is on its feet
      const d = TYPES[type], T = tpl(type);
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 11;
      members.push({
        type, def: d, T, slot: T.n++, ox: Math.cos(a) * r, oz: Math.sin(a) * r, yaw: (rnd() - 0.5) * 0.6,
        at: rnd() * 10, phase: rnd() * 6.28, seed: rnd() * 10, sp: (d.style === 'puppet' ? 0.9 : 0.7) + rnd() * 0.5,
        limp: { a: 0, v: 0 }, swingL: { a: 0, v: 0 }, swingR: { a: 0, v: 0 }, dash: 0, S: null, q: -1, blink: 2 + rnd() * 5,
        col: new THREE.Color(EYES[type]),
      });
    }
    groups.push({ c: new THREE.Vector3(), heading: rnd() * 6.28, members, placed: false, active: false });
  }
  for (const T of templates.values()) for (const im of T.inst) im.count = T.n;
  game.hordes = { groups, templates, eyes, eyePos, eyeCol, soundT: 8 };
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

// same pendulum arms and stop-motion as zombies.js animate(), minus the combat states
function pose(m, adt) {
  m.at += adt;
  const puppet = m.def.style === 'puppet', sp = m.sp;
  m.phase += adt * (2.2 + sp * (puppet ? 1.45 : 1.0));
  const pend = (p, drive, k, c) => { p.v += (-k * p.a - c * p.v + drive) * adt; p.a += p.v * adt; if (Math.abs(p.a) > 1.1) { p.a = Math.sign(p.a) * 1.1; p.v *= -0.3; } };
  pend(m.limp, Math.sin(m.phase) * 4 * Math.min(1, sp), 22, 2.2);
  const sw = Math.min(1, sp / 1.2);
  pend(m.swingL, Math.sin(m.phase) * 9 * sw, 16, 3.2); pend(m.swingR, -Math.sin(m.phase) * 9 * sw, 16, 3.2);
  let S = puppet ? movePuppet(m, sp) : moveHeap(m, sp);
  if (puppet) {
    const q = Math.floor((m.at + m.seed) * m.def.fps);
    if (q === m.q && m.S) S = { ...m.S, aR: S.aR };   // jerky poses, the dead arm keeps swinging
    else m.q = q;
  }
  m.S = S;
}

const m4 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
export function update(game, dt) {
  const H = game.hordes;
  if (!H || !game.started) return;
  const mode = game.settings?.zombies ?? 'night';
  const day = game.weather?.daylight ?? 1;
  const want = mode === 'off' ? 0 : day < 0.3 ? GROUPS : 2;   // more out there after dark
  const from = game.player?.onFoot ? game.player.position : game.vehicle.body.position;
  const w = game.world;
  const glowK = 0.6 + (1 - Math.min(1, day / 0.6)) * 1.2;     // eyes burn brighter at night
  let nearest = null, nd = 1e9;
  H.groups.forEach((g, gi) => {
    g.active = gi < want;
    if (!g.active) {
      for (const m of g.members) { for (const im of m.T.inst) im.setMatrixAt(m.slot, ZERO); hideEyes(H, gi, m, g); }
      g.placed = false; return;
    }
    if (!g.placed) place(game, g, from);
    const d = Math.hypot(g.c.x - from.x, g.c.z - from.z);
    if (d < 90) g.heading = Math.atan2(g.c.x - from.x, g.c.z - from.z);   // they shy away from you
    else g.heading += (Math.random() - 0.5) * dt * 0.2;
    if (d > 330) place(game, g, from);
    g.c.x += Math.sin(g.heading) * 0.55 * dt; g.c.z += Math.cos(g.heading) * 0.55 * dt;
    if (d < nd) { nd = d; nearest = g; }
    const adt = game.anim ? game.anim.gate(g, dt) : dt;     // whole crowd shares one animation gate
    g.members.forEach((m, i) => {
      if (adt || !m.S) pose(m, adt || 1 / 30);
      const T = m.T, x = g.c.x + m.ox, z = g.c.z + m.oz;
      applyPose(T.body, m.S);
      T.root.position.set(x, w.heightAt(x, z), z);
      T.root.rotation.set(0, g.heading + m.yaw, 0);
      T.root.scale.setScalar(m.def.size);
      T.root.updateMatrixWorld(true);
      for (let k = 0; k < T.parts.length; k++) T.inst[k].setMatrixAt(m.slot, T.parts[k].matrixWorld);
      // eyes
      m.blink -= dt;
      let k = glowK;
      if (m.blink < 0) { k = 0; if (m.blink < -0.12) m.blink = 2.5 + Math.random() * 5; }
      const o = (gi * PER + i) * 6;
      T.eyeL.getWorldPosition(v); H.eyePos[o] = v.x; H.eyePos[o + 1] = v.y; H.eyePos[o + 2] = v.z;
      T.eyeR.getWorldPosition(v); H.eyePos[o + 3] = v.x; H.eyePos[o + 4] = v.y; H.eyePos[o + 5] = v.z;
      for (const j of [0, 3]) { H.eyeCol[o + j] = m.col.r * k; H.eyeCol[o + j + 1] = m.col.g * k; H.eyeCol[o + j + 2] = m.col.b * k; }
    });
  });
  for (const T of H.templates.values()) for (const im of T.inst) im.instanceMatrix.needsUpdate = true;
  H.eyes.geometry.attributes.position.needsUpdate = true;
  H.eyes.geometry.attributes.color.needsUpdate = true;
  // their moaning carries a long way
  H.soundT -= dt;
  if (H.soundT <= 0 && nearest && nd < 320) {
    H.soundT = 12 + Math.random() * 14;
    game.events.emit('distantHorde', { pos: nearest.c.clone(), size: PER, dist: nd });
  }
}

function hideEyes(H, gi, m, g) {
  const o = (gi * PER + g.members.indexOf(m)) * 6;
  for (let j = 0; j < 6; j++) H.eyeCol[o + j] = 0;
}
