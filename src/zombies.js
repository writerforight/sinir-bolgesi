import * as THREE from 'three';
import { Crowd } from './crowd.js';
import { Grid, NEAR } from './sim/core.js';

// Zombie mode. Setting game.settings.zombies: 'night' (default) | 'always' | 'off'.
// Zombies climb out of the snow out of sight, roam, and hunt what they hear or see.
// Head shots kill at once, body shots take three. The truck runs them over.
//
// Look: pitch-black silhouettes, only the glowing eyes give them away (eye colour = type).
// Motion: their own procedural skeleton, NOT the shared character clips, in two styles:
//   KUKLA (puppet) — jerked along on invisible strings: stop-motion poses, head lolled onto the
//     shoulder, one dead arm swinging, knees locked backwards, sudden dashes. Dies like cut strings.
//   YIĞIN (heap)   — heavy and lurching, about to fall on every step, pendulum arms, head hanging.
//     Sledgehammer blows and crushing sweeps. Knees buckle, sways, topples; a head shot drops it like a tree.
//
// Loners rise from the snow near the player at night. Members of a horde (hordes.js) are the very same
// Zombie objects: they follow their horde while calm and hunt as individuals once they notice you.
const POOL = 10, MAX_ACTIVE = 8;
const MAX_STRIKERS = 3;            // how many may strike the player at the same moment; the rest crowd around
const SIL = new THREE.MeshBasicMaterial({ color: '#050608' });
const SIL_ICE = new THREE.MeshBasicMaterial({ color: '#0a1620' });
const EYES = { walker: '#ff3b1f', runner: '#ff0f0f', brute: '#ff6a00', screamer: '#f2eeff', frozen: '#58d8ff', crawler: '#b6ff3c' };
const THIN = { torso: 0.6, arm: 0.4, fore: 0.4, thigh: 0.48, shin: 0.48, claw: 0.08, wide: 0.82, armR: 0.85 };
const HEAVY = { torso: 0.6, arm: 0.37, fore: 0.37, thigh: 0.44, shin: 0.44, claw: 0.06, wide: 1.15, armR: 1.2 };
// walker: the classic · runner: fast and fragile · brute: huge, slow, knocks you down
// screamer: shrieks to call every zombie nearby · frozen: ice body, bullets bounce, the axe shatters it
// crawler: drags itself along the ground (also what a leg-shot walker or runner becomes)
// fps = stop-motion pose rate of the puppets (lower = more jerky)
const TYPES = {
  walker:   { w: 40, hp: 3, walk: 1.0, run: 2.5, size: 1,    bite: 14, style: 'heap', body: HEAVY },
  runner:   { w: 22, hp: 2, walk: 1.3, run: 4.7, size: 0.97, bite: 11, style: 'puppet', fps: 12, body: THIN },
  brute:    { w: 10, hp: 9, walk: 0.8, run: 1.9, size: 1.28, bite: 28, push: 2.5, style: 'heap', body: { torso: 0.64, arm: 0.38, fore: 0.38, thigh: 0.42, shin: 0.42, claw: 0.07, wide: 1.5, armR: 1.55 } },
  screamer: { w: 10, hp: 2, walk: 1.1, run: 2.9, size: 1.02, bite: 9,  style: 'puppet', fps: 9, body: THIN },
  frozen:   { w: 12, hp: 4, walk: 0.9, run: 2.1, size: 1.05, bite: 16, ice: true, style: 'puppet', fps: 6, body: THIN },
  crawler:  { w: 6,  hp: 2, walk: 0.6, run: 1.3, size: 1,    bite: 9,  crawl: true, style: 'heap', body: HEAVY },
};
function pickType(r) {
  let x = r * Object.values(TYPES).reduce((a, t) => a + t.w, 0);
  for (const [k, t] of Object.entries(TYPES)) { x -= t.w; if (x <= 0) return k; }
  return 'walker';
}
const _push = { x: 0, z: 0 };
const shards = [];
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), WHITE = new THREE.Color('#ffffff');

// shared with hordes.js (distant crowds use the very same bodies, look and gait)
export { TYPES, pickType };

export function init(game) {
  game.settings = game.settings || {};
  if (!game.settings.zombies) game.settings.zombies = 'night';
  const list = [];
  const targets = [];
  const grow = () => { const z = makeZombie(game, list.length); list.push(z); targets.push(z.headTarget, z.bodyTarget, z.legTarget); return z; };
  for (let i = 0; i < POOL; i++) grow();
  game.zombies = { list, targets, noise: null, crowd: new Crowd(game.scene, glowTexture()), grid: new Grid(2), strikers: 0,
    // a body for a horde member; the pool grows when it has to
    acquire: () => list.find(z => z.state === 'dormant' && !z.horde) || grow(),
    dress: (z, type, hp) => { applyType(z, type); z.hp = hp; z.state = 'wander'; z.t = 0; z.vel.set(0, 0, 0); z.headTarget.alive = z.bodyTarget.alive = z.legTarget.alive = true; },
    release: z => { z.horde = z.m = null; z.state = 'dormant'; z.headTarget.alive = z.bodyTarget.alive = z.legTarget.alive = false; },
    alert: (z, delay = 0) => { if (z.state === 'wander' && !(z.alertIn >= 0 && z.alertIn <= delay)) z.alertIn = delay; },
    spawnAt: (pos, goal) => {
      const free = list.find(z => z.state === 'dormant' && !z.horde); if (!free) return null;
      applyType(free, pickType(free.rnd())); free.hp = free.def.hp;
      free.pos.set(pos.x, game.world.heightAt(pos.x, pos.z) - 1.8, pos.z); free.state = 'rise'; free.t = 0; free.vel.set(0, 0, 0);
      free.g.visible = true; free.headTarget.alive = free.bodyTarget.alive = free.legTarget.alive = true;
      free.goalPos = goal ? new THREE.Vector3(goal.x, 0, goal.z) : null; return free;
    }, setType: (z, t) => { applyType(z, t); z.hp = TYPES[t].hp; } };   // setType: console/testing
  // gunshots carry far: every zombie within 130 m comes to look
  game.events.on('shot', e => { if (e.silent || e.quiet) return; game.zombies.noise = { pos: e.origin.clone(), t: game.time }; });
}

// ---------- body ----------
const geoCache = new Map();
const geo = (key, make) => { let g = geoCache.get(key); if (!g) geoCache.set(key, g = make()); return g; };
const capGeo = (r, len) => geo(`c${r.toFixed(3)}|${len.toFixed(3)}`, () => new THREE.CapsuleGeometry(r, Math.max(0.01, len), 3, 7));

// Skeleton facing +z. Every joint is a Group; capsules hang between them.
function buildBody(P, mat) {
  const w = P.wide || 1, ar = P.armR || 1;
  const m = g => new THREE.Mesh(g, mat);
  const pivot = new THREE.Group();                 // whole-body falls rotate about the feet
  const hips = new THREE.Group(); pivot.add(hips);
  const pelvis = m(capGeo(0.12 * w, 0.14 * w)); pelvis.rotation.z = Math.PI / 2; hips.add(pelvis);
  const spine = new THREE.Group(); hips.add(spine);
  const chest = m(capGeo(0.16 * w, P.torso * 0.55)); chest.position.y = P.torso * 0.5; chest.scale.z = 0.72; spine.add(chest);
  const belly = m(capGeo(0.12 * w, P.torso * 0.3)); belly.position.y = P.torso * 0.18; belly.scale.z = 0.7; spine.add(belly);
  const neck = new THREE.Group(); neck.position.y = P.torso * 0.95; spine.add(neck);
  const head = m(geo('head', () => new THREE.IcosahedronGeometry(0.13, 1))); head.scale.set(0.9, 1.12, 1); head.position.y = 0.16; neck.add(head);
  const jaw = new THREE.Group(); jaw.position.set(0, 0.09, 0.03); neck.add(jaw);
  const jm = m(geo('jaw', () => new THREE.BoxGeometry(0.15, 0.05, 0.12))); jm.position.set(0, -0.02, 0.05); jaw.add(jm);
  const arm = side => {
    const sh = new THREE.Group(); sh.position.set(side * 0.2 * w, P.torso * 0.86, 0); spine.add(sh);
    const up = m(capGeo(0.05 * ar, P.arm)); up.position.y = -P.arm / 2; sh.add(up);
    const el = new THREE.Group(); el.position.y = -P.arm; sh.add(el);
    const fo = m(capGeo(0.042 * ar, P.fore)); fo.position.y = -P.fore / 2; el.add(fo);
    const hand = new THREE.Group(); hand.position.y = -P.fore; el.add(hand);
    const palm = m(geo('palm', () => new THREE.IcosahedronGeometry(0.05, 0))); palm.scale.set(1, 1.3, 0.6); hand.add(palm);
    const claw = m(geo('claw' + P.claw, () => new THREE.ConeGeometry(0.05, P.claw, 4))); claw.scale.z = 0.35; claw.rotation.x = Math.PI; claw.position.y = -0.05 - P.claw / 2; hand.add(claw);
    return { sh, el, hand, side };
  };
  const leg = side => {
    const hp = new THREE.Group(); hp.position.set(side * 0.1 * w, -0.04, 0); hips.add(hp);
    const th = m(capGeo(0.065 * w, P.thigh)); th.position.y = -P.thigh / 2; hp.add(th);
    const kn = new THREE.Group(); kn.position.y = -P.thigh; hp.add(kn);
    const sn = m(capGeo(0.055, P.shin)); sn.position.y = -P.shin / 2; kn.add(sn);
    const ft = m(geo('foot', () => new THREE.BoxGeometry(0.1, 0.06, 0.22))); ft.position.set(0, -P.shin - 0.02, 0.06); kn.add(ft);
    return { hp, kn, side };
  };
  return { pivot, hips, spine, neck, jaw, aL: arm(-1), aR: arm(1), lL: leg(-1), lR: leg(1), P };
}

// Pose = joint angles. Arms: x<0 swings forward/up, out>0 spreads outward, el bends the elbow, wr the wrist.
// Legs: x<0 swings forward, kn bends the knee back. The hips follow the lower foot unless hipY is given.
function applyPose(B, S) {
  const P = B.P;
  const leg = (L, v) => { L.hp.rotation.x = v[0]; L.kn.rotation.x = v[1]; return P.thigh * Math.cos(v[0]) + P.shin * Math.cos(v[0] + v[1]); };
  const hL = leg(B.lL, S.lL), hR = leg(B.lR, S.lR);
  B.hips.position.y = S.hipY ?? (Math.max(hL, hR) + 0.05 + (S.bob || 0));
  B.spine.rotation.set(S.lean || 0, S.twist || 0, S.roll || 0);
  B.neck.rotation.set(S.nX || 0, S.nY || 0, S.nZ || 0);
  B.jaw.rotation.x = S.jaw || 0;
  const arm = (A, v) => { A.sh.rotation.set(v[0], 0, A.side * (v[1] || 0)); A.el.rotation.x = -(v[2] || 0); A.hand.rotation.x = -(v[3] || 0); };
  arm(B.aL, S.aL); arm(B.aR, S.aR);
  B.pivot.rotation.set(S.pX || 0, 0, S.pZ || 0);
  B.pivot.position.set(0, S.pY || 0, S.pZo || 0);
}
const POSE_KEYS = ['hipY', 'bob', 'lean', 'twist', 'roll', 'nX', 'nY', 'nZ', 'jaw', 'pX', 'pZ', 'pY', 'pZo'];
function lerpPose(A, B, k) {
  const o = {};
  for (const key of POSE_KEYS) {
    if (key === 'hipY') { if (A.hipY != null && B.hipY != null) o.hipY = mix(A.hipY, B.hipY, k); else if (B.hipY != null && k > 0.5) o.hipY = B.hipY; continue; }
    o[key] = mix(A[key] || 0, B[key] || 0, k);
  }
  for (const key of ['lL', 'lR', 'aL', 'aR']) o[key] = B[key].map((v, i) => mix(A[key][i] ?? 0, v, k));
  return o;
}

// glowing eyes: unlit, no fog, no tone mapping — they cut through the dark and the snow haze
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return (glowTex = new THREE.CanvasTexture(c));
}
function makeEyes() {
  const g = new THREE.Group(); g.position.set(0, 0.18, 0.13);
  g.userData = { glow: 1, k: 0, blinkT: 2 + Math.random() * 4, l: new THREE.Vector3(), r: new THREE.Vector3(), color: new THREE.Color('#ff3b1f'), size: 0.13 };
  return g;
}
// brighter when hunting, dim while wandering, the odd blink, fade out on death
function updateEyes(z, dt) {
  const u = z.eyes.userData;
  const dead = z.state === 'dead' || z.state === 'sink' || z.state === 'dormant';
  const want = dead ? 0 : z.state === 'wander' || z.state === 'rise' ? 0.55 : 1;
  u.glow += (want - u.glow) * Math.min(1, dt * (dead ? 1.2 : 4));
  u.blinkT -= dt;
  let k = u.glow;
  if (u.blinkT < 0) { k = 0; if (u.blinkT < -0.12) u.blinkT = 2.5 + Math.random() * 5; }
  if (z.state === 'scream') k *= 1.2 + Math.sin(z.t * 50) * 0.3;
  if (z.atk && z.atk.t < 0.4) k *= 1.3;                       // flare on the strike
  u.k = k * 1.25;
  u.size = (0.1 + Math.min(1.2, k) * 0.07) * (z.type === 'brute' ? 1.3 : 1);
  u.l.set(-0.042, 0, 0).applyMatrix4(z.eyes.matrixWorld); u.r.set(0.042, 0, 0).applyMatrix4(z.eyes.matrixWorld);
}

function makeZombie(game, i) {
  const rnd = mulberry(500 + i * 17);
  const g = new THREE.Group();
  g.visible = false;                              // never added to the scene: crowd.js draws the parts
  const z = {
    g, pos: g.position, vel: new THREE.Vector3(), heading: rnd() * 6.28, scale: 1,
    state: 'dormant', t: 0, hp: 3, phase: rnd() * 6, at: rnd() * 10,
    speedWalk: 1, speedRun: 2, groanT: 2 + rnd() * 6, attackT: 0, stagger: 0, deathT: 0, deathDir: 1, deathSide: 1, wander: rnd() * 6.28,
    limp: { a: 0, v: 0 }, swingL: { a: 0, v: 0 }, swingR: { a: 0, v: 0 }, dash: 0, dashCD: 1 + rnd() * 2, hitSide: 1,
    horde: null, m: null, alertIn: -1, lostT: 0, senseT: rnd() * 0.3, seen: false,
    rnd, eyes: makeEyes(), type: null, def: TYPES.walker,
  };
  setBody(z, 'walker');
  const head0 = new THREE.Vector3(), body0 = new THREE.Vector3();
  z.headTarget = { center: head0, radius: 0.24, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, 3 * d, dir, true) };
  z.bodyTarget = { center: body0, radius: 0.42, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, d, dir, false) };
  z.legTarget = { center: new THREE.Vector3(), radius: 0.3, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, d * 0.7, dir, false, true) };
  return z;
}

// (re)build the skeleton for a type: shared geometries and materials, so this is cheap
function setBody(z, type) {
  const d = TYPES[type], key = d.body === THIN ? 'thin' : d.body === HEAVY ? 'heavy' : type;
  const mat = d.ice ? SIL_ICE : SIL;
  if (z.bodyKey === key && z.bodyMat === mat) return;
  if (z.body) z.g.remove(z.body.pivot);
  z.body = buildBody(d.body, mat); z.bodyKey = key; z.bodyMat = mat;
  z.g.add(z.body.pivot);
  z.body.neck.add(z.eyes);
  z.neck = z.body.neck; z.torso = z.body.spine; z.hips = z.body.hips;
  z.lastS = null; z.heldS = null;
}

// dress a pooled zombie as a type
function applyType(z, type) {
  const d = TYPES[type];
  setBody(z, type);
  z.type = type; z.def = d; z.crawl = !!d.crawl; z.screamed = false; z.hordeGoal = false; z.goalPos = null;
  z.alertIn = -1; z.lostT = 0; z.seen = false; z.biteT = 0;
  z.atk = null; z.dash = 0; z.stagger = 0; z.lastS = null; z.heldS = null;
  z.limp.a = z.limp.v = z.swingL.a = z.swingL.v = z.swingR.a = z.swingR.v = 0;
  z.speedWalk = d.walk * (0.9 + z.rnd() * 0.2); z.speedRun = d.run * (0.9 + z.rnd() * 0.2);
  const s = d.size * (0.95 + z.rnd() * 0.1);
  z.scale = s; z.g.scale.setScalar(s);
  const wide = d.body.wide || 1;
  z.headTarget.radius = 0.24 * s; z.bodyTarget.radius = 0.42 * s * Math.max(1, wide * 0.85); z.legTarget.radius = 0.3 * s;
  const eu = z.eyes.userData; eu.color.set(EYES[type]); eu.glow = 0;
  z.g.visible = true;
}

function shatter(game, z) {
  // frozen zombies burst into ice shards instead of falling
  const g = geo('shard', () => new THREE.TetrahedronGeometry(0.12, 0));
  const mat = new THREE.MeshStandardMaterial({ color: '#bfe6ff', emissive: '#244c66', roughness: 0.15, transparent: true, opacity: 0.9, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(g, mat.clone());
    m.position.copy(z.pos).add(_v.set((Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 1.4, (Math.random() - 0.5) * 0.6));
    m.scale.setScalar(0.6 + Math.random() * 1.4);
    game.scene.add(m);
    shards.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6), spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0), t: 2.5 });
  }
  z.g.visible = false;
  z.state = 'sink'; z.t = 2.9;
}

function hit(game, z, dmg, dir, head, leg) {
  if (z.state === 'dead' || z.state === 'dormant') return;
  if (z.def.ice) dmg *= game.weapons?.current === 'axe' ? 2.2 : 0.5;   // bullets chip the ice, the axe splits it
  z.hp -= dmg;
  // a leg shot on a walker/runner cripples it: it falls and crawls on
  if (leg && !z.crawl && z.hp > 0 && (z.type === 'walker' || z.type === 'runner')) { z.crawl = true; z.speedRun = 1; z.speedWalk = 0.5; z.dash = 0; game.events.emit('zombie', { state: 'hit', type: 'crawler', pos: z.pos.clone() }); }
  z.stagger = 1;
  const local = _v.copy(dir).applyAxisAngle(_u.set(0, 1, 0), -z.heading);
  z.hitSide = local.x > 0 ? 1 : -1;
  z.vel.addScaledVector(_v.set(dir.x, 0, dir.z).normalize(), head ? 1.5 : 2.5);
  game.events.emit('zombie', { state: 'hit', type: z.type, pos: z.pos.clone(), head });
  if (z.m) z.m.hp = Math.max(0, z.hp);
  if (z.hp <= 0) die(game, z, dir, head);
  else z.state = 'chase';
  z.lostT = 0;
  if (z.horde) game.hordes?.provoke(z);                    // the others notice
}

function die(game, z, dir, head) {
  z.state = 'dead'; z.deathT = 0; z.t = 0;
  if (z.m) { z.m.alive = false; z.m.hp = 0; }                  // stays dead: the horde remembers
  // which way it goes down: pushed back → falls backwards; the side it was hit from
  const local = _v.copy(dir).applyAxisAngle(_u.set(0, 1, 0), -z.heading);
  z.deathDir = local.z > 0 ? 1 : -1;
  z.deathSide = local.x > 0 ? -1 : 1;
  z.deathKind = z.crawl ? 'crawl' : z.def.style === 'puppet' ? ((z.dash > 0 || (z.speedNow || 0) > 3) ? 'pitch' : 'cut') : (head ? 'tree' : 'kneel');
  z.dash = 0; z.atk = null;
  z.headTarget.alive = z.bodyTarget.alive = z.legTarget.alive = false;
  game.events.emit('zombie', { state: 'die', type: z.type, pos: z.pos.clone() });
  if (z.def.ice) shatter(game, z);
}

function spawn(game, z, around) {
  // somewhere 30–55 m away, preferably behind the camera so you see them coming, not popping in
  const cam = game.camera; cam.getWorldDirection(_u);
  const w = game.world;
  for (let tries = 0; tries < 12; tries++) {
    const a = Math.atan2(-_u.x, -_u.z) + (z.rnd() - 0.5) * 2.4;       // opposite of view direction
    const r = 30 + z.rnd() * 25;
    const x = around.x + Math.sin(a) * r, zz = around.z + Math.cos(a) * r;
    if (Math.abs(x) > w.size / 2 - 20 || Math.abs(zz) > w.size / 2 - 20 || w.onIce(x, zz)) continue;
    if (w.camp && Math.hypot(x - w.camp.position.x, zz - w.camp.position.z) < 25) continue;   // fire keeps them off
    z.pos.set(x, w.heightAt(x, zz) - 1.8, zz);
    applyType(z, pickType(z.rnd()));
    z.state = 'rise'; z.t = 0; z.hp = z.def.hp; z.stagger = 0; z.vel.set(0, 0, 0);
    z.heading = Math.atan2(around.x - x, around.z - zz);
    z.g.visible = true; z.g.rotation.set(0, z.heading, 0);
    z.headTarget.alive = z.bodyTarget.alive = z.legTarget.alive = true;
    game.events.emit('zombie', { state: 'groan', type: z.type, pos: z.pos.clone() });
    return true;
  }
  return false;
}

export function update(game, dt) {
  const Z = game.zombies, w = game.world;
  if (!game.started || !Z) return;
  const mode = game.settings.zombies;
  const day = game.weather?.daylight ?? 1;
  // daytime: optional stragglers (settings.zombiesDay none|few|many); dawn retreat can be switched off
  const dayMode = game.settings.zombiesDay || 'none';
  const active = mode === 'always' || (mode === 'night' && (day < 0.3 || dayMode !== 'none'));
  const dayCap = day < 0.3 || mode === 'always' ? MAX_ACTIVE : dayMode === 'many' ? 5 : dayMode === 'few' ? 2 : 0;
  // horde nights: every third night more of them rise, faster, and head for the camp
  const night = day < 0.3;
  if (night && !Z.wasNight) {
    Z.nights = (Z.nights || 0) + 1;
    Z.horde = mode !== 'off' && Z.nights % 3 === 0;
    if (Z.horde) { game.survival?.toast?.('SÜRÜ GECESİ — kampı savun, sabaha kadar dayan!'); game.events.emit('horde', { state: 'start' }); }
  }
  if (!night && Z.wasNight && Z.horde) {
    Z.horde = false;
    for (const id of ['rifle', 'shotgun', 'pistol']) if (game.weapons?.state[id]) game.weapons.state[id].reserve += { rifle: 10, shotgun: 12, pistol: 24 }[id];
    game.survival?.toast?.('Şafak söktü, sürüyü atlattın · mermi ödülü');
    game.events.emit('horde', { state: 'end' });
  }
  Z.wasNight = night;
  const maxActive = Z.horde ? POOL : dayCap;
  const player = game.player, onFoot = player?.onFoot;
  const target = onFoot ? player.position : game.vehicle.body.position;
  const up = Z.list.filter(z => z.state !== 'dormant' && z.state !== 'dead' && z.state !== 'sink');
  const alive = up.filter(z => !z.horde), pack = up.length - alive.length;

  // spawn while active, retreat into the snow at dawn / when switched off
  Z.spawnT = (Z.spawnT || 0) - dt;
  if (active && alive.length < maxActive - Math.min(4, pack >> 2) && Z.spawnT <= 0) {
    const free = Z.list.find(z => z.state === 'dormant' && !z.horde);
    if (free && spawn(game, free, target)) {
      Z.spawnT = Z.horde ? 1 + Math.random() : 2 + Math.random() * 2.5;
      if (Z.horde) { free.state = 'rise'; free.hordeGoal = true; }
    }
  }

  updateShards(dt);
  const v = game.vehicle;
  Z.grid.clear();
  for (const z of up) if (!z.horde || z.horde.tier === NEAR) Z.grid.add(z, z.pos.x, z.pos.z);
  Z.strikers = up.reduce((n, z) => n + (z.state === 'attack' && z.atk && z.atk.t < 0.9 ? 1 : 0), 0);
  Z.crowd.begin();
  for (const z of Z.list) {
    if (z.state === 'dormant') continue;
    z.t += dt;
    // a horde in the distance moves as one body: its members only play their walk
    if (z.horde && z.horde.tier !== NEAR && z.state === 'wander') {
      const H = z.horde, m = z.m;
      z.pos.x = H.x + m.ox; z.pos.z = H.z + m.oz; z.pos.y = w.heightAt(z.pos.x, z.pos.z);
      z.heading = H.heading + m.yaw; z.speedNow = (H.speed || 0) * (0.9 + 0.2 * z.rnd.seed / 10);
      animate(game, z, dt); z.g.rotation.set(0, z.heading, 0);
      updateTargets(z); updateEyes(z, dt); Z.crowd.draw(z.body, z.eyes.userData);
      continue;
    }
    const g = z.g;
    const retreat = !z.horde && (!active || (day >= 0.3 && mode === 'night' && game.settings.dawnRetreat !== false && alive.length > dayCap));
    if (retreat && (z.state === 'wander' || z.state === 'chase' || z.state === 'attack')) { z.state = 'sink'; z.t = 0; z.headTarget.alive = z.bodyTarget.alive = z.legTarget.alive = false; }

    if (z.state === 'rise') {                              // out of the snow (see poseRise)
      const dur = riseTime(z), k = Math.min(1, z.t / (dur * 0.65));
      z.pos.y = w.heightAt(z.pos.x, z.pos.z) - 1.7 * (1 - easeOut(k));
      if (z.t >= dur) { z.state = 'wander'; z.t = 0; }
      animate(game, z, dt);
    } else if (z.state === 'dead') {
      z.deathT += dt;
      z.pos.addScaledVector(z.vel, dt); z.vel.multiplyScalar(1 - Math.min(1, dt * 4));
      z.pos.y = w.heightAt(z.pos.x, z.pos.z);
      animate(game, z, dt);
      if (z.deathT > 10) { z.state = 'sink'; z.t = 0; }
    } else if (z.state === 'sink') {
      z.pos.y -= dt * 0.6;
      if (z.t > 3) { z.state = 'dormant'; z.horde = z.m = null; g.visible = false; }
    } else {
      // --- brain ---
      const soldier = game.military?.nearestSoldier?.(z.pos, 30);
      const tgt = soldier && soldier.root.position.distanceTo(z.pos) < Math.hypot(target.x - z.pos.x, target.z - z.pos.z) ? soldier.root.position : target;
      const dx = tgt.x - z.pos.x, dz = tgt.z - z.pos.z;
      const onCar = !onFoot && tgt === target, dist = onCar ? v.gap(z.pos) + 0.9 : Math.hypot(dx, dz);     // to the bodywork, not to the middle of the car
      const heard = Z.noise && game.time - Z.noise.t < 8 && Z.noise.pos.distanceTo(z.pos) < 130;
      // screamers shriek once when they spot you and call everything within 150 m
      if (z.horde) sense(game, z, dist, onFoot, dt);
      if (z.type === 'screamer' && !z.screamed && !z.crawl && dist < 40 && (!z.horde || z.state === 'chase') && (z.state === 'wander' || z.state === 'chase')) {
        z.screamed = true; z.state = 'scream'; z.t = 0;
        game.events.emit('zombie', { state: 'scream', type: 'screamer', pos: z.pos.clone() });
        Z.noise = { pos: z.pos.clone(), t: game.time };
        for (const o of Z.list) if (o !== z && o.state === 'wander' && o.pos.distanceTo(z.pos) < 150) { if (o.horde) Z.alert(o, 0.3 + o.pos.distanceTo(z.pos) * 0.02); else o.state = 'chase'; }
        game.hordes?.noise(z.pos.x, z.pos.z, 150);
      }
      if (z.state === 'scream') {
        if (z.t > 2) z.state = 'chase';
        z.speedNow = 0;
        animate(game, z, dt);
        g.rotation.set(0, z.heading, 0);
        updateTargets(z); updateEyes(z, dt); Z.crowd.draw(z.body, z.eyes.userData);
        continue;
      }
      if (z.hordeGoal && z.state === 'wander') z.state = 'chase';
      if (!z.horde && z.state === 'wander' && (dist < 60 || heard || z.t > 6)) { z.state = 'chase'; game.events.emit('zombie', { state: 'groan', type: z.type, pos: z.pos.clone() }); }
      if (!z.horde && z.state === 'chase' && dist > 140 && !heard) z.state = 'wander';
      let goal = null, speed = 0;
      const puppet = z.def.style === 'puppet';
      if (z.state === 'wander' && z.horde) {                // keep your place in the walking horde
        const H = z.horde, gx = H.x + z.m.sx - z.pos.x, gz = H.z + z.m.sz - z.pos.z, gd = Math.hypot(gx, gz);
        if (gd > 1.2) { goal = _v.set(z.pos.x + gx + Math.sin(H.heading) * 3, 0, z.pos.z + gz + Math.cos(H.heading) * 3); speed = Math.min(z.speedWalk * 1.3, (H.speed || 0) + gd * 0.12); }
      } else if (z.state === 'wander') {
        z.wander += (z.rnd() - 0.5) * dt * 0.8;
        // they drift towards you even when they have not noticed you yet
        goal = _v.set(z.pos.x + Math.sin(z.wander) * 5 + dx / Math.max(1, dist) * 4, 0, z.pos.z + Math.cos(z.wander) * 5 + dz / Math.max(1, dist) * 4);
        speed = z.speedWalk * 0.6;
      } else if (z.state === 'chase' || z.state === 'attack') {
        goal = !z.horde && heard && dist > 60 ? Z.noise.pos : tgt;
        // a horde spreads out while it closes in and comes at you from several sides
        if (z.horde && dist > 3) { const side = ((z.m.i % 5) - 2) * Math.min(5, dist * 0.22) / Math.max(1, Math.hypot(dx, dz)); goal = _v.set(goal.x - dz * side, 0, goal.z + dx * side); }
        if (z.goalPos && dist > 40) goal = z.goalPos;          // sent at the base: march there
        if (z.hordeGoal && dist > 45 && w.camp) goal = w.camp.position;   // the horde marches on the camp
        speed = dist < 0.95 ? 0 : z.speedRun;   // close enough to swing
        if (z.horde) speed *= game.hordes.vigour;            // sluggish by day
        if (!onCar && dist < 2.3 && Z.strikers >= MAX_STRIKERS && z.state !== 'attack') speed = dist < 1.7 ? 0 : speed * 0.4;   // wait for a gap
        // dashes: puppets get yanked forward every few seconds; everyone throws itself at you up close
        z.dashCD -= dt;
        if (!z.crawl && speed > 0 && z.dash <= 0) {
          if (dist > 2.5 && dist < 7 && z.dashCD < 1.2) { z.dash = 0.55; z.dashCD = 3 + z.rnd() * 2; game.events.emit('zombie', { state: 'attack', type: z.type, pos: z.pos.clone() }); }
          else if (puppet && z.dashCD <= 0) { z.dash = 0.5 + z.rnd() * 0.3; z.dashCD = 1.8 + z.rnd() * 1.6; }
        }
      }
      if (z.dash > 0) { z.dash -= dt; speed = Math.min(speed * (puppet ? 2.4 : 1.8), 7.5); }
      else if (puppet && !z.crawl) speed *= z.state === 'wander' ? 1 : 0.8;
      else if (!z.crawl && speed > 0) speed *= (0.35 + 1.3 * Math.max(0, Math.sin(z.phase))) / 0.76;   // heap: lurches on every step
      // attack: lunge and strike (on foot) or pound on the truck
      const reach = 1.35;
      z.attackT -= dt;
      if (dist < reach && z.state !== 'wander') {
        z.state = 'attack';
        if (z.attackT <= 0 && (onCar || tgt !== target || Z.strikers < MAX_STRIKERS)) {
          Z.strikers++;
          const heap = z.def.style === 'heap' && !z.crawl;
          z.attackT = heap ? 1.15 : 0.85;
          z.atk = { t: 0, kind: z.crawl ? 'bite' : heap ? (z.rnd() < 0.6 ? 'hammer' : 'sweep') : (z.rnd() < 0.5 ? 'slam' : 'grab') };
          game.events.emit('zombie', { state: 'attack', type: z.type, pos: z.pos.clone() });
          z.biteT = { hammer: 0.55, sweep: 0.4, slam: 0.22, grab: 0.18, bite: 0.25 }[z.atk.kind];   // the blow lands with the animation
        }
      } else if (z.state === 'attack') z.state = 'chase';
      if (z.biteT > 0) {
        z.biteT -= dt;
        if (z.biteT <= 0 && z.state === 'attack' && dist < reach + 0.4) {
          if (tgt !== target && soldier) soldier.hit.onHit?.(z.def.bite / 12, soldier.hit.center, null, 'zombie');
          else if (onFoot) {
            player.damage?.(z.def.bite, 'zombie');
            if (z.def.push) {                         // the brute knocks you back
              const k = z.def.push / Math.max(0.5, dist);
              player.position.x += (target.x - z.pos.x) * k * 0.5; player.position.z += (target.z - z.pos.z) * k * 0.5;
              game.events.emit('impact', { strength: 0.5, pos: player.position.clone() });
            }
          }
          else if (game.survival) { game.survival.health = Math.max(0, game.survival.health - 3); game.events.emit('zombie', { state: 'hit', type: z.type, pos: z.pos.clone() }); }
        }
      }

      // steer and move (the puppet turns in jerks too)
      if (goal) {
        const want = Math.atan2(goal.x - z.pos.x, goal.z - z.pos.z);
        let d = want - z.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
        z.heading += d * Math.min(1, dt * (puppet ? 4 : 2.2));
      }
      const sp = speed * (1 - z.stagger * 0.8);
      z.pos.x += Math.sin(z.heading) * sp * dt + z.vel.x * dt;
      z.pos.z += Math.cos(z.heading) * sp * dt + z.vel.z * dt;
      z.vel.multiplyScalar(1 - Math.min(1, dt * 5));
      for (const t of w.collidersNear(z.pos.x, z.pos.z)) {
        const ex = z.pos.x - t.x, ez = z.pos.z - t.z, ed = Math.hypot(ex, ez), min = t.r + 0.35;
        if (ed < min && ed > 1e-4) { z.pos.x += ex / ed * (min - ed); z.pos.z += ez / ed * (min - ed); }
      }
      z.pos.y = w.heightAt(z.pos.x, z.pos.z);
      z.speedNow = sp;

      // shoulder to shoulder, never inside each other
      Z.grid.each(z.pos.x, z.pos.z, 1.6, o => {
        if (o === z) return;
        const ex = z.pos.x - o.pos.x, ez = z.pos.z - o.pos.z, min = 0.42 * (z.scale + o.scale), ed = Math.hypot(ex, ez);
        if (ed < min && ed > 1e-4) { const k = (min - ed) / ed * Math.min(1, dt * 7); z.pos.x += ex * k; z.pos.z += ez * k; }
      });
      if (onFoot) { const ex = z.pos.x - target.x, ez = z.pos.z - target.z, ed = Math.hypot(ex, ez); if (ed < 0.75 && ed > 1e-4) { z.pos.x += ex / ed * (0.75 - ed); z.pos.z += ez / ed * (0.75 - ed); } }

      // the car: a solid box, deadly when it moves fast; every body costs it some speed
      const gap = v.gap(z.pos, _push);
      if (gap < 0.3 && Math.abs(v.speed) <= 4) { z.pos.x += _push.x * (0.3 - gap); z.pos.z += _push.z * (0.3 - gap); }
      if (gap < 0.35 && Math.abs(v.speed) > 4) {
        const heavy = 1300 / (v.mass || 1300);
        z.vel.copy(v.velocity).multiplyScalar(0.8); z.vel.y = 0;
        z.hp = 0; die(game, z, v.velocity.clone().normalize(), false);
        game.events.emit('impact', { strength: Math.min(1, Math.abs(v.speed) / 15) * (0.15 + 0.3 * heavy), pos: z.pos.clone() });
        v.velocity.multiplyScalar(1 - Math.min(0.2, 0.06 * heavy));
      }

      // groans now and then
      z.groanT -= dt;
      if (z.groanT <= 0) { z.groanT = 4 + z.rnd() * 6; game.events.emit('zombie', { state: z.crawl && z.rnd() < 0.5 ? 'drag' : 'groan', type: z.crawl ? 'crawler' : z.type, pos: z.pos.clone() }); }

      animate(game, z, dt);
      // footprints
      z.stepAcc = (z.stepAcc || 0) + sp * dt;
      if (z.stepAcc > 0.7) { z.stepAcc = 0; game.tracks?.add(z.pos.x, z.pos.z, z.heading + Math.PI, 'boot'); }
    }
    g.rotation.set(0, z.heading, 0);
    updateTargets(z);
    updateEyes(z, dt);
    if (z.g.visible) Z.crowd.draw(z.body, z.eyes.userData);
  }
  Z.crowd.end(game);
}

// Eyes and ears of a horde member, a few times a second. Whoever notices you rouses its neighbours,
// so alarm runs through the horde like a wave instead of switching everyone on at once.
function sense(game, z, dist, onFoot, dt) {
  const Z = game.zombies, H = z.horde;
  if (z.alertIn >= 0 && z.state === 'wander') {
    z.alertIn -= dt;
    if (z.alertIn < 0) {
      z.state = 'chase'; z.t = 0; z.lostT = Math.min(0, z.lostT); z.dashCD = 0.5 + z.rnd() * 2; H.mood = 'hunt'; H.urgent = true;
      game.events.emit('zombie', { state: 'alert', type: z.type, pos: z.pos.clone() });
      Z.grid.each(z.pos.x, z.pos.z, 14, o => { if (o.horde === H && o !== z) { const d = o.pos.distanceTo(z.pos); if (d < 14) Z.alert(o, 0.2 + d * 0.08 + o.rnd() * 0.3); } });
    }
  }
  z.senseT -= dt;
  if (z.senseT <= 0) {
    z.senseT = 0.25 + z.rnd() * 0.15;
    const p = game.player, v = game.vehicle, night = (game.weather?.daylight ?? 1) < 0.3, k = game.hordes.senses;
    const loud = onFoot ? (p.running ? 16 : p.moving ? 7 : 2) : v.engine?.on ? 22 + 45 * (v.rpm || 0) : 3;
    const far = (onFoot ? (night ? 30 + (p.torch?.intensity > 0 ? 14 : 0) : 48) : night ? (v.lightsOn ? 70 : 34) : 60) * k;
    z.seen = dist < loud * Math.max(0.7, k);
    if (!z.seen && dist < far) {
      const t = onFoot ? p.position : v.body.position, a = Math.atan2(t.x - z.pos.x, t.z - z.pos.z) - z.heading;
      z.seen = (dist < 8 || z.state !== 'wander' || Math.cos(a) > -0.3) && clearView(game.world, z.pos, t);
    }
    if (z.seen) Z.alert(z, 0.15 + z.rnd() * 0.5);
  }
  if (z.state === 'chase') { z.lostT = z.seen ? Math.min(0, z.lostT) : z.lostT + dt; if (z.lostT > 14 || dist > 190) { z.state = 'wander'; z.alertIn = -1; } }
}
function clearView(w, a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4);
  for (let i = 1; i < n; i++) { const k = i / n; if (a.y + 1.6 + (b.y - a.y) * k < w.heightAt(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k) + 0.2) return false; }
  return true;
}

function updateTargets(z) {
  z.g.updateMatrixWorld(true);                    // skeleton matrices for the crowd renderer and the hit spheres
  z.neck.getWorldPosition(z.headTarget.center); z.headTarget.center.y += 0.15 * z.scale;
  z.torso.getWorldPosition(z.bodyTarget.center); z.bodyTarget.center.y += 0.3 * z.scale;
  z.hips.getWorldPosition(z.legTarget.center); z.legTarget.center.y -= 0.4 * z.scale;
}

// ---------- animation ----------
const riseTime = z => z.def.style === 'puppet' ? 1.9 : 2.3;

function animate(game, z, dt) {
  const adt = game.anim ? game.anim.gate(z, dt) : dt;      // far away / low animation rate: hold the pose
  if (z.atk) z.atk.t += dt;
  z.stagger = Math.max(0, z.stagger - dt * 1.8);
  if (!adt) return;
  z.at += adt;
  const d = z.def, puppet = d.style === 'puppet', sp = z.speedNow || 0;
  z.phase += adt * (2.2 + sp * (puppet ? 1.45 : 1.0));
  // pendulums: the puppet's dead arm, the heap's heavy swinging arms
  const pend = (p, drive, k, c) => { p.v += (-k * p.a - c * p.v + drive) * adt; p.a += p.v * adt; if (Math.abs(p.a) > 1.1) { p.a = Math.sign(p.a) * 1.1; p.v *= -0.3; } };
  const acc = (sp - (z.spPrev || 0)) / Math.max(adt, 1e-3); z.spPrev = sp;
  pend(z.limp, -acc * 0.25 + Math.sin(z.phase) * 4 * Math.min(1, sp), 22, 2.2);
  const sw = Math.min(1, sp / 1.2);
  pend(z.swingL, Math.sin(z.phase) * 9 * sw, 16, 3.2); pend(z.swingR, -Math.sin(z.phase) * 9 * sw, 16, 3.2);

  let S, held = false;
  const st = z.state;
  if (st === 'rise') S = puppet ? risePuppet(z) : riseHeap(z);
  else if (st === 'dead') S = puppet && z.deathKind !== 'crawl' ? diePuppet(z) : dieHeap(z);
  else if (z.crawl) S = z.atk && z.atk.t < 0.7 ? crawl(z, true) : crawl(z, false);
  else if (st === 'scream') S = scream(z);
  else if (z.atk && z.atk.t < (puppet ? 0.8 : 1.1)) S = puppet ? attackPuppet(z) : attackHeap(z);
  else S = puppet ? movePuppet(z, sp) : moveHeap(z, sp);

  // stop motion: the puppet only updates its pose a few times a second (faster while dashing / striking)
  if (puppet && st !== 'dead' && st !== 'rise') {
    const fps = z.dash > 0 || z.atk?.t < 0.8 ? 20 : d.fps;
    const q = Math.floor((z.at + z.rnd.seed) * fps);
    if (q === z.q && z.heldS && z.heldState === st) { S = { ...z.heldS, aR: S.aR }; held = true; }   // the dead arm keeps swinging
    else { z.q = q; z.heldS = S; z.heldState = st; }
  }
  // getting shot: the puppet freezes for a beat then snaps back, the heap staggers
  if (z.stagger > 0 && st !== 'dead') {
    const k = z.stagger;
    if (puppet) {
      if (k > 0.85 && z.lastS) S = z.lastS;
      else { S = { ...S, lean: (S.lean || 0) - 0.65 * k, nZ: (S.nZ || 0) + z.hitSide * 0.9 * k, nX: (S.nX || 0) - 0.4 * k, aL: [S.aL[0] + 0.9 * k, S.aL[1] + 0.4 * k, S.aL[2], S.aL[3]] }; }
    } else {
      S = { ...S, lean: (S.lean || 0) - 0.45 * k, roll: (S.roll || 0) + z.hitSide * 0.25 * k, nX: (S.nX || 0) - 0.5 * k, aL: [S.aL[0] + 0.6 * k, S.aL[1] + 0.3 * k, S.aL[2], 0], aR: [S.aR[0] + 0.6 * k, S.aR[1] + 0.3 * k, S.aR[2], 0] };
    }
  }
  // state changes blend over 0.12 s: snappy, never teleporting
  if (z.animState !== st || z.animAtk !== !!z.atk) { z.blendFrom = z.lastS; z.blendT = 0; z.animState = st; z.animAtk = !!z.atk; }
  if (z.blendFrom && z.blendT < 0.12 && !held) { z.blendT += adt; S = lerpPose(z.blendFrom, S, Math.min(1, z.blendT / 0.12)); }
  z.lastS = S;
  applyPose(z.body, S);
}

// --- KUKLA ---
function movePuppet(z, sp) {
  const t = z.at, ph = z.phase, s = Math.sin(ph), amp = Math.min(1.1, sp / 1.4), dash = z.dash > 0 ? 1 : 0;
  if (sp < 0.15) {                     // hanging on its strings, swaying, twitching
    return {
      lL: [0.05, -0.1], lR: [-0.08, -0.05], bob: 0.03 + Math.sin(t * 1.3) * 0.02, lean: 0.1 + Math.sin(t * 0.9) * 0.08, roll: Math.sin(t * 0.7) * 0.15,
      twist: snap(t, 1.5, 1) * 0.2, nX: 0.3, nZ: 1.2 + snap(t, 2, 2) * 0.2, nY: snap(t, 1.2, 3) * 0.4, jaw: 0.2 + Math.abs(snap(t, 3, 4)) * 0.5,
      aL: [-0.6 + snap(t, 2.5, 5) * 0.6, 0.2 + snap(t, 2, 6) * 0.2, 0.3, 0], aR: [z.limp.a, 0.08, 0.05, 0],
    };
  }
  return {
    lL: [-0.6 * s * amp, -0.12 + 0.5 * Math.max(0, -s) * amp], lR: [0.6 * s * amp, -0.12 + 0.5 * Math.max(0, s) * amp],   // knees lock backwards
    bob: 0.02, lean: 0.15 + dash * 0.45 + snap(t, 2, 1) * 0.15, roll: s * 0.22, twist: snap(t, 3, 2) * 0.2,
    nX: 0.25 - dash * 0.5, nZ: 1.25 - dash * 0.7 + snap(t, 2.5, 3) * 0.15, nY: snap(t, 1.5, 4) * 0.3, jaw: 0.25 + dash * 0.5 + Math.abs(snap(t, 4, 5)) * 0.4,
    aL: dash ? [-1.7, 0.3, 0.2, -0.3] : [-2.0 + snap(t, 3, 6) * 0.45, 0.25 + snap(t, 2, 7) * 0.2, 0.15, -0.2],
    aR: [dash ? z.limp.a - 1.2 : z.limp.a, 0.08, 0.05, 0],
  };
}
function attackPuppet(z) {
  const t = z.atk.t;
  if (z.atk.kind === 'grab') {          // arms jab forward again and again, head snapping in to bite
    const j = Math.abs(Math.sin(t * 16));
    return { lL: [-0.3, -0.1], lR: [0.25, -0.1], lean: 0.35 + j * 0.25, roll: snap(t, 10, 1) * 0.1, nX: -0.3 - j * 0.3, nZ: 0.5, jaw: 0.3 + j * 0.8,
      aL: [-1.6 - j * 0.2, 0.15, 1.2 - j * 1.1, -0.5], aR: [-1.5 - (1 - j) * 0.2, 0.15, 0.2 + j * 1.0, -0.5] };
  }
  // slam: both arms jerk up overhead, then come down at once
  const up = t < 0.2, k = up ? Math.min(1, t / 0.06) : Math.min(1, (t - 0.2) / 0.06);
  const ax = up ? mix(-0.6, -3.0, k) : mix(-3.0, -0.5, k);
  return { lL: [-0.25, -0.1], lR: [0.2, -0.1], lean: up ? -0.15 : 0.5 * k, roll: snap(t, 8, 1) * 0.12, nX: up ? -0.3 : 0.4, nZ: 1.1 + snap(t, 9, 2) * 0.3, jaw: up ? 0.9 : 0.2,
    aL: [ax, 0.2, 0.1, 0], aR: [ax + 0.15, 0.2, 0.1, 0] };
}
function scream(z) {                    // head thrown back, jaw wide, arms spread and shaking
  const t = z.t, v = Math.sin(t * 60) * 0.04;
  return { lL: [-0.1, -0.1], lR: [0.1, -0.1], lean: -0.25 + v, roll: v, nX: -1.05 + v * 2, nZ: snap(t, 6, 1) * 0.15, jaw: 1.1,
    aL: [-2.3 + v * 3, 0.9, 0.3, 0.5], aR: [-2.2 - v * 3, 0.95, 0.3, 0.5] };
}
// lifted out of the snow like a marionette: limp and dangling, then snaps upright
function risePuppet(z) {
  const t = z.t;
  if (t < 1.45) return { lL: [0.15, 0.25], lR: [0.05, 0.35], hipY: 1.0, lean: 0.55, roll: Math.sin(t * 2) * 0.1, nX: 1.1, nZ: 0.5, jaw: 0.4, aL: [0.15, 0.15, 0.2, 0], aR: [0.05, 0.1, 0.15, 0] };
  return { lL: [0, -0.1], lR: [0, -0.1], lean: 0.05, nX: 0.2, nZ: 1.3, jaw: 0.6, aL: [-2.1, 0.3, 0.1, 0], aR: [z.limp.a, 0.1, 0, 0] };
}
function diePuppet(z) {
  const t = z.deathT;
  if (z.deathKind === 'pitch') {        // cut down mid-dash: momentum throws it face-first into the snow, limbs splay
    const k = easeIn(clamp01(t / 0.45)), tw = t > 0.5 ? Math.sin(t * 19) * Math.exp(-t * 1.2) * 0.3 : 0;
    return { lL: [mix(-0.3, -0.05, k), mix(0.6, 0.1, k)], lR: [mix(0.3, -0.15, k), mix(0.4, 0.25, k)], hipY: 0.95,
      lean: mix(0.4, 0.1, k), nX: mix(0.2, 0.1, k), nY: k * 0.9, nZ: 0.4, jaw: 0.7,
      aL: [mix(-1.7, -0.4, k), mix(0.3, 1.3, k), 0.3, 0], aR: [mix(-1.2, -2.5, k) + tw, mix(0.2, 0.5, k), 0.8 + tw, 0.4],
      pX: k * 1.48, pY: k * 0.13 };
  }
  // strings cut: drops straight down into a heap, a small bounce, then slumps over
  const k = clamp01(t / 0.22), dd = easeIn(k), bounce = t > 0.22 ? Math.exp(-(t - 0.22) * 9) * Math.abs(Math.sin((t - 0.22) * 30)) * 0.06 : 0;
  const tip = easeIn(clamp01((t - 0.9) / 0.7));
  return {
    lL: [mix(0, -1.45, dd), mix(0, 2.7, dd)], lR: [mix(0, -1.3, dd), mix(0, 2.6, dd)], hipY: mix(1.0, 0.2, dd) + bounce,
    lean: mix(0.1, 1.25, dd), roll: mix(0, 0.3, dd), nX: mix(0.2, 1.1, dd), nZ: mix(1.2, 0.6, dd), jaw: 0.5,
    aL: [mix(-2, 0.2, dd), 0.3, 0.1, 0], aR: [mix(0, 0.3, dd), 0.2, 0.05, 0],
    pZ: z.deathSide * tip * 1.2, pY: tip * 0.1,
  };
}

// --- YIĞIN ---
function moveHeap(z, sp) {
  const t = z.at, ph = z.phase, s = Math.sin(ph), amp = Math.min(1, sp / 1.2);
  if (sp < 0.15) {                     // hunched, heaving breath, head hanging
    const b = Math.sin(t * 1.6);
    return { lL: [-0.15, 0.4], lR: [0.1, 0.35], bob: -0.04 + b * 0.015, lean: 0.55 + b * 0.04, roll: Math.sin(t * 0.5) * 0.06, nX: 0.75 + nz(t, 2) * 0.1, nZ: Math.sin(t * 0.4) * 0.2, jaw: 0.3 + b * 0.1,
      aL: [-0.3 + z.swingL.a, 0.25, 0.3, 0], aR: [-0.25 + z.swingR.a, 0.25, 0.25, 0] };
  }
  const dash = z.dash > 0 ? 1 : 0;
  return {
    lL: [-0.5 * s * amp, 0.35 + 0.7 * Math.max(0, -s) * amp], lR: [0.5 * s * amp, 0.35 + 0.7 * Math.max(0, s) * amp],
    bob: Math.abs(Math.cos(ph)) * 0.06 - 0.06, lean: 0.45 + s * s * 0.2 * amp + dash * 0.3, roll: s * 0.32 * amp, twist: -s * 0.25 * amp,
    nX: 0.7 - dash * 0.6 + nz(t, 2) * 0.1, nZ: s * 0.3 * amp, jaw: 0.3 + dash * 0.5 + Math.abs(nz(t * 2, 3)) * 0.3,
    aL: dash ? [-1.6, 0.5, 0.4, 0] : [z.swingL.a - 0.25, 0.22, 0.25, 0], aR: dash ? [-1.7, 0.5, 0.4, 0] : [z.swingR.a - 0.25, 0.22, 0.25, 0],
  };
}
function attackHeap(z) {
  const t = z.atk.t;
  if (z.atk.kind === 'sweep') {         // crushing hug: both arms swing wide and slam together
    const k = t < 0.3 ? easeOut(t / 0.3) : 1, c = t < 0.3 ? 0 : easeIn(clamp01((t - 0.3) / 0.15));
    return { lL: [-0.3, 0.5], lR: [0.25, 0.45], lean: mix(0.3, 0.7, c), twist: Math.sin(t * 9) * 0.1, nX: 0.2, jaw: 0.8,
      aL: [-1.45, mix(0.2, 1.4, k) - 1.6 * c, 0.5, 0], aR: [-1.5, mix(0.2, 1.4, k) - 1.6 * c, 0.5, 0] };
  }
  // sledgehammer: rears up with both arms overhead, then brings them down with its whole weight
  const up = t < 0.5, k = up ? easeOut(t / 0.5) : easeIn(clamp01((t - 0.5) / 0.1));
  const ax = up ? mix(-0.6, -3.0, k) : mix(-3.0, -0.45, k);
  return { lL: [-0.35, 0.5], lR: [0.3, 0.4], bob: up ? 0 : -0.12 * k, lean: up ? mix(0.5, -0.3, k) : mix(-0.3, 0.9, k), nX: up ? -0.4 : 0.6, jaw: up ? 0.9 : 0.4,
    aL: [ax, 0.1, 0.35, 0], aR: [ax, 0.1, 0.35, 0] };
}
// claws its way out: arms first, then heaves itself up off its knees
function riseHeap(z) {
  const t = z.t;
  if (t < 1.3) {
    const c = Math.sin(t * 7);
    return { lL: [0.05, 1.6], lR: [-0.05, 1.6], hipY: 0.45, lean: 0.6, nX: -0.3, jaw: 0.7, aL: [-2.7 + c * 0.4, 0.3, 0.6 + c * 0.3, 0], aR: [-2.7 - c * 0.4, 0.3, 0.6 - c * 0.3, 0] };
  }
  const k = easeOut(clamp01((t - 1.3) / 0.9));
  return { lL: [mix(0.05, -0.15, k), mix(1.6, 0.4, k)], lR: [mix(-0.05, 0.1, k), mix(1.6, 0.35, k)], lean: mix(0.9, 0.55, k), nX: mix(0.3, 0.75, k), jaw: 0.4,
    aL: [mix(-0.6, -0.3, k), 0.25, 0.3, 0], aR: [mix(-0.6, -0.25, k), 0.25, 0.25, 0] };
}
function dieHeap(z) {
  const t = z.deathT;
  if (z.deathKind === 'crawl') {       // goes still on its face, one last reach
    const k = easeOut(clamp01(t / 0.6));
    const S = crawl(z, false, 0); S.nX = mix(S.nX, 0.2, k); S.aL = [mix(S.aL[0], -2.9, k), 0.3, 0.1, 0]; S.aR = [mix(S.aR[0], -1.6, k), 0.4, 0.4, 0]; S.jaw = 0.6;
    return S;
  }
  if (z.deathKind === 'tree') {        // head shot: stiff as a board, falls straight backwards, arms flung up
    const k = easeIn(clamp01(t / 0.85)), land = t > 0.85 ? Math.exp(-(t - 0.85) * 8) * Math.sin((t - 0.85) * 25) * 0.05 : 0;
    return { lL: [0, 0.05], lR: [0.05, 0.05], hipY: 0.92, lean: -0.1 * k, nX: mix(0.6, -0.5, k), jaw: 0.8,
      aL: [mix(-0.4, -2.6, k), mix(0.2, 0.6, k), 0.2, 0], aR: [mix(-0.4, -2.4, k), mix(0.2, 0.7, k), 0.2, 0],
      pX: -k * 1.5 + land, pY: k * 0.18 };
  }
  // knees buckle → kneels and sways → topples onto its side
  const kneel = easeIn(clamp01(t / 0.45)), sway = t > 0.45 && t < 1.4 ? Math.sin((t - 0.45) * 7) * 0.12 * (1.4 - t) : 0;
  const tip = easeIn(clamp01((t - 1.3) / 0.6));
  return {
    lL: [mix(-0.2, 0.05, kneel), mix(0.3, 1.6, kneel)], lR: [mix(0.2, -0.05, kneel), mix(0.3, 1.6, kneel)], hipY: mix(0.9, 0.45, kneel),
    lean: mix(0.45, 0.35, kneel) + tip * 0.3, roll: sway, nX: mix(0.6, 1.0, kneel), nZ: tip * 0.5 * z.deathSide, jaw: 0.6,
    aL: [mix(-0.4, 0.05, kneel) + tip * 0.25, 0.15 - tip * 0.3, 0.15, 0], aR: [mix(-0.4, 0.1, kneel) - tip * 0.4, 0.15 - tip * 0.3, 0.15 + tip * 0.6, 0],
    pZ: z.deathSide * (tip * 1.4 + sway), pY: tip * 0.2,
  };
}
// face down in the snow, pulling itself along with its arms, legs dragging
function crawl(z, biting, spOverride) {
  const ph = z.phase, s = Math.sin(ph), t = z.at;
  if (biting) {
    const j = Math.abs(Math.sin(z.atk.t * 12));
    return { lL: [0.05, 0.15], lR: [0, 0.2], hipY: 0.95, nX: -1.3 - j * 0.3, jaw: 0.2 + j * 0.9,
      aL: [-2.5 + j * 0.3, 0.3, 0.8, -0.5], aR: [-2.4 - j * 0.3, 0.35, 0.8, -0.5], pX: 1.42, pY: 0.16, pZo: -0.95 };
  }
  return {
    lL: [0.05 + Math.sin(ph * 0.5) * 0.06, 0.15], lR: [-0.02, 0.25], hipY: 0.95, roll: s * 0.12, twist: s * 0.1,
    nX: -1.1 + nz(t, 1) * 0.15, nZ: Math.sin(ph * 0.5) * 0.2, jaw: Math.max(0, Math.sin(ph * 2)) * 0.4,
    aL: [-2.95 + Math.max(0, s) * 1.0, 0.3, 0.4 + Math.max(0, -s) * 0.9, -0.4], aR: [-2.95 + Math.max(0, -s) * 1.0, 0.3, 0.4 + Math.max(0, s) * 0.9, -0.4],
    pX: 1.42, pY: 0.16, pZo: -0.95,
  };
}

function updateShards(dt) {
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    s.t -= dt; s.v.y -= 9.8 * dt;
    s.m.position.addScaledVector(s.v, dt);
    s.m.rotation.x += s.spin.x * dt; s.m.rotation.y += s.spin.y * dt;
    if (s.m.position.y < 0 && s.v.y < 0) { s.v.multiplyScalar(0.3); s.v.y = Math.abs(s.v.y) * 0.3; }
    s.m.material.opacity = Math.min(0.9, s.t);
    if (s.t <= 0) { s.m.parent?.remove(s.m); s.m.material.dispose(); shards.splice(i, 1); }
  }
}

// smooth pseudo-noise and jerky "snap" values (a new random value `rate` times a second)
const nz = (t, s) => Math.sin(t * 1.7 + s) * 0.5 + Math.sin(t * 3.13 + s * 2.1) * 0.3 + Math.sin(t * 7.37 + s * 3.7) * 0.2;
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const snap = (t, rate, s) => hash(Math.floor(t * rate) + s * 97) * 2 - 1;
const mix = (a, b, k) => a + (b - a) * k, clamp01 = k => Math.max(0, Math.min(1, k));
const easeIn = k => k * k, easeOut = k => 1 - Math.pow(1 - k, 3);
function mulberry(a) {
  const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.seed = (a % 1000) / 100;
  return f;
}
