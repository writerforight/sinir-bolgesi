import * as THREE from 'three';
import { bake } from './bake.js';
import { buildMilitary } from './militaryModels.js';
import { loadLibrary, makeCharacter } from './charanim.js';
import { loadGuns, makeGun } from './gunAssets.js';

// Quarantine: a fenced base and lone watchtowers. Soldiers patrol, shoot zombies they can actually
// see (line of sight over the terrain, hit chance falling with distance), and enforce the zone:
// step inside → warning + countdown → they open fire until you leave. Shoot one of them and every
// soldier treats you as hostile for a minute. Zombies near soldiers go for the soldiers.
const BASE = { x: 400, z: -360, half: 34, zone: 80 };
const TOWERS = [[-330, 260], [320, 300], [-380, -300]];
const SOLDIER_PAL = { top: '#4a5a3c', pants: '#3f4a33', boots: '#1f1f1c', skin: '#c99a76', hands: '#2a2d26', accent: '#5d6648' };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export function init(game) {
  const w = game.world, scene = game.scene;
  const M = game.military = { soldiers: [], targets: [], hostileT: 0, warnT: 0, inZone: null, countdown: 0, towers: [], attackT: 60 };
  const staticRoot = new THREE.Group(); scene.add(staticRoot);   // fences, barracks, signs… baked into a few meshes
  const place = (obj, x, z, rot = 0, collide = 0, dynamic = false) => {
    obj.position.set(x, w.heightAt(x, z), z); obj.rotation.y = rot;
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    (dynamic ? scene : staticRoot).add(obj);
    if (collide) w.addCollider({ x, z, y: obj.position.y, r: collide });
    return obj;
  };
  // --- the base: fence square with a gate facing the valley (west) ---
  const { x: bx, z: bz, half } = BASE;
  for (let i = -half; i < half; i += 10) {
    place(buildMilitary('fence'), bx + i + 5, bz - half, 0, 0);
    place(buildMilitary('fence'), bx + i + 5, bz + half, Math.PI, 0);
    place(buildMilitary('fence'), bx + half, bz + i + 5, -Math.PI / 2, 0);
    if (Math.abs(i + 5) > 8) place(buildMilitary('fence'), bx - half, bz + i + 5, Math.PI / 2, 0);   // gap for the gate
  }
  // fence posts as a thin collider ring (players and zombies can't walk through)
  for (let i = -half; i <= half; i += 4) for (const [x, z] of [[bx + i, bz - half], [bx + i, bz + half], [bx + half, bz + i], ...(Math.abs(i) > 8 ? [[bx - half, bz + i]] : [])]) w.addCollider({ x, z, y: 0, r: 1.6 });
  M.gate = place(buildMilitary('gate'), bx - half, bz, Math.PI / 2, 0, true);
  if (M.gate.userData.arm) M.gate.userData.arm.userData.keep = true;
  place(buildMilitary('barracks'), bx + 8, bz - 14, 0, 6.5);
  place(buildMilitary('barracks'), bx + 8, bz + 14, 0, 6.5);
  place(buildMilitary('tent'), bx - 14, bz + 18, 0.3, 3.5);
  place(buildMilitary('crates'), bx - 10, bz - 20, 0.8, 1.8);
  place(buildMilitary('jeep'), bx - 18, bz - 6, 1.4, 2.2);
  place(buildMilitary('sandbags'), bx - half - 4, bz - 9, Math.PI / 2, 1.5);
  place(buildMilitary('sandbags'), bx - half - 4, bz + 9, Math.PI / 2, 1.5);
  for (const [dx, dz] of [[-half + 3, -half + 3], [half - 3, half - 3]]) {
    const t = place(buildMilitary('watchtower'), bx + dx, bz + dz, 0, 2.2, true);
    M.towers.push(t);
  }
  for (const [dx, dz] of [[-20, 0], [20, 22], [20, -22]]) place(buildMilitary('floodlight'), bx + dx, bz + dz, 0, 0.6);
  // quarantine signs on a ring around the zone
  for (let a = 0; a < 6.28; a += 0.7) place(buildMilitary('sign'), bx + Math.cos(a) * (BASE.zone + 8), bz + Math.sin(a) * (BASE.zone + 8), -a - Math.PI / 2, 0);
  // lone towers on the valley rim
  for (const [x, z] of TOWERS) M.towers.push(place(buildMilitary('watchtower'), x, z, Math.atan2(-x, -z), 2.2, true));
  bake(staticRoot);
  (w.pois ||= []).push({ x: bx, z: bz, label: 'KARANTİNA ÜSSÜ' }, ...TOWERS.map(([x, z]) => ({ x, z, label: 'gözetleme kulesi' })));

  // one real spotlight follows the nearest tower at night; every tower gets a visible beam cone
  M.spot = new THREE.SpotLight('#eef4ff', 0, 140, 0.18, 0.4, 1); scene.add(M.spot, M.spot.target);
  for (const t of M.towers) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(6, 50, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#e8f0ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.geometry.translate(0, -25, 0);
    const piv = new THREE.Group(); piv.add(beam); piv.userData.keep = true;
    bake(t);   // the tower itself is static; its searchlight pivot is kept
    piv.position.y = (t.userData.platformY || 8) + 1.2;
    t.add(piv);
    t.userData.beam = beam; t.userData.pivot = piv; t.userData.sweep = Math.random() * 6;
  }

  // --- soldiers (rigged): 4 patrolling the base, one on each tower ---
  loadLibrary().then(lib => {
    const make = (x, z, tower) => {
      const ch = makeCharacter(lib, SOLDIER_PAL);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3f4a33', roughness: 0.8 }));
      helmet.position.set(0, 0.12, 0); helmet.scale.set(1.1, 0.9, 1.15); ch.bones.head.add(helmet);
      const vest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.4, 0.26), new THREE.MeshStandardMaterial({ color: '#5d6648', roughness: 0.9 })); vest.position.set(0, 0.05, 0.02); ch.bones.chest.add(vest);
      const gun = new THREE.Group();
      const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.8), new THREE.MeshStandardMaterial({ color: '#25282b', roughness: 0.5, metalness: 0.4 })); gun.add(g1);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.08), g1.material); mag.position.set(0, -0.12, -0.08); gun.add(mag);
      ch.bones.handR.add(gun); gun.position.set(0.02, 0.08, 0.03); gun.rotation.set(Math.PI / 2, 0, Math.PI);
      loadGuns().then(G => { const real = makeGun(G, 'assault', false); if (real) { gun.clear(); gun.add(real); } });
      const root = new THREE.Group(); root.add(ch.root);
      root.position.set(x, 0, z);
      scene.add(root);
      const s = { root, ch, gun, tower, hp: 4, alive: true, state: 'patrol', wp: 0, cool: 1 + Math.random(), target: null, yaw: 0, deadT: 0,
        route: tower ? null : [[-18, -24], [18, -24], [18, 24], [-18, 24]].map(([dx, dz]) => new THREE.Vector3(bx + dx, 0, bz + dz)).sort(() => Math.random() - 0.5) };
      s.hit = { center: new THREE.Vector3(), radius: 0.45, kind: 'soldier', alive: true, onHit: (d, p, dir, src) => hitSoldier(game, s, d, src) };
      M.targets.push(s.hit);
      M.soldiers.push(s);
      return s;
    };
    for (let i = 0; i < 4; i++) make(bx - 15 + i * 9, bz + (i % 2 ? 10 : -10), null);
    for (const t of M.towers) { const s = make(t.position.x, t.position.z, t); s.state = 'watch'; }
  });

  // gunfire at soldiers or the player shooting near them makes them hostile
  game.events.on('shot', e => { if (!e.soldier && !e.npc && e.origin && e.origin.distanceTo(_v.set(bx, e.origin.y, bz)) < BASE.zone + 30 && M.inZone) M.hostileT = Math.max(M.hostileT, 20); });
  game.military.nearestSoldier = (pos, max) => {
    let best = null, bd = max;
    for (const s of M.soldiers) { if (!s.alive) continue; const d = s.root.position.distanceTo(pos); if (d < bd) { bd = d; best = s; } }
    return best;
  };
}

function hitSoldier(game, s, d, src) {
  if (!s.alive) return;
  s.hp -= d;
  if (src !== 'zombie') game.military.hostileT = 60;   // you shot one of them
  s.ch.animator.play('Hit_Chest', { upper: false, speed: 1.4 });
  if (s.hp <= 0) {
    s.alive = false; s.hit.alive = false; s.deadT = 0;
    s.ch.animator.setBase('Death01', { fade: 0.1 }); s.ch.animator.setUpper(null);
    game.events.emit('military', { state: 'alarm', pos: s.root.position.clone() });
  }
}

// line of sight over the terrain (sampled every 3 m), from eye height to the target's chest
function canSee(w, a, b) {
  const d = a.distanceTo(b), n = Math.ceil(d / 3);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
    if (y < w.heightAt(x, z) + 0.3) return false;
  }
  return true;
}

export function update(game, dt) {
  const M = game.military;
  if (!M || !game.started) return;
  const w = game.world, p = game.player;
  const pPos = p.onFoot ? p.position : game.vehicle.body.position;
  const night = (game.weather?.daylight ?? 1) < 0.3;
  M.hostileT = Math.max(0, M.hostileT - dt);

  // --- quarantine zone around the base: warn, count down, then fire ---
  const dz = Math.hypot(pPos.x - BASE.x, pPos.z - BASE.z);
  const inside = dz < BASE.zone;
  if (inside && !M.inZone) { M.inZone = true; M.countdown = 7; M.warnT = 0; }
  if (!inside && M.inZone) { M.inZone = false; game.survival?.toast?.('Karantina sınırının dışındasın'); }
  if (M.inZone && M.countdown > 0) {
    M.countdown -= dt; M.warnT -= dt;
    if (M.warnT <= 0) {
      M.warnT = 2.5;
      game.events.emit('military', { state: 'warn', pos: new THREE.Vector3(BASE.x, 0, BASE.z) });
      game.survival?.toast?.(`KARANTİNA BÖLGESİ — GERİ DÖN! (${Math.ceil(Math.max(0, M.countdown))})`);
    }
  }
  const playerHostile = M.hostileT > 0 || (M.inZone && M.countdown <= 0);

  // tower searchlights sweep at night; the real light follows the closest tower
  let nearestTower = null, ntd = 1e9;
  for (const t of M.towers) {
    t.userData.sweep += dt * 0.4;
    t.userData.pivot.rotation.set(0.55 + Math.sin(t.userData.sweep * 0.7) * 0.15, t.userData.sweep, 0);
    t.userData.beam.material.opacity = night ? 0.06 : 0;
    const d = t.position.distanceTo(pPos); if (d < ntd) { ntd = d; nearestTower = t; }
  }
  if (nearestTower && night && ntd < 250) {
    const piv = nearestTower.userData.pivot; piv.updateMatrixWorld();
    M.spot.position.setFromMatrixPosition(piv.matrixWorld);
    M.spot.target.position.copy(M.spot.position).add(_v.set(0, -1, 0).applyQuaternion(piv.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(40));
    M.spot.intensity = 600;
  } else M.spot.intensity = 0;

  // occasionally a pack of zombies probes the base while you're around to see it
  M.attackT -= dt;
  if (M.attackT <= 0 && Math.hypot(pPos.x - BASE.x, pPos.z - BASE.z) < 260 && game.zombies?.spawnAt && game.settings?.zombies !== 'off') {
    M.attackT = 70 + Math.random() * 60;
    const a = Math.random() * 6.28;
    for (let i = 0; i < 3; i++) game.zombies.spawnAt(new THREE.Vector3(BASE.x + Math.cos(a) * 95 + i * 3, 0, BASE.z + Math.sin(a) * 95), { x: BASE.x, z: BASE.z });
  }

  for (const s of M.soldiers) {
    const A = s.ch.animator, root = s.root;
    if (!s.alive) {
      s.deadT += dt;
      const adt0 = game.anim ? game.anim.gate(s, dt) : dt; if (adt0) A.update(adt0);
      continue;
    }
    // stand on the tower platform or the ground
    if (s.tower) root.position.set(s.tower.position.x, s.tower.position.y + (s.tower.userData.platformY || 8), s.tower.position.z);
    else root.position.y = w.heightAt(root.position.x, root.position.z);
    const eye = _v.copy(root.position); eye.y += 1.6;

    // pick a target: closest visible zombie, or the player if hostile
    s.cool -= dt;
    const range = s.tower ? 150 : 95;
    let tgt = null, td = range;
    for (const z of game.zombies?.list || []) {
      if (z.state === 'dormant' || z.state === 'dead' || z.state === 'sink' || z.state === 'rise') continue;
      const d = z.pos.distanceTo(root.position);
      if (d < td && canSee(w, eye, _w.copy(z.bodyTarget.center))) { td = d; tgt = { pos: z.bodyTarget.center, onHit: (dd, pt, dir) => z.bodyTarget.onHit(dd, pt, dir), zombie: true }; }
    }
    if (playerHostile && p.downed <= 0) {
      const pc = _w.copy(pPos); pc.y += p.onFoot ? 1.2 : 1.0;
      const d = pc.distanceTo(root.position);
      if (d < range && d < td + 25 && canSee(w, eye, pc)) { td = d; tgt = { pos: pc.clone(), player: true }; }
    }
    s.target = tgt;

    let speed = 0;
    if (tgt) {
      s.state = 'engage';
      const yaw = Math.atan2(-(tgt.pos.x - root.position.x), -(tgt.pos.z - root.position.z));
      root.rotation.y = yaw;
      if (s.cool <= 0) {
        s.cool = 1.1 + Math.random() * 0.7;
        // hit chance falls with distance; moving player in a vehicle is harder to hit
        const pHit = THREE.MathUtils.clamp(0.9 - td / 170, 0.15, 0.85) * (tgt.player ? (p.onFoot ? 0.45 : 0.3) : 1);
        const hit = Math.random() < pHit;
        const dir = _w.copy(tgt.pos).sub(eye).normalize().clone();
        if (hit) {
          if (tgt.player) { if (p.onFoot) p.damage?.(9, 'soldier'); else if (game.survival) game.survival.health = Math.max(0, game.survival.health - 4); }
          else tgt.onHit?.(1, tgt.pos.clone(), dir);
        }
        const muzzle = s.gun.localToWorld(new THREE.Vector3(0, 0, -0.45));
        game.events.emit('shot', { origin: muzzle, dir, hit, point: tgt.pos.clone(), ground: !hit, weapon: 'rifle', soldier: true, npc: true, quiet: false });
        A.play('Pistol_Shoot', { speed: 1.6 });
      }
    } else if (!s.tower && s.route) {
      s.state = 'patrol';
      const goal = s.route[s.wp % s.route.length];
      const dx = goal.x - root.position.x, dz2 = goal.z - root.position.z, d = Math.hypot(dx, dz2);
      if (d < 1.5) { s.wp++; if (Math.random() < 0.2) game.events.emit('military', { state: 'radio', pos: root.position.clone() }); }
      else {
        speed = 1.4;
        root.position.x += dx / d * speed * dt; root.position.z += dz2 / d * speed * dt;
        const yaw = Math.atan2(-dx, -dz2); let dy = yaw - root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); root.rotation.y += dy * Math.min(1, dt * 4);
      }
    } else if (s.tower) root.rotation.y += dt * 0.15;            // tower guard scans the valley

    // animation: legs walk or stand, upper body carries / aims the rifle
    if (speed > 0) A.setBase('Walk_Loop', { speed: speed / 1.4, upperFromBase: false });
    else A.setBase('Idle_Loop', { upperFromBase: false });
    A.setUpper(tgt ? 'Pistol_Aim_Neutral' : 'Pistol_Idle_Loop');
    const adt = game.anim ? game.anim.gate(s, dt) : dt; if (adt) A.update(adt);
    s.hit.center.copy(root.position); s.hit.center.y += 1.2;
  }

  // the gate arm opens when you're not hostile and close, otherwise stays shut
  if (M.gate?.userData.arm) {
    const open = !playerHostile && Math.hypot(pPos.x - M.gate.position.x, pPos.z - M.gate.position.z) < 12 && M.countdown > 0;
    M.gate.userData.arm.rotation.z += ((open ? -1.3 : 0) - M.gate.userData.arm.rotation.z) * Math.min(1, dt * 2);
  }
}
