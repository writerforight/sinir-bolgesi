import * as THREE from 'three';
import { loadLibrary, makeCharacter, addProps, PALETTES } from './charanim.js';

// Friendly NPCs: a trader at the camp, survivors stranded at far cabins, and companions.
// Walk up to a stranded survivor and press E: they join you. G cycles orders: follow → wait → guard.
// Companions ride in the truck, and shoot zombies and wolves they can see.
const ORDERS = ['follow', 'wait', 'guard'];
const ORDER_TR = { follow: 'TAKİP ET', wait: 'BEKLE', guard: 'BURAYI KORU' };
const LINES = {
  rescued: ['Sonunda biri geldi! Seninle geliyorum.', 'Üç gecedir burada mahsurum… teşekkürler.', 'Tüfeğim var, mermim az. Gidelim.'],
  spot: ['Sol tarafta biri var!', 'Zombi! Arkanı kolla!', 'Hareket var, ağaçların arasında.'],
  follow: ['Arkandayım.', 'Peşindeyim.'], wait: ['Burada beklerim.', 'Tamam, yerimden kımıldamam.'], guard: ['Burayı tutarım.', 'Gelen olursa vururum.'],
  ride: ['Sür bakalım.', 'Isıtıcıyı aç şunun.'],
};
const _v = new THREE.Vector3();

export async function init(game) {
  let build = null;
  try { build = (await import('./npcModels.js?v=' + Date.now())).buildSurvivor; } catch { /* simple fallback below */ }
  const make = variant => (build ? build(variant) : fallbackModel(variant));
  const N = game.npcs = { list: [], companions: [], trader: null };

  // trader by the camp fire
  const camp = game.world.camp?.position || new THREE.Vector3(-9, 0, 7);
  const tpos = new THREE.Vector3(camp.x + 3.2, 0, camp.z - 2.4);
  tpos.y = game.world.heightAt(tpos.x, tpos.z);
  N.trader = addNpc(game, make('trader'), tpos, { role: 'trader', name: 'Yaşlı Ruslan' });
  N.trader.position = N.trader.obj.position;
  N.trader.obj.rotation.y = 2.2;

  // stranded survivors at the far cabins
  const far = [...game.world.cabins].sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z)).slice(0, 3);
  far.forEach((c, i) => {
    const p = new THREE.Vector3(c.x - 5, 0, c.z - 4);   // away from the fuel cans by the door
    p.y = game.world.heightAt(p.x, p.z);
    addNpc(game, make(i), p, { role: 'stranded', name: ['Mira', 'Kerem', 'Aleks'][i] });
  });

  // rigged bodies for everyone once the animation library is loaded
  loadLibrary().then(lib => N.list.forEach((n, i) => {
    const pal = n.role === 'trader' ? { top: '#6b4a32', pants: '#3a3128', boots: '#241f1b', skin: '#c99a76', hands: '#3a2f27', accent: '#d8cbb0' } : PALETTES.survivor[i % 3];
    const ch = makeCharacter(lib, pal);
    addProps(ch, 'survivor');
    for (const c of [...n.obj.children]) if (c !== n.gun) c.visible = false;
    n.obj.add(ch.root);
    if (n.gun) { ch.bones.handR.add(n.gun); n.gun.position.set(0.02, 0.08, 0.03); n.gun.rotation.set(Math.PI / 2, 0, Math.PI); }
    n.rig = ch;
  }));

  // speech bubbles
  const layer = document.createElement('div');
  layer.id = 'npc-layer';
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:13px system-ui;color:#fff';
  document.body.appendChild(layer);
  N.layer = layer;

  addEventListener('keydown', e => {
    if (!game.started || !game.player?.onFoot) return;
    if (e.code === 'KeyE') {
      if (game.interactHandled === game.time) return;
      const s = N.list.find(n => n.role === 'stranded' && n.obj.position.distanceTo(game.player.position) < 3.5);
      if (s) { game.interactHandled = game.time; recruit(game, s); }
    }
    if (e.code === 'KeyG' && N.companions.length) {
      const next = ORDERS[(ORDERS.indexOf(N.companions[0].order) + 1) % ORDERS.length];
      for (const c of N.companions) { c.order = next; c.home = c.obj.position.clone(); say(c, pick(LINES[next])); }
      game.survival?.toast?.(`Emir: ${ORDER_TR[next]} (G)`);
    }
  });
  game.events.on('enterVehicle', () => { for (const c of N.companions) if (c.order === 'follow' && c.obj.position.distanceTo(game.vehicle.body.position) < 25) { c.riding = true; c.obj.visible = false; say(c, pick(LINES.ride)); } });
  game.events.on('exitVehicle', () => {
    for (const c of N.companions) if (c.riding) {
      c.riding = false; c.obj.visible = true;
      c.obj.position.copy(_v.set(2.0, 0, 0.6).applyQuaternion(game.vehicle.body.quaternion).add(game.vehicle.body.position));
      c.obj.position.y = game.world.heightAt(c.obj.position.x, c.obj.position.z);
    }
  });
}

function addNpc(game, obj, pos, opts) {
  obj.position.copy(pos);
  obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  game.scene.add(obj);
  const n = { obj, rig: obj.userData, ...opts, phase: Math.random() * 6, breath: Math.random() * 6, speed: 0, cooldown: 0, bubble: null, bubbleT: 0, aim: 0, waveT: 0 };
  // a rifle in the hands of survivors (simple shape) so the shooting reads
  if (opts.role !== 'trader') {
    const gun = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#6b4528', flatShading: true }), steel = new THREE.MeshStandardMaterial({ color: '#33363b', flatShading: true, metalness: 0.5 });
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.5), wood); stock.position.z = 0.15; gun.add(stock);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.7, 6), steel); barrel.rotation.x = Math.PI / 2; barrel.position.z = -0.4; gun.add(barrel);
    gun.position.set(0.18, 1.25, -0.3);
    obj.add(gun);
    n.gun = gun;
  }
  game.npcs.list.push(n);
  return n;
}

function recruit(game, n) {
  n.role = 'companion'; n.order = 'follow';
  game.npcs.companions.push(n);
  say(n, pick(LINES.rescued));
  game.survival?.toast?.(`${n.name} sana katıldı · G: emir ver`);
  game.events.emit('npc', { state: 'join', name: n.name });
}

export function update(game, dt) {
  const N = game.npcs;
  if (!N) return;
  const p = game.player, w = game.world;
  const leader = p.onFoot ? p.position : game.vehicle.body.position;
  for (const n of N.list) {
    n.cooldown -= dt; n.breath += dt * 1.6; n.waveT -= dt;
    if (n.riding) { n.obj.position.copy(game.vehicle.body.position); continue; }
    const pos = n.obj.position;
    let goal = null, run = false;
    if (n.role === 'companion') {
      if (n.order === 'follow') {
        const d = Math.hypot(leader.x - pos.x, leader.z - pos.z);
        if (d > 3.5) { goal = _v.set(leader.x, 0, leader.z).clone(); run = d > 9; }
      } else if (n.order === 'guard' || n.order === 'wait') {
        const d = n.home ? Math.hypot(n.home.x - pos.x, n.home.z - pos.z) : 0;
        if (d > 1) goal = n.home.clone();
      }
      combat(game, n, dt);
    } else if (n.role === 'stranded') {
      // wave at the player when they come close
      const d = pos.distanceTo(leader);
      if (d < 40 && n.waveT <= 0) { n.waveT = 6; if (d < 25) say(n, 'Hey! Buraya! Yardım et!'); }
      n.waving = d < 40;
    }

    // move: steer straight, keep off trees and the truck
    n.speed += ((goal ? (run ? 5.2 : 2.6) : 0) - n.speed) * Math.min(1, dt * 4);
    if (goal && n.speed > 0.05) {
      const dx = goal.x - pos.x, dz = goal.z - pos.z, l = Math.hypot(dx, dz) || 1;
      const yaw = Math.atan2(-dx, -dz);
      let dy = yaw - n.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (n.aim <= 0) n.obj.rotation.y += dy * Math.min(1, dt * 6);
      pos.x += dx / l * n.speed * dt; pos.z += dz / l * n.speed * dt;
    }
    for (const t of w.collidersNear(pos.x, pos.z)) {
      const ex = pos.x - t.x, ez = pos.z - t.z, ed = Math.hypot(ex, ez), min = t.r + 0.4;
      if (ed < min && ed > 1e-4) { pos.x += ex / ed * (min - ed); pos.z += ez / ed * (min - ed); }
    }
    pos.y = w.heightAt(pos.x, pos.z);
    const adt = game.anim ? game.anim.gate(n, dt) : dt;
    if (n.rig) rigNpc(game, n, adt);
    else if (adt) animate(n, adt);
    bubble(game, n, dt);
  }
}

function combat(game, n, dt) {
  n.aim = Math.max(0, n.aim - dt);
  const pos = n.obj.position;
  // nearest living hostile within 35 m
  let best = null, bd = 35;
  for (const t of [...(game.zombies?.targets || []), ...(game.wildlife?.targets || [])]) {
    if (t.alive === false || (t.kind !== 'zombie' && t.kind !== 'wolf')) continue;
    if (t.kind === 'zombie' && !t.radius) continue;
    const d = t.center.distanceTo(pos);
    if (d < bd) { bd = d; best = t; }
  }
  if (!best) return;
  if (!n.spotted || game.time - n.spotted > 20) { n.spotted = game.time; say(n, pick(LINES.spot)); }
  n.aim = 0.6;
  n.obj.rotation.y = Math.atan2(-(best.center.x - pos.x), -(best.center.z - pos.z));
  if (n.cooldown > 0) return;
  n.cooldown = 1.3 + Math.random() * 0.6;
  const dir = best.center.clone().sub(_v.copy(pos).setY(pos.y + 1.5)).normalize();
  if (Math.random() < 0.6 + Math.max(0, (20 - bd) / 40)) best.onHit?.(0.9, best.center.clone(), dir);
  const muzzle = n.gun ? n.gun.localToWorld(new THREE.Vector3(0, 0, -0.75)) : pos.clone().setY(pos.y + 1.4);
  game.events.emit('shot', { origin: muzzle, dir, hit: true, point: best.center.clone(), ground: false, weapon: 'rifle', npc: true });
  n.rig?.animator.play('Pistol_Shoot', { speed: 1.4 });
}

function animate(n, dt) {
  const r = n.rig;
  if (!r.legL) return;
  const amp = Math.min(1, n.speed / 2.6) * (n.speed > 4 ? 1 : 0.6);
  n.phase += dt * (2 + n.speed * 2.6);
  const sw = Math.sin(n.phase) * amp;
  r.legL.rotation.x = sw; r.legR.rotation.x = -sw;
  if (r.torso) { r.torso.position.y = (r.torso.userData.y0 ??= r.torso.position.y) + Math.abs(Math.sin(n.phase)) * 0.05 * amp + Math.sin(n.breath) * 0.01; r.torso.rotation.x = -(n.speed > 4 ? 0.2 : 0.05 * amp); }
  if (n.aim > 0) {                                   // shouldering the rifle
    r.armR.rotation.x = 1.45; r.armL.rotation.x = 1.35; r.armL.rotation.z = 0.35;
    if (n.gun) { n.gun.position.set(0.12, 1.45, -0.45); n.gun.rotation.set(0, 0, 0); }
  } else if (n.waving) {
    r.armR.rotation.x = 2.8; r.armR.rotation.z = 0.4 + Math.sin(n.breath * 6) * 0.35; r.armL.rotation.x = -sw * 0.6;
  } else {
    r.armL.rotation.x = -sw * 0.7; r.armR.rotation.x = sw * 0.7; r.armL.rotation.z = 0; r.armR.rotation.z = 0;
    if (n.gun) { n.gun.position.set(0.25, 1.05, -0.15); n.gun.rotation.set(0.9, 0, 0.2); }
  }
  if (r.head) r.head.rotation.y = Math.sin(n.breath * 0.4) * 0.3;
}

function rigNpc(game, n, adt) {
  const A = n.rig.animator;
  const near = n.obj.position.distanceTo(game.player?.onFoot ? game.player.position : game.vehicle.body.position) < 6;
  const uf = !(n.aim > 0);                            // aiming takes the upper body away from the base clip
  if (n.speed > 4) A.setBase('Jog_Fwd_Loop', { speed: n.speed / 4.2, upperFromBase: uf });
  else if (n.speed > 0.3) A.setBase('Walk_Loop', { speed: n.speed / 1.6, upperFromBase: uf });
  else if (n.waving) A.setBase('Idle_Rail_Call');
  else if (n.role === 'trader') A.setBase(near ? 'Idle_Talking_Loop' : 'Idle_FoldArms_Loop');
  else A.setBase('Idle_Loop', { upperFromBase: uf });
  A.setUpper(n.aim > 0 ? 'Pistol_Aim_Neutral' : null);
  if (adt) A.update(adt);
}

function say(n, text) { n.say = text; n.bubbleT = 4; }

function bubble(game, n, dt) {
  n.bubbleT -= dt;
  if (!n.bubble) {
    n.bubble = document.createElement('div');
    n.bubble.style.cssText = 'position:absolute;transform:translate(-50%,-100%);background:#101820cc;padding:4px 9px;border-radius:8px;white-space:nowrap;border:1px solid #ffb45455';
    game.npcs.layer.appendChild(n.bubble);
  }
  const near = n.obj.position.distanceTo(game.camera.position) < 45;
  const label = n.role === 'trader' ? 'TÜCCAR · E' : n.role === 'stranded' ? 'E: kurtar' : ORDER_TR[n.order];
  const show = n.obj.visible && near && (n.bubbleT > 0 || n.obj.position.distanceTo(game.camera.position) < 14);
  if (!show) { n.bubble.style.display = 'none'; return; }
  _v.copy(n.obj.position); _v.y += 2.15;
  _v.project(game.camera);
  if (_v.z > 1) { n.bubble.style.display = 'none'; return; }
  n.bubble.style.display = 'block';
  n.bubble.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px';
  n.bubble.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px';
  n.bubble.innerHTML = `<b style="color:#ffb454">${n.name}</b>${n.bubbleT > 0 ? ' · ' + n.say : ` <small style="opacity:.7">${label}</small>`}`;
}

const pick = a => a[Math.floor(Math.random() * a.length)];

function fallbackModel(variant) {
  const g = new THREE.Group();
  const col = ['#3d6b4a', '#2f4a6b', '#b8892f', '#5a5f66', '#7a2f35', '#a8916a'][typeof variant === 'number' ? variant % 6 : 0];
  const M = c => new THREE.MeshStandardMaterial({ color: c, flatShading: true });
  const cap = (r, l, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 3, 6), m);
  const torso = new THREE.Group(); torso.position.y = 1.15; g.add(torso);
  torso.add(cap(0.28, 0.35, M(col)));
  const head = cap(0.17, 0.05, M('#d9a984')); head.position.y = 0.55; torso.add(head);
  const limb = (x, y, parent) => { const pv = new THREE.Group(); pv.position.set(x, y, 0); const m = cap(0.08, 0.55, M(col)); m.position.y = -0.38; pv.add(m); parent.add(pv); return pv; };
  g.userData = { torso, head, legL: limb(-0.14, 0.82, g), legR: limb(0.14, 0.82, g), armL: limb(-0.36, 0.3, torso), armR: limb(0.36, 0.3, torso) };
  return g;
}
