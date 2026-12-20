import * as THREE from 'three';

// Home camp next to the spawn: tent, log benches, a crackling fire with sparks.
// The fire warms you up; E next to it cooks one piece of meat (health + warmth).
const CAMP = new THREE.Vector3(-9, 0, 7);
let fire, light, flames = [], sparks, sparkData;

export function init(game) {
  const { scene, world } = game;
  CAMP.y = world.heightAt(CAMP.x, CAMP.z);
  const g = new THREE.Group();
  g.position.copy(CAMP);
  scene.add(g);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, ...o });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };

  // fire pit: ring of stones + crossed logs
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = add(new THREE.DodecahedronGeometry(0.22, 0), M('#7d8288'), Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75);
    s.rotation.set(a, a * 2, 0);
  }
  for (let i = 0; i < 4; i++) {
    const log = add(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 5), M('#4a3020'), 0, 0.18, 0);
    log.rotation.set(Math.PI / 2 - 0.35, (i / 4) * Math.PI * 2, 0);
    log.position.set(Math.cos(i * 1.57) * 0.18, 0.2, Math.sin(i * 1.57) * 0.18);
  }
  const flameMat = new THREE.MeshBasicMaterial({ color: '#ff9a2e', transparent: true, opacity: 0.9, depthWrite: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.95, depthWrite: false });
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.18 + (i % 2) * 0.06, 0.8, 5), i < 2 ? coreMat : flameMat);
    f.position.set((Math.random() - 0.5) * 0.25, 0.55, (Math.random() - 0.5) * 0.25);
    f.userData.seed = Math.random() * 10;
    g.add(f);
    flames.push(f);
  }
  light = new THREE.PointLight('#ff8a3c', 6, 18, 1.6);
  light.position.set(0, 1.2, 0);
  g.add(light);

  // tent (A-frame) and benches
  const tri = new THREE.Shape([new THREE.Vector2(-1.25, 0), new THREE.Vector2(1.25, 0), new THREE.Vector2(0, 1.7)]);
  const tentGeo = new THREE.ExtrudeGeometry(tri, { depth: 2.4, bevelEnabled: false });
  tentGeo.translate(0, 0, -1.2);
  const tent = new THREE.Mesh(tentGeo, M('#3d6b5a'));
  tent.position.set(-3.4, 0, -2.4); tent.rotation.y = 0.5;
  tent.castShadow = true; tent.receiveShadow = true; g.add(tent);
  const door = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1.0)])), new THREE.MeshBasicMaterial({ color: '#1d2a26' }));
  door.position.set(0, 0.01, 1.21); tent.add(door);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 2.5), M('#f2f5f9'));
  ridge.position.set(0, 1.68, 0); tent.add(ridge);
  for (const [x, z, r] of [[1.9, 0.6, 0.3], [-0.6, 2.0, 1.4]]) {
    const b = add(new THREE.CylinderGeometry(0.17, 0.19, 1.4, 6), M('#5b3d29'), x, 0.17, z);
    b.rotation.set(0, r, Math.PI / 2);
  }
  // a crate with the supplies
  add(new THREE.BoxGeometry(0.8, 0.55, 0.6), M('#8a6a44'), 2.4, 0.28, -1.6).rotation.y = 0.3;

  // sparks: small additive points that rise and die
  const N = 60;
  sparkData = Array.from({ length: N }, () => ({ life: 0, v: new THREE.Vector3() }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffb347', size: 0.07, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false;
  g.add(sparks);

  // the camp is a solid obstacle for the truck around the pit and the tent
  world.addCollider({ x: CAMP.x, z: CAMP.z, y: CAMP.y, r: 1.0, camp: true });
  world.camp = { position: CAMP, radius: 7 };
  game.compass?.markers?.push({ color: '#ff8a3c', label: 'KAMP', get: () => Math.hypot(posOf(game).x - CAMP.x, posOf(game).z - CAMP.z) > 30 ? CAMP : null });

  addEventListener('keydown', e => {
    if (e.code !== 'KeyE' || !game.started || !game.player?.onFoot) return;
    if (game.interactHandled === game.time) return;
    if (game.player.position.distanceTo(CAMP) > 3.2) return;
    game.interactHandled = game.time;
    const inv = game.inventory;
    if (inv.meat > 0) {
      inv.meat--;
      game.player.health = Math.min(100, game.player.health + 30);
      if (game.survival) game.survival.warmth = Math.min(100, game.survival.warmth + 20);
      game.survival?.toast?.(`Et pişirildi ve yendi · sağlık +30 (kalan et: ${inv.meat})`);
      game.events.emit('cook', {});
    } else game.survival?.toast?.('Ateş seni ısıtıyor · pişirecek et yok');
  });
}

const posOf = game => game.player?.onFoot ? game.player.position : game.vehicle.body.position;

export function update(game, dt) {
  const t = game.time;
  for (const f of flames) {
    const s = f.userData.seed;
    const k = 0.75 + Math.sin(t * 9 + s) * 0.15 + Math.sin(t * 23 + s * 3) * 0.1;
    f.scale.set(1 - (k - 1) * 0.5, k, 1 - (k - 1) * 0.5);
    f.rotation.y += dt * 2;
    f.position.y = 0.2 + 0.4 * k;
  }
  light.intensity = 5 + Math.sin(t * 13) * 0.8 + Math.sin(t * 31) * 0.6 + (Math.random() - 0.5) * 0.6;

  const pos = sparks.geometry.attributes.position;
  for (let i = 0; i < sparkData.length; i++) {
    const sp = sparkData[i];
    sp.life -= dt;
    if (sp.life <= 0) {
      if (Math.random() < dt * 8) {
        sp.life = 0.8 + Math.random() * 1.2;
        pos.setXYZ(i, (Math.random() - 0.5) * 0.3, 0.5, (Math.random() - 0.5) * 0.3);
        sp.v.set((Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 1.5, (Math.random() - 0.5) * 0.5);
      } else { pos.setXYZ(i, 0, -50, 0); continue; }
    }
    const w = game.weather?.wind;
    pos.setXYZ(i,
      pos.getX(i) + (sp.v.x + (w ? w.x * 0.15 : 0)) * dt + Math.sin(t * 7 + i) * 0.004,
      pos.getY(i) + sp.v.y * dt,
      pos.getZ(i) + (sp.v.z + (w ? w.z * 0.15 : 0)) * dt);
  }
  pos.needsUpdate = true;

  // warmth near the fire (on top of survival's own cooling)
  const p = posOf(game);
  if (game.survival && Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 6) game.survival.warmth = Math.min(100, game.survival.warmth + 9 * dt);

  const tip = game.player?.ui?.tip;
  if (tip && game.player.onFoot && game.player.position.distanceTo(CAMP) < 3.2 && !tip.textContent) tip.textContent = 'E: ateşte et pişir';
}
