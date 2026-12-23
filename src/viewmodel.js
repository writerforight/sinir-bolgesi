import * as THREE from 'three';
import { loadGuns, makeGun } from './gunAssets.js';
import { buildWeaponModel } from './weaponModels.js';
import { sightPose, Spring, approach } from './viewpose.js';

// First-person weapon, drawn in its own scene over the finished picture:
//  - its lens never changes, so aiming or scope zoom cannot stretch the gun
//  - it cannot sink into the truck, trees or snow
// Aiming lines up the gun's real rear and front sight with the eye (viewpose.js); nothing is tuned by eye.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FOV = 50, NEAR = 0.012;

// rear/front: sight points in gun space · eye: rear sight to eye · hip: position and rotation when not aiming
// grip/fore: hand position, rotation and the radius the fingers close around
const SPECS = {
  rifle: {
    rear: V(0, 0.09, 0.165), front: V(0, 0.09, -0.1), eye: 0.058, scope: true,
    hip: [0.145, -0.185, -0.44, 0.03, 0.07, 0.03], kick: 1,
    grip: { p: [0, -0.078, 0.183], r: [1.25, 0, 0], rad: 0.021 }, fore: { p: [0, 0.004, -0.2], r: [0, 0, 0], rad: 0.027 },
  },
  shotgun: {
    rear: V(0, 0.0665, 0.125), front: V(0, 0.0665, -0.262), eye: 0.25, ring: true,
    hip: [0.13, -0.14, -0.34, 0.05, 0.05, 0.02], kick: 1.5,
    grip: { p: [0, 0.0, 0.225], r: [0.55, 0, 0], rad: 0.024 }, fore: { p: [0, -0.002, -0.165], r: [0, 0, 0], rad: 0.027 },
  },
  pistol: {
    rear: V(0, 0.0435, 0.045), front: V(0, 0.0435, -0.097), eye: 0.36,
    hip: [0.12, -0.135, -0.4, 0.03, 0.06, 0], kick: 1.1,
    grip: { p: [0, -0.045, 0.036], r: [1.32, 0, 0], rad: 0.019 }, fore: { p: [-0.004, -0.058, 0.03], r: [1.32, 0, 0], rad: 0.028, cup: true },
  },
  crossbow: {
    rear: V(0, 0.105, 0.1), front: V(0, 0.105, -0.3), eye: 0.24,
    hip: [0.13, -0.17, -0.36, 0.04, 0.05, 0.02], kick: 0.6,
    grip: { p: [0, -0.06, 0.135], r: [1.2, 0, 0], rad: 0.02 }, fore: { p: [0, 0.004, -0.12], r: [0, 0, 0], rad: 0.027 },
  },
  axe: {
    melee: true, hip: [0.24, -0.2, -0.5], haft: [-0.3, 0.8, -0.42], blade: [-0.85, -0.05, -0.5], kick: 0.5,
    grip: { p: [0, 0, 0.22], r: [0, 0, 0.3], rad: 0.017 }, fore: { p: [0, 0, 0.05], r: [0, 0, 0.3], rad: 0.017 },
  },
};
export { SPECS };

const mats = {};
const SMOOTH = { flatShading: false };
const mat = (k, c, o = {}) => mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true, ...o }));

// A gloved hand closed around a bar that runs along local z: the fingers are arcs around it.
function buildHand(side, rad, cup) {
  const g = new THREE.Group(), glove = mat('glove', '#4a535d', SMOOTH), pad = mat('pad', '#343b43', SMOOTH);
  const arc = (r, tube, from, len, z, m = glove) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 7, 12, len), m);
    t.rotation.z = from; t.position.z = z; g.add(t);
    for (const e of [from, from + len]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(tube, 7, 5), m); cap.position.set(Math.cos(e) * r, Math.sin(e) * r, z); g.add(cap); }   // round finger tips
    return t;
  };
  const R = rad + 0.009, dir = side;                     // fingers climb the far side of the bar
  for (let i = 0; i < 4; i++) {
    const len = [2.3, 2.5, 2.45, 2.2][i];
    arc(R, [0.0098, 0.0104, 0.01, 0.0088][i], dir > 0 ? -Math.PI * 0.62 : Math.PI * 1.62 - len, len, -0.034 + i * 0.0205);
  }
  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.05, 3, 8), glove);
  palm.rotation.x = Math.PI / 2; palm.scale.set(1.5, 1, 0.85); palm.position.set(-dir * 0.008, -R - 0.004, 0.002); g.add(palm);
  const knuckle = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.055, 2, 6), pad);
  knuckle.rotation.x = Math.PI / 2; knuckle.position.set(dir * R * 0.75, -R * 0.85, -0.003); g.add(knuckle);
  arc(R + 0.001, 0.0115, dir > 0 ? Math.PI * 0.95 : -Math.PI * 0.45, Math.PI * 0.5, cup ? 0.0 : -0.028);   // thumb
  const wrist = new THREE.Object3D(); wrist.position.set(-dir * 0.012, -R - 0.012, 0.045); g.add(wrist);
  return { g, wrist };
}

// Forearm from the wrist to an elbow outside the picture; stretched every frame.
function buildForearm() {
  const g = new THREE.Group();
  const tube = (r0, r1, y0, y1, m) => { const t = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 10), m); t.position.y = (y0 + y1) / 2; g.add(t); };
  tube(0.028, 0.033, -0.01, 0.05, mat('glove', '#4a535d')); tube(0.039, 0.041, 0.045, 0.075, mat('cuff', '#e9e2d4')); tube(0.042, 0.066, 0.07, 0.5, mat('sleeve', '#c9602a'));
  return g;
}

// Moves the triangles whose centre passes `test` into their own mesh, so the part can slide.
function splitPart(gun, test) {
  const part = new THREE.Group(), c = V(), v = V();
  gun.updateMatrixWorld(true);
  const inv = gun.matrixWorld.clone().invert(), found = [];
  gun.traverse(o => { if (o.isMesh) found.push(o); });
  for (const o of found) {
    const geo = o.geometry, pos = geo.attributes.position, idx = geo.index ? geo.index.array : [...Array(pos.count).keys()];
    const m = inv.clone().multiply(o.matrixWorld), keep = [], move = [];
    for (let t = 0; t < idx.length; t += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(pos, idx[t + k]).applyMatrix4(m));
      (test(c.divideScalar(3)) ? move : keep).push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if (!move.length) continue;
    const a = geo.clone(), b = geo.clone(); a.setIndex(keep); b.setIndex(move);
    o.geometry = a;
    const n = new THREE.Mesh(b, o.material); m.decompose(n.position, n.quaternion, n.scale); part.add(n);
  }
  gun.add(part);
  return part;
}

// near-black CC0 paint read as a hole in the picture: lift it, and turn the brick red into walnut
const PAINT = { '0c0c0c': '#343a41', 191919: '#434a52', 333333: '#5a626b', '4c4c4c': '#6f7780', b22222: '#8a5a35', 954535: '#7b5434' };
export function repaint(gun) {
  gun.traverse(o => {
    if (!o.isMesh || !o.material?.color) return;
    const hex = PAINT[o.material.color.getHexString()], wood = /^8a|^7b/.test((hex || '').slice(1));
    o.material = mat('p' + (hex || o.material.color.getHexString()), hex || '#' + o.material.color.getHexString(), { roughness: wood ? 0.75 : 0.45, metalness: wood ? 0 : 0.35, flatShading: false });
  });
  return gun;
}

function addScope(gun, s) {
  const steel = mat('scope', '#3a4149', { metalness: 0.4, roughness: 0.4 }), y = s.rear.y;
  const tube = (r0, r1, z0, z1, m = steel) => { const t = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, z1 - z0, 20, 1, true), m); t.rotation.x = Math.PI / 2; t.position.set(0, y, (z0 + z1) / 2); gun.add(t); return t; };
  steel.side = THREE.DoubleSide;
  tube(0.021, 0.021, 0.1, 0.165); tube(0.021, 0.015, 0.075, 0.1); tube(0.015, 0.015, -0.05, 0.075); tube(0.015, 0.024, -0.09, -0.05); tube(0.024, 0.024, -0.13, -0.09);
  for (const z of [-0.03, 0.055]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.024), steel); m.position.set(0, y - 0.028, z); gun.add(m); }
  for (const r of [[0, 0.02, 0], [0.02, 0, Math.PI / 2]]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 10), steel); k.position.set(r[0], y + r[1], 0.01); k.rotation.z = -r[2]; gun.add(k); }
  // the glass: writes depth only, so the zoomed world behind stays visible and the barrel does not
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 40), new THREE.MeshBasicMaterial({ colorWrite: false }));
  hole.position.set(0, y, 0.163); hole.renderOrder = -5; hole.visible = false; gun.add(hole);
  const eye = new THREE.Group(); eye.position.set(0, y, 0.164); eye.visible = false; gun.add(eye);
  const black = new THREE.MeshBasicMaterial({ color: '#05070a', transparent: true, opacity: 0, depthTest: false });
  const shade = new THREE.Mesh(new THREE.RingGeometry(0.0188, 0.4, 48), black); shade.renderOrder = 20; eye.add(shade);
  const ink = new THREE.MeshBasicMaterial({ color: '#0a0c0f', transparent: true, depthTest: false });
  const bar = (w, h, x, yy) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), ink); m.position.set(x, yy, 0); m.renderOrder = 21; eye.add(m); };
  for (const d of [-1, 1]) { bar(0.0105, 0.0005, d * 0.0136, 0); bar(0.008, 0.00012, d * 0.0045, 0); bar(0.00012, 0.008, 0, d * 0.0045); }
  bar(0.0005, 0.0105, 0, -0.0136);
  for (let i = 1; i < 5; i++) bar(0.0012, 0.00012, 0, -i * 0.0018);      // drop marks
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.00022, 12), new THREE.MeshBasicMaterial({ color: '#ff3a22', depthTest: false, transparent: true })); dot.renderOrder = 22; eye.add(dot);
  return { hole, eye, shade: black };
}

function addSights(gun, id, s) {
  const steel = mat('sight', '#1b1e22'), glow = new THREE.MeshBasicMaterial({ color: '#ffb02e', toneMapped: false });
  const box = (w, h, d, x, y, z, m = steel) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); gun.add(b); };
  const { rear, front } = s, bead = r => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), glow); b.position.copy(front); b.position.y -= r; gun.add(b); };
  if (id === 'shotgun') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0095, 0.0016, 8, 24), steel); ring.position.copy(rear); gun.add(ring);
    box(0.004, 0.012, 0.006, 0, rear.y - 0.0145, rear.z); box(0.0022, 0.03, 0.007, 0, front.y - 0.0185, front.z); bead(0.0022);
  } else if (id === 'pistol') {
    for (const x of [-1, 1]) { box(0.0042, 0.007, 0.006, x * 0.0056, rear.y - 0.0022, rear.z + 0.004); const d = new THREE.Mesh(new THREE.CircleGeometry(0.0011, 10), glow); d.position.set(x * 0.0056, rear.y - 0.001, rear.z + 0.0073); gun.add(d); }
    box(0.0028, 0.008, 0.005, 0, front.y - 0.0045, front.z); bead(0.0014);
  }
}

class WeaponRig {
  constructor(id, lib) {
    const s = this.spec = SPECS[id];
    this.id = id; this.root = new THREE.Group();
    const gun = this.gun = makeGun(lib, id, false) || buildWeaponModel(id, false);
    if (lib?.[id]) repaint(gun);
    gun.traverse(o => { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; });
    this.root.add(gun);
    this.muzzle = gun.userData.muzzle.position.clone();
    // moving parts
    const P = this.parts = {};
    if (id === 'rifle' && lib?.rifle) P.mag = splitPart(gun, c => c.y < -0.03 && c.z > -0.06 && c.z < 0.088);
    if (id === 'shotgun' && lib?.shotgun) P.pump = splitPart(gun, c => c.y < 0.022 && Math.hypot(c.x, c.y) > 0.0125 && c.z < -0.075 && c.z > -0.25 && c.y < 0.016);
    if (id === 'pistol' && lib?.pistol) P.slide = splitPart(gun, c => c.y > 0.013);
    P.bolt = gun.userData.bolt || null;
    if (s.scope) {
      if (lib?.rifle) splitPart(gun, c => c.y > 0.0515).visible = false;    // the flip-up iron sights would stand in the glass
      this.scope = addScope(gun, s);
    }
    addSights(gun, id, s);
    if (id === 'rifle') {                                 // bolt handle on the right side
      const b = P.handle = new THREE.Group(), st = mat('bolt', '#8b929a', { metalness: 0.7, roughness: 0.3 });
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.045, 8), st); rod.rotation.z = Math.PI / 2 - 0.5; rod.position.set(0.034, -0.002, 0); b.add(rod);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), st); knob.position.set(0.055, -0.013, 0); b.add(knob);
      b.position.set(0, 0.018, 0.075); gun.add(b);
    }
    // hands
    const hand = (k, side) => { const h = buildHand(side, k.rad, k.cup); h.g.position.set(...k.p); h.g.rotation.set(...k.r); h.home = h.g.position.clone(); gun.add(h.g); return h; };
    this.right = hand(s.grip, -1); this.left = hand(s.fore, 1);
    this.hipPos = V(...s.hip.slice(0, 3)); this.hipQuat = new THREE.Quaternion();
    if (s.haft) {                                         // long tools: point the haft and the blade instead of guessing angles
      const z = V(...s.haft).normalize().negate(), y = V(...s.blade).negate(); y.addScaledVector(z, -y.dot(z)).normalize();
      this.hipQuat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 0).crossVectors(y, z), y, z));
    } else this.hipQuat.setFromEuler(new THREE.Euler(...s.hip.slice(3)));
    const a = s.melee ? null : sightPose(s.rear, s.front, s.eye);
    this.aimPos = a?.pos; this.aimQuat = a?.quat;
  }
}

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _a = V(), _b = V(), UP = V(0, 1, 0);
export class Viewmodel {
  constructor(game) {
    this.game = game; this.scene = new THREE.Scene(); this.rigs = {}; this.rig = null; this.visible = false;
    this.camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, NEAR, 10);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#667', 1); this.sun = new THREE.DirectionalLight('#ffffff', 1); this.fill = new THREE.DirectionalLight('#bcd0ea', 0.5); this.fill.position.set(-0.8, 1.4, 1.2);
    this.flash = new THREE.PointLight('#ffcf80', 0, 3, 1.5);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill, this.flash);
    this.holder = new THREE.Group(); this.scene.add(this.holder);
    this.arms = [buildForearm(), buildForearm()]; this.scene.add(...this.arms);
    this.star = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), new THREE.MeshBasicMaterial({ color: '#ffe0a0', transparent: true, toneMapped: false })); this.star.scale.z = 2.2; this.star.visible = false; this.scene.add(this.star);
    this.scene.traverse(o => { o.frustumCulled = false; });
    this.ads = 0; this.equip = 1; this.swayX = 0; this.swayY = 0; this.flashT = 0; this.cycle = 9;
    this.back = new Spring(3.6, 0.62); this.climb = new Spring(3.2, 0.55); this.roll = new Spring(4, 0.5);
  }
  set(id) {
    if (this.rig) this.holder.remove(this.rig.root);
    const rig = this.rigs[id] || (this.rigs[id] = new WeaponRig(id, this.game.weapons?.guns));
    rig.root.traverse(o => { o.frustumCulled = false; });
    this.holder.add(rig.root); this.rig = rig; this.equip = 0; this.ads = 0;
  }
  reset() { this.rigs = {}; if (this.rig) { this.holder.remove(this.rig.root); this.rig = null; } }   // guns finished loading
  shoot() {
    const k = this.rig.spec.kick;
    this.back.kick(0.75 * k); this.climb.kick((1.5 + 2.2 * this.ads) * k); this.roll.kick((Math.random() - 0.5) * 1.2 * k);
    this.cycle = 0; if (!this.game.weapons.def.silent) this.flashT = 0.05;
  }
  update(dt) {
    const g = this.game, p = g.player, W = g.weapons, R = this.rig;
    this.visible = !!R && g.started && p.onFoot && p.fps && p.downed <= 0;
    const lx = p.lookDX || 0, ly = p.lookDY || 0; p.lookDX = p.lookDY = 0;
    if (!R || dt <= 0) return;
    const s = R.spec, aim = p.aiming && p.reloading <= 0 && !s.melee && this.equip > 0.8;
    this.ads = aim ? Math.min(1, approach(this.ads, 1.02, 13, dt)) : Math.max(0, approach(this.ads, -0.02, 12, dt));
    this.equip = Math.min(1, this.equip + dt * 3.2);
    this.cycle += dt;
    if (!this.visible) return;
    const a = this.ads * this.ads * (3 - 2 * this.ads), free = 1 - a;

    // weight: the gun lags behind the look direction; almost still when aiming
    const cl = THREE.MathUtils.clamp;
    this.swayX = approach(this.swayX, cl(lx / Math.max(dt * 60, 0.3) * 0.0011, -0.07, 0.07), 9, dt);
    this.swayY = approach(this.swayY, cl(ly / Math.max(dt * 60, 0.3) * 0.0011, -0.06, 0.06), 9, dt);
    const loose = 0.04 + 0.96 * free, amp = (p.moving && p.grounded ? (p.running ? 1 : 0.55) : 0) * loose;
    this.amp = approach(this.amp || 0, amp, 8, dt);
    const ph = p.walkPhase, bx = Math.sin(ph) * 0.016 * this.amp, by = -Math.abs(Math.cos(ph)) * 0.016 * this.amp + Math.sin(p.breath) * 0.0022 * loose;
    const run = this.run = approach(this.run || 0, p.running && !p.aiming ? 1 : 0, 8, dt);

    const root = R.root;
    root.position.copy(R.hipPos); root.quaternion.copy(R.hipQuat);
    if (a > 0) { root.position.lerp(R.aimPos, a); root.quaternion.slerp(R.aimQuat, a); }

    // reload: gun tips in, the left hand fetches a magazine
    const rk = p.reloading > 0 && p.reloadTotal ? 1 - p.reloading / p.reloadTotal : 0, rl = this.rl = approach(this.rl || 0, p.reloading > 0 && rk < 0.88 ? 1 : 0, 10, dt);
    const fetch = p.reloading > 0 ? Math.sin(cl((rk - 0.08) / 0.62, 0, 1) * Math.PI) : 0;
    const drop = (1 - this.equip) ** 2, chop = s.melee ? Math.sin(cl(1 - (p.swing || 0), 0, 1) * Math.PI) * ((p.swing || 0) > 0 ? 1 : 0) : 0;
    const back = this.back.step(dt), climb = this.climb.step(dt), roll = this.roll.step(dt);
    root.position.x += bx - this.swayX * loose * 0.5; root.position.y += by + this.swayY * loose * 0.4 - drop * 0.35 - run * 0.03 - rl * 0.02;
    root.position.z += back * (1 - a * 0.35) + chop * -0.12;
    _e.set(climb * 0.55 + rl * 0.28 - drop * 0.7 - run * 0.18 - chop * 1.75 - this.swayY * loose, -this.swayX * loose + run * 0.42 + rl * 0.12, roll * 0.3 * free + rl * 0.42 + run * 0.12 - bx * 0.8);
    root.quaternion.premultiply(_q.setFromEuler(_e));

    // moving parts
    const P = R.parts, id = R.id, cyc = this.cycle;
    R.left.g.position.copy(R.left.home); R.right.g.position.copy(R.right.home);
    if (P.pump) { const t = Math.sin(cl((cyc - 0.22) / 0.42, 0, 1) * Math.PI); P.pump.position.z = t * 0.085; R.left.g.position.z += t * 0.085; }
    if (P.slide) P.slide.position.z = cyc < 0.12 ? Math.sin(cyc / 0.12 * Math.PI) * 0.03 : 0;
    if (P.handle) { const t = cl((cyc - 0.3) / 0.5, 0, 1), k = Math.sin(t * Math.PI); P.handle.rotation.z = Math.min(1, k * 2.2) * 0.9; P.handle.position.z = 0.075 + Math.max(0, k - 0.35) * 0.09; if (cyc < 0.9) { R.right.g.position.x += Math.min(1, k * 1.6) * 0.045; R.right.g.position.y += Math.min(1, k * 1.6) * 0.075; R.right.g.position.z += -Math.min(1, k * 1.6) * 0.08; } }
    if (P.mag) { P.mag.position.y = -fetch * 0.22; P.mag.visible = fetch < 0.8; }
    if (P.bolt) P.bolt.visible = (W.ammo?.ammo ?? 1) > 0;
    if (fetch) { R.left.g.position.lerp(_a.set(-0.05, -0.27, 0.12), fetch); }

    root.updateMatrixWorld(true);
    this.poseArm(this.arms[0], R.right, _b.set(0.3, -0.42, 0.12).lerp(_a.set(0.24, -0.4, 0.16), a));
    this.poseArm(this.arms[1], R.left, _b.set(-0.26, -0.44, 0.02).lerp(_a.set(-0.22, -0.4, 0.05), a));

    // scope: the glass opens once the eye is behind it
    if (R.scope) {
      const k = cl((this.ads - 0.86) / 0.12, 0, 1), on = k > 0;
      R.scope.hole.visible = on; R.scope.eye.visible = on; R.scope.shade.opacity = k * 0.97;
      this.arms[0].visible = this.arms[1].visible = R.left.g.visible = R.right.g.visible = k < 0.6;
    } else this.arms[0].visible = this.arms[1].visible = R.left.g.visible = R.right.g.visible = true;

    this.flashT = Math.max(0, this.flashT - dt);
    this.star.visible = this.flashT > 0; this.flash.intensity = this.flashT > 0 ? 5 : 0;
    if (this.flashT > 0) { root.localToWorld(_a.copy(R.muzzle)); this.flash.position.copy(_a); this.star.position.copy(_a); this.star.rotation.z = Math.random() * 3; this.star.scale.setScalar(0.7 + Math.random() * 0.8); this.star.scale.z *= 2; }
    this.light();
  }
  poseArm(arm, hand, elbow) {
    hand.wrist.getWorldPosition(_a);
    arm.position.copy(_a);
    const d = elbow.sub(_a), len = d.length();
    arm.quaternion.setFromUnitVectors(UP, d.divideScalar(len)); arm.scale.set(1, Math.max(0.6, len / 0.45), 1);
  }
  // same sun, sky and torch light as the world, seen from the camera
  light() {
    const g = this.game, w = g.world, day = g.weather?.daylight ?? 1;
    _q.copy(g.camera.quaternion).invert();
    this.sun.color.copy(w.sun.color); this.sun.intensity = w.sun.intensity;
    this.sun.position.copy(w.sun.position).sub(w.sun.target.position).normalize().applyQuaternion(_q);
    this.hemi.color.copy(w.hemi.color); this.hemi.groundColor.copy(w.hemi.groundColor); this.hemi.intensity = w.hemi.intensity;
    this.hemi.position.set(0, 1, 0).applyQuaternion(_q);
    this.fill.intensity = 1.5 + day * 0.9;                      // light bounced off the snow: the gun stays readable
  }
  // where the muzzle appears on the screen, as a point in the world (tracers, smoke and light start there)
  muzzleWorld(out) {
    const cam = this.game.camera;
    this.rig.root.updateMatrixWorld(true);
    out.copy(this.rig.muzzle).applyMatrix4(this.rig.root.matrixWorld);
    const depth = Math.max(0.3, -out.z);
    out.project(this.camera); out.z = 0.5;
    cam.updateMatrixWorld(); out.unproject(cam).sub(cam.position).normalize();
    return out.multiplyScalar(depth).add(cam.position);
  }
  render(renderer) {
    if (!this.visible) return;
    const asp = innerWidth / innerHeight;
    if (this.camera.aspect !== asp) { this.camera.aspect = asp; this.camera.updateProjectionMatrix(); }
    const auto = renderer.autoClear, sh = renderer.shadowMap.autoUpdate;
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    try { renderer.clearDepth(); renderer.render(this.scene, this.camera); }
    finally { renderer.autoClear = auto; renderer.shadowMap.autoUpdate = sh; }
  }
}

export function init(game) {
  const vm = game.viewmodel = new Viewmodel(game);
  loadGuns().then(g => { if (game.weapons) game.weapons.guns = g; vm.reset(); if (game.weapons) vm.set(game.weapons.current); });
  game.events.on('weaponSwitch', e => vm.set(e.weapon));
  game.events.on('fired', () => { if (vm.rig) vm.shoot(); });
}
export function update(game, dt) { game.viewmodel?.update(dt); }
