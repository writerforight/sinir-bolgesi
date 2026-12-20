import * as THREE from 'three';

// Crows: small flocks circling over the woods. A gunshot nearby scatters them for a while.
const FLOCKS = [[60, -90], [-140, -20], [120, 150]];
const PER = 7;
let birds = [];

export function init(game) {
  const body = new THREE.MeshStandardMaterial({ color: '#1d2026', flatShading: true, roughness: 0.8 });
  const bodyGeo = new THREE.ConeGeometry(0.12, 0.55, 4); bodyGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -0.12), new THREE.Vector3(0.6, 0.02, 0.05), new THREE.Vector3(0, 0, 0.16)]);
  wingGeo.computeVertexNormals();
  const wingMat = new THREE.MeshStandardMaterial({ color: '#23262d', side: THREE.DoubleSide, flatShading: true });
  FLOCKS.forEach(([cx, cz], f) => {
    for (let i = 0; i < PER; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bodyGeo, body));
      const l = new THREE.Mesh(wingGeo, wingMat), r = new THREE.Mesh(wingGeo, wingMat);
      r.scale.x = -1;
      g.add(l, r);
      g.scale.setScalar(1.7);
      game.scene.add(g);
      const a0 = Math.random() * Math.PI * 2;
      g.position.set(cx + Math.cos(a0) * 20, game.world.heightAt(cx, cz) + 26, cz + Math.sin(a0) * 20);
      birds.push({
        g, l, r, f,
        home: new THREE.Vector2(cx, cz),
        ang: a0,
        rad: 14 + Math.random() * 16,
        alt: 22 + Math.random() * 10,
        spd: 0.25 + Math.random() * 0.15,
        flap: Math.random() * 6,
        scare: 0,
        dir: new THREE.Vector3(),
      });
    }
  });
  game.events.on('shot', e => {
    for (const b of birds) {
      if (b.g.position.distanceTo(e.origin) < 140) {
        b.scare = 14 + Math.random() * 6;
        b.dir.set(b.g.position.x - e.origin.x, 0, b.g.position.z - e.origin.z).normalize();
        b.dir.y = 0.35;
      }
    }
    game.events.emit('wildlife', { kind: 'crow', state: 'flee' });
  });
}

export function update(game, dt) {
  const t = game.time;
  for (const b of birds) {
    const g = b.g, prev = g.position.clone();
    if (b.scare > 0) {
      // flee away and up, then slowly drift back home
      b.scare -= dt;
      g.position.addScaledVector(b.dir, 16 * dt);
      b.flap += dt * 22;
    } else {
      b.ang += b.spd * dt;
      const tx = b.home.x + Math.cos(b.ang) * b.rad, tz = b.home.y + Math.sin(b.ang) * b.rad;
      const ty = game.world.heightAt(b.home.x, b.home.y) + b.alt + Math.sin(t * 0.5 + b.rad) * 2;
      const k = Math.min(1, dt * 0.8);
      g.position.x += (tx - g.position.x) * k; g.position.y += (ty - g.position.y) * k; g.position.z += (tz - g.position.z) * k;
      // glide most of the time, flap now and then
      b.flap += dt * (Math.sin(t * 0.7 + b.rad) > 0.3 ? 14 : 2);
    }
    const a = Math.sin(b.flap) * 0.7;
    b.l.rotation.z = a; b.r.rotation.z = -a;
    const v = g.position.clone().sub(prev);
    if (v.lengthSq() > 1e-6) g.lookAt(g.position.clone().add(v));
  }
}
