import * as THREE from 'three';
import { loadGuns, makeGun } from './gunAssets.js';

// Weapon system: data-driven weapons, ballistic projectiles (rifle bullet, crossbow bolt fly and drop),
// hitscan pellets (shotgun, pistol) and an axe. Keys 1–5 or the mouse wheel switch on foot.
// player.js delegates fire/reload here; models come from weaponModels.js when present.
export const WEAPONS = {
  rifle:    { name: 'AV TÜFEĞİ', mag: 5,  reserve: 20, cooldown: 0.9,  reload: 1.8, dmg: 1,   pellets: 1, spread: 0.002, hipSpread: 0.03, speed: 260, gravity: 9.8, noise: 90, kick: 1,   scope: true },
  shotgun:  { name: 'POMPALI',   mag: 6,  reserve: 18, cooldown: 0.85, reload: 2.4, dmg: 0.5, pellets: 8, spread: 0.06,  hipSpread: 0.08, range: 38, noise: 80, kick: 1.4, push: 3 },
  pistol:   { name: 'TABANCA',   mag: 12, reserve: 36, cooldown: 0.22, reload: 1.3, dmg: 0.6, pellets: 1, spread: 0.012, hipSpread: 0.025, range: 70, noise: 60, kick: 0.4 },
  crossbow: { name: 'ARBALET',   mag: 1,  reserve: 10, cooldown: 1.2,  reload: 1.6, dmg: 2,   pellets: 1, spread: 0.002, hipSpread: 0.02, speed: 75, gravity: 9.8, noise: 0, kick: 0.5, silent: true, bolt: true },
  axe:      { name: 'BALTA',     melee: true, cooldown: 0.75, dmg: 1.5, reach: 2.3, noise: 0, kick: 0.8 },
};
const ORDER = ['rifle', 'shotgun', 'pistol', 'crossbow', 'axe'];
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export async function init(game) {
  let build = null;
  try { build = (await import('./weaponModels.js?v=' + Date.now())).buildWeaponModel; } catch { /* fall back to the built-in rifle */ }
  const state = {};
  for (const id of ORDER) state[id] = { ammo: WEAPONS[id].mag ?? 0, reserve: WEAPONS[id].reserve ?? 0 };
  const W = game.weapons = {
    current: 'rifle', state, projectiles: [], boltsStuck: [],
    models: {}, build,
    get def() { return WEAPONS[W.current]; },
    get ammo() { return state[W.current]; },
    fire: () => fire(game), reload: () => reload(game), select: id => select(game, id),
  };
  // bolt mesh pool for flying / stuck crossbow bolts
  const boltGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5); boltGeo.rotateX(Math.PI / 2);
  W.boltMat = new THREE.MeshStandardMaterial({ color: '#6b4528', flatShading: true });
  W.boltGeo = boltGeo;
  // tracer for fast bullets
  W.tracers = [];

  addEventListener('keydown', e => {
    if (!game.started || !game.player?.onFoot) return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (n >= 0) select(game, ORDER[n]);
    if (e.code === 'KeyE') pickupBolts(game);
  });
  game.renderer.domElement.addEventListener('wheel', e => {
    if (!game.player?.onFoot) return;
    const i = ORDER.indexOf(W.current);
    select(game, ORDER[(i + (e.deltaY > 0 ? 1 : ORDER.length - 1)) % ORDER.length]);
  }, { passive: true });
  loadGuns().then(g => { W.guns = g; W.models = {}; if (game.started) applyModels(game); });
  game.events.on('start', () => applyModels(game));
}

// Swap the viewmodel and the third-person weapon mesh for the current weapon.
function applyModels(game) {
  const W = game.weapons, p = game.player;
  if (!W.build || !p) return;
  const id = W.current;
  // real CC0 gun models when loaded, otherwise the procedural ones
  const fp = W.models[id + ':fp'] || (W.models[id + ':fp'] = makeGun(W.guns, id, true) || W.build(id, true));
  const tp = W.models[id + ':tp'] || (W.models[id + ':tp'] = makeGun(W.guns, id, false) || W.build(id, false));
  // first person: replace the default viewmodel's children with the weapon model
  const vm = p.vm;
  if (!vm.userData.defaultKids) vm.userData.defaultKids = [...vm.children];
  for (const c of [...vm.children]) vm.remove(c);
  vm.add(fp);
  vm.userData.muzzle = fp.userData.muzzle || vm.userData.muzzle;
  vm.userData.mag = fp.userData.mag || fp.userData.pump || new THREE.Object3D();
  vm.userData.handL = fp.userData.handL || new THREE.Object3D();
  vm.userData.sightHeight = fp.userData.sightHeight;
  vm.userData.sightZ = fp.userData.sightZ;
  // third person: swap the rifle group's content
  const rig = p.model.userData.rifle;
  if (!rig.userData.defaultKids) rig.userData.defaultKids = [...rig.children];
  for (const c of [...rig.children]) rig.remove(c);
  rig.add(tp);
  p.model.userData.muzzle = tp.userData.muzzle || p.model.userData.muzzle;
}

function select(game, id) {
  const W = game.weapons, p = game.player;
  if (W.current === id || !WEAPONS[id]) return;
  W.current = id;
  p.reloading = 0; W.reloadPending = false; p.cooldown = Math.max(p.cooldown, 0.35);
  p.aiming = false;
  applyModels(game);
  game.events.emit('weaponSwitch', { weapon: id });
  game.survival?.toast?.(`${ORDER.indexOf(id) + 1} · ${WEAPONS[id].name}`);
}

function reload(game) {
  const W = game.weapons, p = game.player, d = W.def, s = W.ammo;
  if (d.melee || p.reloading > 0 || s.ammo >= d.mag || s.reserve <= 0) return;
  p.reloading = d.reload; p.reloadTotal = d.reload; p.reloadStage = 0; W.reloadPending = true;
  game.events.emit('reload', { stage: 'out', weapon: W.current });
}

function fire(game) {
  const W = game.weapons, p = game.player, d = W.def, s = W.ammo;
  if (p.cooldown > 0 || p.reloading > 0 || p.downed > 0) return;
  if (d.melee) return melee(game);
  if (s.ammo <= 0) { reload(game); game.events.emit('reload', { stage: 'empty', weapon: W.current }); return; }
  s.ammo--; p.cooldown = d.cooldown; p.recoil = d.kick; p.kick = d.kick;
  const cam = game.camera, origin = cam.position.clone();
  const base = new THREE.Vector3(); cam.getWorldDirection(base);
  const spread = p.aiming || p.scoped ? d.spread : d.hipSpread;
  const muzzle = muzzlePos(game);
  let anyHit = false;
  for (let i = 0; i < d.pellets; i++) {
    const dir = base.clone();
    dir.x += (Math.random() - 0.5) * spread * 2; dir.y += (Math.random() - 0.5) * spread * 2; dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();
    if (d.speed) {
      // ballistic: simulate in update()
      const proj = { pos: origin.clone(), vel: dir.clone().multiplyScalar(d.speed), dmg: d.dmg, g: d.gravity, life: 4, weapon: W.current, from: muzzle.clone() };
      if (d.bolt) { proj.mesh = new THREE.Mesh(W.boltGeo, W.boltMat); proj.mesh.castShadow = true; game.scene.add(proj.mesh); }
      W.projectiles.push(proj);
    } else {
      const hit = hitscan(game, origin, dir, d.range, d.dmg, d.push);
      anyHit ||= hit.hit;
      if (i < 3) tracer(game, muzzle, hit.point, 0.5);
      if (hit.ground && i < 4) game.events.emit('shot', { origin: muzzle, dir, hit: false, point: hit.point, ground: true, weapon: W.current, silent: true, quiet: true });
    }
  }
  game.events.emit('shot', { origin: muzzle, dir: base, hit: anyHit, point: origin.clone().addScaledVector(base, 10), ground: false, weapon: W.current, silent: !!d.silent });
  if (W.current === 'rifle') setTimeout(() => game.events.emit('reload', { stage: 'bolt', weapon: 'rifle' }), 450);
  if (W.current === 'shotgun') { setTimeout(() => game.events.emit('reload', { stage: 'pump', weapon: 'shotgun' }), 380); p.pumpT = 0.5; }
  flash(game, muzzle, d.silent ? 0 : 1);
}

function melee(game) {
  const W = game.weapons, p = game.player, d = W.def;
  p.cooldown = d.cooldown; p.kick = d.kick; p.swing = 1;
  const cam = game.camera, origin = cam.position.clone(), dir = new THREE.Vector3(); cam.getWorldDirection(dir);
  let best = null, bd = d.reach + 0.6;
  for (const t of allTargets(game)) {
    if (t.alive === false) continue;
    _v.copy(t.center).sub(origin);
    const along = _v.dot(dir);
    if (along < 0 || along > bd) continue;
    const off = _v.addScaledVector(dir, -along).length();
    if (off < t.radius + 0.35) { bd = along; best = t; }
  }
  // chop trees for the campfire
  let tree = null;
  if (!best) {
    const tip = origin.clone().addScaledVector(dir, 1.6);
    tree = game.world.collidersNear(tip.x, tip.z).find(t => !t.cabin && !t.rock && !t.camp && Math.hypot(t.x - tip.x, t.z - tip.z) < t.r + 0.5);
    if (tree) { game.inventory.wood = (game.inventory.wood || 0) + 1; game.survival?.toast?.(`Odun +1 (${game.inventory.wood})`); }
  }
  setTimeout(() => { if (best) best.onHit?.(d.dmg, best.center.clone(), dir); }, 120);
  game.events.emit('melee', { hit: !!(best || tree) });
}

function hitscan(game, o, dir, range, dmg, push) {
  let best = range, target = null;
  for (const t of allTargets(game)) {
    if (t.alive === false) continue;
    const d = raySphere(o, dir, t.center, t.radius);
    if (d !== null && d < best) { best = d; target = t; }
  }
  const tg = rayTerrain(game.world, o, dir, best);
  if (tg !== null && tg < best) { best = tg; target = null; }
  const point = o.clone().addScaledVector(dir, best);
  if (target) { target.onHit?.(dmg, point, dir); if (push && target.animal) target.animal.dir?.copy(dir).setY(0).normalize(); }
  return { hit: !!target, ground: tg !== null && !target && tg < range, point };
}

const allTargets = game => [...(game.wildlife?.targets || []), ...(game.zombies?.targets || []), ...(game.military?.targets || [])];

export function update(game, dt) {
  const W = game.weapons;
  if (!W) return;
  const p = game.player;
  // reload stages (sounds) and completion, driven by player.reloading
  if (p.reloading > 0 && p.reloadTotal) {
    const k = 1 - p.reloading / p.reloadTotal;
    if (p.reloadStage === 0 && k > 0.55) { p.reloadStage = 1; game.events.emit('reload', { stage: 'in', weapon: W.current }); }
    if (p.reloadStage === 1 && k > 0.85) { p.reloadStage = 2; game.events.emit('reload', { stage: 'bolt', weapon: W.current }); }
  }
  if (W.reloadPending && p.reloading <= 0) {          // player.js counts the timer down; we fill the magazine
    W.reloadPending = false;
    const s = W.ammo, d = W.def, n = Math.min(d.mag - s.ammo, s.reserve);
    s.ammo += n; s.reserve -= n;
  }
  p.pumpT = Math.max(0, (p.pumpT || 0) - dt);
  p.swing = Math.max(0, (p.swing || 0) - dt * 3);
  if (W.current === 'shotgun' && p.vm?.userData.mag) p.vm.userData.mag.position.z = Math.sin(Math.min(1, (0.5 - p.pumpT) / 0.5) * Math.PI) * 0.08;
  if (W.current === 'axe' && p.vm) p.vm.rotation.x += Math.sin(p.swing * Math.PI) * 1.1;   // chop

  // ballistic projectiles
  for (let i = W.projectiles.length - 1; i >= 0; i--) {
    const pr = W.projectiles[i];
    pr.life -= dt;
    const from = pr.pos.clone();
    pr.vel.y -= pr.g * dt;
    pr.pos.addScaledVector(pr.vel, dt);
    const seg = _w.copy(pr.pos).sub(from); const len = seg.length(); seg.divideScalar(len || 1);
    let hitT = null, best = len;
    for (const t of allTargets(game)) {
      if (t.alive === false) continue;
      const d = raySphere(from, seg, t.center, t.radius);
      if (d !== null && d < best) { best = d; hitT = t; }
    }
    const tg = rayTerrain(game.world, from, seg, best);
    const ground = tg !== null && tg <= best;
    if (pr.mesh) { pr.mesh.position.copy(pr.pos); pr.mesh.lookAt(pr.pos.clone().add(pr.vel)); }
    if (hitT && !ground) {
      const point = from.clone().addScaledVector(seg, best);
      hitT.onHit?.(pr.dmg, point, seg.clone());
      game.events.emit('impactHit', { point, weapon: pr.weapon });
      if (pr.mesh) game.scene.remove(pr.mesh);
      if (pr.weapon === 'rifle') tracer(game, pr.from, point, 0.7);
      W.projectiles.splice(i, 1);
    } else if (ground || pr.life <= 0) {
      const point = from.clone().addScaledVector(seg, ground ? tg : len);
      if (ground) game.events.emit('shot', { origin: point, dir: seg, hit: false, point, ground: true, weapon: pr.weapon, silent: true, quiet: true });
      if (pr.weapon === 'rifle') tracer(game, pr.from, point, 0.7);
      if (pr.mesh) {
        if (ground) { pr.mesh.position.copy(point).addScaledVector(seg, -0.2); W.boltsStuck.push(pr.mesh); }   // stuck in the snow, can be picked up
        else game.scene.remove(pr.mesh);
      }
      W.projectiles.splice(i, 1);
    }
  }
  for (let i = W.tracers.length - 1; i >= 0; i--) {
    const t = W.tracers[i]; t.material.opacity -= dt * 5;
    if (t.material.opacity <= 0) { game.scene.remove(t); t.geometry.dispose(); W.tracers.splice(i, 1); }
  }
  if (W.flash) { W.flash.t -= dt; if (W.flash.t <= 0) W.flash.light.intensity = 0; }

  // HUD: current weapon + ammo
  const el = p?.ui?.ammoEl;
  if (el && p.onFoot) {
    const d = W.def, s = W.ammo;
    el.innerHTML = `${d.name} ${d.melee ? '' : `<b>${s.ammo}</b> / ${s.reserve}`}${p.reloading > 0 ? ' · dolduruluyor…' : ''}` +
      `<br><small>${ORDER.map((id, i) => (id === W.current ? `[${i + 1}]` : `${i + 1}`)).join(' ')}${W.boltsStuck.length ? ' · E: oku al' : ''}</small>`;
  }
}

function pickupBolts(game) {
  const W = game.weapons, p = game.player.position;
  for (let i = W.boltsStuck.length - 1; i >= 0; i--) {
    if (W.boltsStuck[i].position.distanceTo(p) < 2.2) {
      game.scene.remove(W.boltsStuck[i]); W.boltsStuck.splice(i, 1);
      W.state.crossbow.reserve++;
      game.interactHandled = game.time;
      game.survival?.toast?.('Ok geri alındı');
    }
  }
}

function muzzlePos(game) {
  const p = game.player, m = p.fps && p.vm?.visible ? p.vm.userData.muzzle : p.model.userData.muzzle;
  return m ? m.getWorldPosition(new THREE.Vector3()) : game.camera.position.clone();
}

function tracer(game, a, b, op) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#fff3c4', transparent: true, opacity: op }));
  l.frustumCulled = false;
  game.scene.add(l); game.weapons.tracers.push(l);
}

function flash(game, pos, k) {
  const W = game.weapons;
  if (!W.flash) { const light = new THREE.PointLight('#ffcf80', 0, 14, 2); game.scene.add(light); W.flash = { light, t: 0 }; }
  W.flash.light.position.copy(pos); W.flash.light.intensity = 30 * k; W.flash.t = 0.06;
}

function raySphere(o, d, c, r) {
  _v.copy(o).sub(c);
  const b = _v.dot(d), cc = _v.lengthSq() - r * r, disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : null;
}

function rayTerrain(world, o, d, maxT) {
  let prev = 0;
  for (let t = 0.3; t < maxT; t += 0.6) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < world.heightAt(x, z)) {
      let a = prev, b = t;
      for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (o.y + d.y * m < world.heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
      return b;
    }
    for (const tr of world.collidersNear(x, z)) {
      if (tr.cabin) continue;
      if ((x - tr.x) ** 2 + (z - tr.z) ** 2 < (tr.r * 0.7) ** 2 && y < tr.y + 6) return t;
    }
    prev = t;
  }
  return null;
}
