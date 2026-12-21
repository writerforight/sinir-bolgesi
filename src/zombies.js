import * as THREE from 'three';

// Zombie mode. Setting game.settings.zombies: 'night' (default) | 'always' | 'off'.
// Zombies climb out of the snow out of sight, shamble around, and chase what they hear or see.
// Head shots kill at once, body shots take three. The truck runs them over.
const POOL = 8, MAX_ACTIVE = 6;
const _v = new THREE.Vector3(), _u = new THREE.Vector3();

export function init(game) {
  game.settings = game.settings || {};
  if (!game.settings.zombies) game.settings.zombies = 'night';
  const list = [];
  for (let i = 0; i < POOL; i++) list.push(makeZombie(game, i));
  const targets = [];
  for (const z of list) targets.push(z.headTarget, z.bodyTarget);
  game.zombies = { list, targets, noise: null };

  // gunshots carry far: every zombie within 90 m comes to look
  game.events.on('shot', e => { if (e.silent || e.quiet) return; game.zombies.noise = { pos: e.origin.clone(), t: game.time }; });
}

function makeZombie(game, i) {
  const rnd = mulberry(500 + i * 17);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, ...o });
  const skin = M(['#8a9a7c', '#7f8f78', '#97a08a'][i % 3]);
  const shirt = M(['#4b3f3a', '#3c4a57', '#5a4a3a', '#46523f'][i % 4]);
  const pants = M(['#2f3338', '#3a3128', '#33302c'][i % 3]);
  const dark = M('#1f2124');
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
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#d9e6a0', emissive: '#c8ff60', emissiveIntensity: 0.6 });
  for (const x of [-0.07, 0.07]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 4), eyeMat); e.position.set(x, 0.19, -0.17); neck.add(e); }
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
    rnd,
  };
  const head0 = new THREE.Vector3(), body0 = new THREE.Vector3();
  z.headTarget = { center: head0, radius: 0.24 * s, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, 3 * d, dir, true) };
  z.bodyTarget = { center: body0, radius: 0.42 * s, kind: 'zombie', alive: false, onHit: (d, p, dir) => hit(game, z, d, dir, false) };
  return z;
}

function hit(game, z, dmg, dir, head) {
  if (z.state === 'dead' || z.state === 'dormant') return;
  z.hp -= dmg;
  z.stagger = 1;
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
  z.headTarget.alive = z.bodyTarget.alive = false;
  game.events.emit('zombie', { state: 'die', pos: z.pos.clone() });
}

function spawn(game, z, around) {
  // somewhere 40–70 m away, preferably behind the camera so you see them coming, not popping in
  const cam = game.camera; cam.getWorldDirection(_u);
  const w = game.world;
  for (let tries = 0; tries < 12; tries++) {
    const a = Math.atan2(-_u.x, -_u.z) + (z.rnd() - 0.5) * 2.4;       // opposite of view direction
    const r = 40 + z.rnd() * 30;
    const x = around.x + Math.sin(a) * r, zz = around.z + Math.cos(a) * r;
    if (Math.abs(x) > w.size / 2 - 20 || Math.abs(zz) > w.size / 2 - 20 || w.onIce(x, zz)) continue;
    if (w.camp && Math.hypot(x - w.camp.position.x, zz - w.camp.position.z) < 25) continue;   // fire keeps them off
    z.pos.set(x, w.heightAt(x, zz) - 1.8, zz);
    z.state = 'rise'; z.t = 0; z.hp = 3; z.stagger = 0; z.vel.set(0, 0, 0);
    z.g.visible = true; z.g.rotation.set(0, z.heading, 0);
    z.headTarget.alive = z.bodyTarget.alive = true;
    game.events.emit('zombie', { state: 'groan', pos: z.pos.clone() });
    game.events.emit('impact', { strength: 0.25, pos: _v.set(x, w.heightAt(x, zz), zz).clone() });   // snow bursts up
    return true;
  }
  return false;
}

export function update(game, dt) {
  const Z = game.zombies, w = game.world;
  if (!game.started || !Z) return;
  const mode = game.settings.zombies;
  const day = game.weather?.daylight ?? 1;
  const active = mode === 'always' || (mode === 'night' && day < 0.3);
  const player = game.player, onFoot = player?.onFoot;
  const target = onFoot ? player.position : game.vehicle.body.position;
  const alive = Z.list.filter(z => z.state !== 'dormant' && z.state !== 'dead' && z.state !== 'sink');

  // spawn while active, retreat into the snow at dawn / when switched off
  Z.spawnT = (Z.spawnT || 0) - dt;
  if (active && alive.length < MAX_ACTIVE && Z.spawnT <= 0) {
    const free = Z.list.find(z => z.state === 'dormant');
    if (free && spawn(game, free, target)) Z.spawnT = 4 + Math.random() * 5;
  }

  const v = game.vehicle;
  for (const z of Z.list) {
    if (z.state === 'dormant') continue;
    z.t += dt;
    const g = z.g;
    if (!active && (z.state === 'wander' || z.state === 'chase' || z.state === 'attack')) { z.state = 'sink'; z.t = 0; z.headTarget.alive = z.bodyTarget.alive = false; }

    if (z.state === 'rise') {                               // clawing out of the snow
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
      const dx = target.x - z.pos.x, dz = target.z - z.pos.z, dist = Math.hypot(dx, dz);
      const heard = Z.noise && game.time - Z.noise.t < 8 && Z.noise.pos.distanceTo(z.pos) < 90;
      if (z.state === 'wander' && (dist < 32 || heard)) { z.state = 'chase'; game.events.emit('zombie', { state: 'groan', pos: z.pos.clone() }); }
      if (z.state === 'chase' && dist > 70 && !heard) z.state = 'wander';
      let goal = null, speed = 0;
      if (z.state === 'wander') {
        z.wander += (z.rnd() - 0.5) * dt * 0.8;
        goal = _v.set(z.pos.x + Math.sin(z.wander) * 5, 0, z.pos.z + Math.cos(z.wander) * 5);
        speed = z.speedWalk * 0.6;
      } else if (z.state === 'chase' || z.state === 'attack') {
        goal = heard && dist > 32 ? Z.noise.pos : target;
        speed = dist < (onFoot ? 0.9 : 2.3) ? 0 : z.speedRun;   // close enough to swing
      }
      // attack: lunge and bite (on foot) or pound on the truck
      const reach = onFoot ? 1.3 : 2.6;
      z.attackT -= dt;
      if (dist < reach && z.state !== 'wander') {
        z.state = 'attack';
        if (z.attackT <= 0) {
          z.attackT = 1.6;
          z.lunge = 1;
          game.events.emit('zombie', { state: 'attack', pos: z.pos.clone() });
          z.biteT = 0.35;                         // the hit lands a moment into the lunge
        }
      } else if (z.state === 'attack') z.state = 'chase';
      if (z.biteT > 0) {
        z.biteT -= dt;
        if (z.biteT <= 0 && z.state === 'attack' && dist < reach + 0.4) {
          if (onFoot) player.damage?.(12, 'zombie');
          else if (game.survival) { game.survival.health = Math.max(0, game.survival.health - 3); game.events.emit('impact', { strength: 0.2, pos: z.pos.clone() }); }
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
      if (z.groanT <= 0) { z.groanT = 4 + z.rnd() * 6; game.events.emit('zombie', { state: 'groan', pos: z.pos.clone() }); }

      animateShamble(z, dt);
      // footprints
      z.stepAcc = (z.stepAcc || 0) + sp * dt;
      if (z.stepAcc > 0.7) { z.stepAcc = 0; game.tracks?.add(z.pos.x, z.pos.z, z.heading + Math.PI, 'boot'); }
    }

    // hit spheres follow the head and chest
    z.neck.getWorldPosition(z.headTarget.center); z.headTarget.center.y += 0.15 * z.scale;
    z.torso.getWorldPosition(z.bodyTarget.center); z.bodyTarget.center.y += 0.3 * z.scale;
  }
}

function animateShamble(z, dt) {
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
