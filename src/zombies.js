import * as THREE from 'three';
import { loadLibrary, makeCharacter, PALETTES } from './charanim.js';

// Zombie mode. Setting game.settings.zombies: 'night' (default) | 'always' | 'off'.
// Zombies climb out of the snow out of sight, shamble around, and chase what they hear or see.
// Head shots kill at once, body shots take three. The truck runs them over.
const POOL = 10, MAX_ACTIVE = 8;
// look: pitch-black silhouettes, only the glowing eyes give them away (eye colour tells the type)
const SIL = '#050608', SIL_ICE = '#0a1620';
const EYES = { walker: '#ff3b1f', runner: '#ff0f0f', brute: '#ff6a00', screamer: '#f2eeff', frozen: '#58d8ff', crawler: '#b6ff3c' };
// walker: the classic · runner: fast and fragile · brute: huge, slow, knocks you down
// screamer: shrieks to call every zombie nearby · frozen: ice body, bullets bounce, the axe shatters it
// crawler: drags itself along the ground (also what a leg-shot walker becomes)
const TYPES = {
  walker:   { w: 40, hp: 3, walk: 1.0, run: 2.5, size: 1,    bite: 14 },
  runner:   { w: 22, hp: 2, walk: 1.3, run: 4.7, size: 0.95, bite: 11, thin: 0.85 },
  brute:    { w: 10, hp: 9, walk: 0.8, run: 1.9, size: 1.38, bite: 28, wide: 1.25, push: 2.5 },
  screamer: { w: 10, hp: 2, walk: 1.1, run: 2.9, size: 1.02, bite: 9,  thin: 0.8 },
  frozen:   { w: 12, hp: 4, walk: 0.9, run: 2.1, size: 1.05, bite: 16, ice: true },
  crawler:  { w: 6,  hp: 2, walk: 0.6, run: 1.3, size: 1,  bite: 9,  crawl: true },
};
function pickType(r) {
  let x = r * Object.values(TYPES).reduce((a, t) => a + t.w, 0);
  for (const [k, t] of Object.entries(TYPES)) { x -= t.w; if (x <= 0) return k; }
  return 'walker';
}
const shards = [];
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), WHITE = new THREE.Color('#ffffff');

export function init(game) {
  game.settings = game.settings || {};
  if (!game.settings.zombies) game.settings.zombies = 'night';
  const list = [];
  for (let i = 0; i < POOL; i++) list.push(makeZombie(game, i));
  const targets = [];
  for (const z of list) targets.push(z.headTarget, z.bodyTarget, z.legTarget);
  game.zombies = { list, targets, noise: null, spawnAt: (pos, goal) => {
      const free = list.find(z => z.state === 'dormant'); if (!free) return null;
      applyType(free, pickType(free.rnd())); free.hp = free.def.hp;
      free.pos.set(pos.x, game.world.heightAt(pos.x, pos.z) - 1.8, pos.z); free.state = 'rise'; free.t = 0; free.vel.set(0, 0, 0);
      free.g.visible = true; free.headTarget.alive = free.bodyTarget.alive = free.legTarget.alive = true;
      free.goalPos = goal ? new THREE.Vector3(goal.x, 0, goal.z) : null; return free;
    }, setType: (z, t) => { applyType(z, t); z.hp = TYPES[t].hp; } };   // setType: console/testing

  // gunshots carry far: every zombie within 90 m comes to look
  // dress every pooled zombie in the rigged mannequin once it has loaded
  loadLibrary().then(lib => list.forEach((z, i) => {
    const ch = makeCharacter(lib, PALETTES.zombie[i % 3]);
    for (const c of [...z.g.children]) c.visible = false;
    ch.root.rotation.y = Math.PI; z.g.add(ch.root);
    z.rig = ch;
    z.neck = ch.bones.neck; z.torso = ch.bones.spine; z.hips = ch.bones.hips;
    ch.root.traverse(o => { if (o.isSkinnedMesh) { o.material = new THREE.MeshBasicMaterial({ color: SIL }); o.castShadow = false; } });
    ch.bones.head.add(z.eyes); z.eyes.position.set(0, 0.085, 0.13);
    tintRig(z);
  }));
  game.events.on('shot', e => { if (e.silent || e.quiet) return; game.zombies.noise = { pos: e.origin.clone(), t: game.time }; });
}

// two glowing eyes + a soft halo; unlit, no fog and no tone mapping so they cut through the dark and the snow haze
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
  const g = new THREE.Group();
  const core = new THREE.MeshBasicMaterial({ color: '#ff3b1f', fog: false, toneMapped: false });
  const halo = new THREE.SpriteMaterial({ map: glowTexture(), color: '#ff3b1f', fog: false, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const geo = new THREE.SphereGeometry(0.026, 6, 4);
  for (const x of [-0.042, 0.042]) {
    const e = new THREE.Mesh(geo, core); e.position.x = x; e.scale.set(1.3, 0.75, 0.6); g.add(e);
    const s = new THREE.Sprite(halo); s.position.set(x, 0, 0.01); s.scale.setScalar(0.22); g.add(s);
  }
  g.userData = { core, halo, glow: 1, blinkT: 2 + Math.random() * 4 };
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
  u.halo.opacity = Math.min(1, k);
  u.core.color.copy(u.base).lerp(WHITE, k * 0.35).multiplyScalar(0.3 + k * 1.4);
  const big = z.type === 'brute' ? 1.2 : 1;
  for (const c of z.eyes.children) if (c.isSprite) c.scale.setScalar((0.08 + k * 0.07) * big);
  z.eyes.visible = k > 0.02;
}

function makeZombie(game, i) {
  const rnd = mulberry(500 + i * 17);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, ...o });
  const skin = new THREE.MeshBasicMaterial({ color: SIL }), shirt = new THREE.MeshBasicMaterial({ color: SIL });
  const pants = skin, dark = skin;
  const cap = (r, len, mat) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 6), mat); m.castShadow = true; return m; };

  const g = new THREE.Group();
  g.rotation.order = 'YXZ';                    // yaw first, then fall over the local x axis
  const hips = new THREE.Group(); hips.position.y = 0.95; g.add(hips);
  const torso = new THREE.Group(); torso.position.y = 0.1; hips.add(torso);
  const chest = cap(0.27, 0.34, shirt); chest.scale.set(1.05, 1, 0.7); chest.position.y = 0.3; torso.add(chest);
  // torn shirt hem: a few dangling strips
  for (let k = 0; k < 4; k++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18 + rnd() * 0.12, 0.03), shirt);
    strip.position.set(-0.18 + k * 0.12, -0.02, -0.17); strip.rotation.z = (rnd() - 0.5) * 0.4; torso.add(strip);
  }
  const neck = new THREE.Group(); neck.position.y = 0.66; torso.add(neck);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), skin); head.scale.set(0.95, 1.1, 1); head.position.y = 0.16; head.castShadow = true; neck.add(head);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.14), skin); jaw.position.set(0, 0.03, -0.08); neck.add(jaw);
  const eyes = makeEyes(); eyes.position.set(0, 0.19, -0.17); eyes.rotation.y = Math.PI; neck.add(eyes);
  const hair = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), dark); hair.scale.set(1, 0.45, 1); hair.position.set(0, 0.3, 0.03); neck.add(hair);

  const arm = side => {
    const sh = new THREE.Group(); sh.position.set(side * 0.33, 0.52, 0); torso.add(sh);
    const up = cap(0.075, 0.28, shirt); up.position.y = -0.17; sh.add(up);
    const el = new THREE.Group(); el.position.y = -0.33; sh.add(el);
    const fo = cap(0.065, 0.26, skin); fo.position.y = -0.16; el.add(fo);
    const hand = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), skin); hand.position.y = -0.33; el.add(hand);
    sh.userData.el = el;
    return sh;
  };
  const armL = arm(-1), armR = arm(1);
  const leg = side => {
    const hp = new THREE.Group(); hp.position.set(side * 0.14, 0, 0); hips.add(hp);
    const th = cap(0.1, 0.3, pants); th.position.y = -0.22; hp.add(th);
    const kn = new THREE.Group(); kn.position.y = -0.46; hp.add(kn);
    const sh = cap(0.09, 0.3, pants); sh.position.y = -0.2; kn.add(sh);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.27), dark); foot.position.set(0, -0.45, -0.05); kn.add(foot);
    hp.userData.kn = kn;
    return hp;
  };
  const legL = leg(-1), legR = leg(1);
  const s = 0.92 + rnd() * 0.2;
  g.scale.setScalar(s);
  g.visible = false;
  game.scene.add(g);

  const z = {
    g, hips, torso, neck, jaw, armL, armR, legL, legR, scale: s,
    pos: g.position, vel: new THREE.Vector3(), heading: rnd() * 6.28,
    state: 'dormant', t: 0, hp: 3, phase: rnd() * 6, limp: 0.6 + rnd() * 0.6,
    speedWalk: 0.7 + rnd() * 0.3, speedRun: rnd() < 0.3 ? 2.9 : 1.7,   // some of them are fast
    groanT: 2 + rnd() * 6, attackT: 0, stagger: 0, deathT: 0, deathDir: 1, wander: rnd() * 6.28,
    eyes, rnd, skinMat: skin, shirtMat: shirt, chest, baseSkin: skin.color.clone(), baseShirt: shirt.color.clone(), type: 'walker', def: TYPES.walker,
  };
  const head0 = new THREE.Vector3(), body0 = new THREE.Vector3();
  z.headTarget = { center: head0, radius: 0.24 * s, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, 3 * d, dir, true) };
  z.bodyTarget = { center: body0, radius: 0.42 * s, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, d, dir, false) };
  z.legTarget = { center: new THREE.Vector3(), radius: 0.3 * s, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, d * 0.7, dir, false, true) };
  return z;
}

// dress a pooled zombie as a type
function applyType(z, type) {
  const d = TYPES[type];
  z.type = type; z.def = d; z.crawl = !!d.crawl; z.screamed = false; z.hordeGoal = false; z.goalPos = null;
  z.hips.rotation.set(0, 0, 0); z.g.rotation.x = 0;
  z.speedWalk = d.walk * (0.9 + z.rnd() * 0.2); z.speedRun = d.run * (0.9 + z.rnd() * 0.2);
  const s = d.size * (0.95 + z.rnd() * 0.1);
  z.scale = s;
  z.g.scale.set(s * (d.wide || d.thin || 1), s, s * (d.wide || 1));
  z.headTarget.radius = 0.24 * s; z.bodyTarget.radius = 0.42 * s * (d.wide || 1); z.legTarget.radius = 0.3 * s;
  for (const m of [z.skinMat, z.shirtMat]) m.color.set(d.ice ? SIL_ICE : SIL);
  const eu = z.eyes.userData; eu.base = new THREE.Color(EYES[type]); eu.halo.color.copy(eu.base); eu.glow = 0;
  z.g.visible = true; z.g.position.y = z.pos.y;
  tintRig(z);
}

function tintRig(z) {
  if (!z.rig) return;
  z.rig.root.traverse(o => { if (o.isSkinnedMesh) o.material.color.set(z.type === 'frozen' ? SIL_ICE : SIL); });
}

function shatter(game, z) {
  // frozen zombies burst into ice shards instead of falling
  const geo = new THREE.TetrahedronGeometry(0.12, 0);
  const mat = new THREE.MeshStandardMaterial({ color: '#bfe6ff', emissive: '#244c66', roughness: 0.15, transparent: true, opacity: 0.9, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(geo, mat.clone());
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
  if (leg && !z.crawl && z.hp > 0 && (z.type === 'walker' || z.type === 'runner')) { z.crawl = true; z.speedRun = 1; z.speedWalk = 0.5; game.events.emit('zombie', { state: 'hit', type: 'crawler', pos: z.pos.clone() }); }
  z.stagger = 1;
  if (z.rig && z.hp > 0) z.rig.animator.play('Hit_Chest', { upper: false, speed: 1.4 });
  z.vel.addScaledVector(_v.set(dir.x, 0, dir.z).normalize(), head ? 1.5 : 2.5);
  game.events.emit('zombie', { state: 'hit', pos: z.pos.clone(), head });
  if (z.hp <= 0) die(game, z, dir);
  else z.state = 'chase';
}

function die(game, z, dir) {
  z.state = 'dead'; z.deathT = 0;
  // fall away from the hit, onto the back or the face
  const local = _v.copy(dir).applyAxisAngle(_u.set(0, 1, 0), -(z.heading + Math.PI));
  z.deathDir = local.z > 0 ? 1 : -1;            // pushed backwards → falls on its back
  z.headTarget.alive = z.bodyTarget.alive = z.legTarget.alive = false;
  game.events.emit('zombie', { state: 'die', type: z.type, pos: z.pos.clone() });
  if (z.def.ice) shatter(game, z);
}

function spawn(game, z, around) {
  // somewhere 40–70 m away, preferably behind the camera so you see them coming, not popping in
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
  const maxActive = Z.horde ? Z.list.length : dayCap;
  const player = game.player, onFoot = player?.onFoot;
  const target = onFoot ? player.position : game.vehicle.body.position;
  const alive = Z.list.filter(z => z.state !== 'dormant' && z.state !== 'dead' && z.state !== 'sink');

  // spawn while active, retreat into the snow at dawn / when switched off
  Z.spawnT = (Z.spawnT || 0) - dt;
  if (active && alive.length < maxActive && Z.spawnT <= 0) {
    const free = Z.list.find(z => z.state === 'dormant');
    if (free && spawn(game, free, target)) {
      Z.spawnT = Z.horde ? 1 + Math.random() : 2 + Math.random() * 2.5;
      if (Z.horde) { free.state = 'rise'; free.hordeGoal = true; }
    }
  }

  updateShards(dt);
  const v = game.vehicle;
  for (const z of Z.list) {
    if (z.state === 'dormant') continue;
    z.t += dt;
    const g = z.g;
    const retreat = !active || (day >= 0.3 && mode === 'night' && game.settings.dawnRetreat !== false && Z.list.filter(o => o.state !== 'dormant' && o.state !== 'sink' && o.state !== 'dead').length > dayCap);
    if (retreat && (z.state === 'wander' || z.state === 'chase' || z.state === 'attack')) { z.state = 'sink'; z.t = 0; z.headTarget.alive = z.bodyTarget.alive = z.legTarget.alive = false; }

    if (z.rig && (z.state === 'rise' || z.state === 'dead')) {
      // rigged: let the clips do it (get up from the snow / fall down), positions as before
      const A = z.rig.animator;
      if (z.state === 'rise') {
        A.setBase('LayToIdle', { fade: 0.05 });
        const k = Math.min(1, z.t / 1.2);
        z.pos.y = w.heightAt(z.pos.x, z.pos.z) - 0.9 * (1 - easeOut(k));
        if (z.t > 2.4) z.state = 'wander';
      } else {
        A.setBase('Death01', { fade: 0.1 });
        z.deathT += dt;
        z.pos.addScaledVector(z.vel, dt); z.vel.multiplyScalar(1 - Math.min(1, dt * 4));
        z.pos.y = w.heightAt(z.pos.x, z.pos.z);
        if (z.deathT > 10) { z.state = 'sink'; z.t = 0; }
      }
      const adt = game.anim ? game.anim.gate(z, dt) : dt;
      if (adt) A.update(adt);
    } else if (z.state === 'rise') {                               // clawing out of the snow
      const k = Math.min(1, z.t / 2.2);
      z.pos.y = w.heightAt(z.pos.x, z.pos.z) - 1.8 * (1 - easeOut(k));
      z.torso.rotation.x = -0.6 * (1 - k);
      z.armL.rotation.x = z.armR.rotation.x = 2.6 + Math.sin(z.t * 8) * 0.4;
      if (k >= 1) z.state = 'wander';
    } else if (z.state === 'dead') {
      z.deathT += dt;
      const k = easeOut(Math.min(1, z.deathT / 0.8));
      g.rotation.x = z.deathDir * k * 1.5;
      z.pos.addScaledVector(z.vel, dt); z.vel.multiplyScalar(1 - Math.min(1, dt * 4));
      z.pos.y = w.heightAt(z.pos.x, z.pos.z) + k * 0.15;
      z.armL.rotation.x += (0.3 - z.armL.rotation.x) * Math.min(1, dt * 5);
      z.armR.rotation.x += (1.2 - z.armR.rotation.x) * Math.min(1, dt * 5);
      if (z.deathT > 10) { z.state = 'sink'; z.t = 0; }
    } else if (z.state === 'sink') {
      z.pos.y -= dt * 0.6;
      if (z.t > 3) { z.state = 'dormant'; g.visible = false; g.rotation.set(0, 0, 0); }
    } else {
      // --- brain ---
      const soldier = game.military?.nearestSoldier?.(z.pos, 30);
      const tgt = soldier && soldier.root.position.distanceTo(z.pos) < Math.hypot(target.x - z.pos.x, target.z - z.pos.z) ? soldier.root.position : target;
      const dx = tgt.x - z.pos.x, dz = tgt.z - z.pos.z, dist = Math.hypot(dx, dz);
      const heard = Z.noise && game.time - Z.noise.t < 8 && Z.noise.pos.distanceTo(z.pos) < 130;
      // screamers shriek once when they spot you and call everything within 150 m
      if (z.type === 'screamer' && !z.screamed && dist < 40 && (z.state === 'wander' || z.state === 'chase')) {
        z.screamed = true; z.state = 'scream'; z.t = 0;
        game.events.emit('zombie', { state: 'scream', type: 'screamer', pos: z.pos.clone() });
        Z.noise = { pos: z.pos.clone(), t: game.time };
        for (const o of Z.list) if (o !== z && o.state === 'wander' && o.pos.distanceTo(z.pos) < 150) o.state = 'chase';
      }
      if (z.state === 'scream') {
        if (z.rig) { z.rig.animator.setBase('Idle_Rail_Call', { fade: 0.1 }); const a2 = game.anim ? game.anim.gate(z, dt) : dt; if (a2) z.rig.animator.update(a2); } else animateScream(z, dt);
        if (z.t > 2) z.state = 'chase';
        z.neck.getWorldPosition(z.headTarget.center); z.headTarget.center.y += 0.15 * z.scale;
        z.torso.getWorldPosition(z.bodyTarget.center); z.bodyTarget.center.y += 0.3 * z.scale;
        z.hips.getWorldPosition(z.legTarget.center); z.legTarget.center.y -= 0.4 * z.scale;
        updateEyes(z, dt);
        continue;
      }
      if (z.hordeGoal && z.state === 'wander') z.state = 'chase';
      if (z.state === 'wander' && (dist < 60 || heard || z.t > 6)) { z.state = 'chase'; game.events.emit('zombie', { state: 'groan', type: z.type, pos: z.pos.clone() }); }
      if (z.state === 'chase' && dist > 140 && !heard) z.state = 'wander';
      let goal = null, speed = 0;
      if (z.state === 'wander') {
        z.wander += (z.rnd() - 0.5) * dt * 0.8;
        goal = _v.set(z.pos.x + Math.sin(z.wander) * 5 + dx / Math.max(1, dist) * 4, 0, z.pos.z + Math.cos(z.wander) * 5 + dz / Math.max(1, dist) * 4);
        speed = z.speedWalk * 0.6;
      } else if (z.state === 'chase' || z.state === 'attack') {
        goal = heard && dist > 60 ? Z.noise.pos : tgt;
        if (z.goalPos && dist > 40) goal = z.goalPos;          // sent at the base: march there
        if (z.hordeGoal && dist > 45 && w.camp) goal = w.camp.position;   // the horde marches on the camp
        speed = dist < (onFoot ? 0.9 : 2.3) ? 0 : z.speedRun;   // close enough to swing
        z.pounceT = (z.pounceT || 0) - dt;
        if (!z.crawl && dist > 2.5 && dist < 7 && z.pounceT <= 0) { z.pounceT = 3 + z.rnd() * 2; z.burst = 0.55; game.events.emit('zombie', { state: 'attack', type: z.type, pos: z.pos.clone() }); }
        if (z.burst > 0) { z.burst -= dt; speed *= 2.1; }
      }
      // attack: lunge and bite (on foot) or pound on the truck
      const reach = onFoot || tgt !== target ? 1.3 : 2.6;
      z.attackT -= dt;
      if (dist < reach && z.state !== 'wander') {
        z.state = 'attack';
        if (z.attackT <= 0) {
          z.attackT = 0.9;
          z.lunge = 1;
          game.events.emit('zombie', { state: 'attack', pos: z.pos.clone() });
          z.biteT = 0.25;                         // the hit lands a moment into the lunge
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

      // steer and move
      if (goal) {
        const want = Math.atan2(goal.x - z.pos.x, goal.z - z.pos.z);
        let d = want - z.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
        z.heading += d * Math.min(1, dt * 2.5);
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
      g.rotation.y = z.heading + Math.PI;      // model faces -z
      z.speedNow = sp;

      // run over by the truck
      const vb = v.body.position;
      if (Math.hypot(vb.x - z.pos.x, vb.z - z.pos.z) < 2.3 && Math.abs(v.speed) > 4) {
        z.vel.copy(v.velocity).multiplyScalar(0.8); z.vel.y = 0;
        z.hp = 0; die(game, z, v.velocity.clone().normalize());
        game.events.emit('impact', { strength: Math.min(1, Math.abs(v.speed) / 15), pos: z.pos.clone() });
      }

      // groans now and then
      z.groanT -= dt;
      if (z.groanT <= 0) { z.groanT = 4 + z.rnd() * 6; game.events.emit('zombie', { state: z.crawl && z.rnd() < 0.5 ? 'drag' : 'groan', type: z.crawl ? 'crawler' : z.type, pos: z.pos.clone() }); }

      const adt = game.anim ? game.anim.gate(z, dt) : dt;
      if (z.rig) rigZombie(z, adt);
      else if (adt) animateShamble(z, adt);
      // footprints
      z.stepAcc = (z.stepAcc || 0) + sp * dt;
      if (z.stepAcc > 0.7) { z.stepAcc = 0; game.tracks?.add(z.pos.x, z.pos.z, z.heading + Math.PI, 'boot'); }
    }

    // hit spheres follow the head and chest
    z.neck.getWorldPosition(z.headTarget.center); z.headTarget.center.y += 0.15 * z.scale;
    z.torso.getWorldPosition(z.bodyTarget.center); z.bodyTarget.center.y += 0.3 * z.scale;
    z.hips.getWorldPosition(z.legTarget.center); z.legTarget.center.y -= 0.4 * z.scale;
    updateEyes(z, dt);
  }
}

function rigZombie(z, adt) {
  const A = z.rig.animator, sp = z.speedNow || 0;
  z.stagger = Math.max(0, z.stagger - (adt || 0) * 1.8);
  if (z.state === 'attack') A.setBase('Zombie_Scratch', { fade: 0.12, speed: 1.2 });
  else if (z.crawl) A.setBase('Crouch_Fwd_Loop', { fade: 0.2, speed: Math.max(0.4, sp / 1.0) });
  else if (sp > 2.0) A.setBase('Jog_Fwd_Loop', { fade: 0.2, speed: Math.min(2, sp / 3.2) });          // runners actually run
  else if (sp > 0.15) A.setBase('Zombie_Walk_Fwd_Loop', { fade: 0.25, speed: Math.min(2.2, Math.max(0.6, sp / 0.9)) });
  else A.setBase('Zombie_Idle_Loop', { fade: 0.3 });
  if (adt) A.update(adt);
}

function updateShards(dt) {
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    s.t -= dt; s.v.y -= 9.8 * dt;
    s.m.position.addScaledVector(s.v, dt);
    s.m.rotation.x += s.spin.x * dt; s.m.rotation.y += s.spin.y * dt;
    if (s.m.position.y < 0 && s.v.y < 0) { s.v.multiplyScalar(0.3); s.v.y = Math.abs(s.v.y) * 0.3; }
    s.m.material.opacity = Math.min(0.9, s.t);
    if (s.t <= 0) { s.m.parent?.remove(s.m); shards.splice(i, 1); }
  }
}

function animateScream(z, dt) {
  // stops dead, throws the head back, arms up, jaw wide open
  const k = Math.min(1, z.t * 4);
  z.torso.rotation.x += (0.35 - z.torso.rotation.x) * k;
  z.neck.rotation.x = 0.6 * k + Math.sin(z.t * 40) * 0.05;
  z.jaw.rotation.x = 0.6 * k;
  z.armL.rotation.x = z.armR.rotation.x = 2.4 * k + Math.sin(z.t * 30) * 0.1;
  z.armL.rotation.z = -0.5 * k; z.armR.rotation.z = 0.5 * k;
}

function animateCrawl(z, dt) {
  const sp = z.speedNow || 0;
  z.phase += dt * (1.2 + sp * 3);
  const ph = z.phase;
  z.hips.position.y = 0.32 + Math.abs(Math.sin(ph)) * 0.03;
  z.hips.rotation.x = -1.35;                         // lying on its front
  z.torso.rotation.set(0.15, Math.sin(ph) * 0.15, Math.sin(ph) * 0.1);
  // arms pull alternately, legs drag limp
  z.armL.rotation.x = 1.9 + Math.sin(ph) * 0.7; z.armR.rotation.x = 1.9 - Math.sin(ph) * 0.7;
  z.armL.rotation.z = -0.3; z.armR.rotation.z = 0.3;
  z.armL.userData.el.rotation.x = 0.6 + Math.max(0, Math.cos(ph)) * 0.6;
  z.armR.userData.el.rotation.x = 0.6 + Math.max(0, -Math.cos(ph)) * 0.6;
  z.legL.rotation.x = -0.1 + Math.sin(ph * 0.5) * 0.05; z.legR.rotation.x = -0.2;
  z.legL.userData.kn.rotation.x = -0.2; z.legR.userData.kn.rotation.x = -0.1;
  z.neck.rotation.x = 1.0; z.neck.rotation.z = Math.sin(ph * 0.5) * 0.2;
  z.jaw.rotation.x = Math.max(0, Math.sin(ph * 2)) * 0.3;
}

function animateShamble(z, dt) {
  if (z.crawl) { z.stagger = Math.max(0, z.stagger - dt * 1.8); z.lunge = 0; return animateCrawl(z, dt); }
  z.hips.rotation.x = 0;
  z.stagger = Math.max(0, z.stagger - dt * 1.8);
  z.lunge = Math.max(0, (z.lunge || 0) - dt * 2.5);
  const sp = z.speedNow || 0;
  const running = sp > 2;
  z.phase += dt * (1.5 + sp * (running ? 3.2 : 2.6));
  const ph = z.phase, amp = Math.min(1, sp / 1.2);
  // legs: uneven, dragging gait (one leg limps)
  z.legL.rotation.x = Math.sin(ph) * 0.55 * amp;
  z.legR.rotation.x = -Math.sin(ph) * 0.55 * amp * z.limp;
  z.legL.userData.kn.rotation.x = -Math.max(0, -Math.sin(ph)) * 0.8 * amp;
  z.legR.userData.kn.rotation.x = -Math.max(0, Math.sin(ph)) * 0.5 * amp;
  // hips bob and roll; the torso hunches forward and sways
  z.hips.position.y = 0.95 + Math.abs(Math.sin(ph)) * 0.05 * amp - 0.04;
  z.hips.rotation.z = Math.sin(ph) * 0.08 * amp;
  z.torso.rotation.x = -(0.35 + (running ? 0.25 : 0)) + z.stagger * 0.6 - z.lunge * 0.4;   // hunched forward (model faces -z)
  z.torso.rotation.z = Math.sin(ph * 0.5) * 0.15;
  z.torso.rotation.y = Math.sin(ph) * 0.12 * amp;
  // arms reach forward, twitching; the lunge throws them at the target
  const reachArm = 1.35 + z.lunge * 0.4;
  z.armL.rotation.x = reachArm + Math.sin(ph * 1.3 + 1) * 0.18;
  z.armR.rotation.x = reachArm - 0.25 + Math.sin(ph * 1.1) * 0.22;
  z.armL.rotation.z = -0.1 + Math.sin(ph * 2.3) * 0.05;
  z.armR.rotation.z = 0.15;
  z.armL.userData.el.rotation.x = 0.3 + z.lunge * 0.3;
  z.armR.userData.el.rotation.x = 0.6;
  // head lolls, jaw works
  z.neck.rotation.z = Math.sin(ph * 0.5 + 1) * 0.25;
  z.neck.rotation.x = -0.3 + Math.sin(ph * 0.7) * 0.1;   // head drooping forward
  z.jaw.rotation.x = Math.max(0, Math.sin(ph * 3)) * 0.3;
}

const easeOut = k => 1 - Math.pow(1 - k, 3);
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
