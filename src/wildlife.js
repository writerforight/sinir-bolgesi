import * as THREE from 'three';

// One readable, non-hostile wildlife encounter. The deer flees from engine noise.
export function init(game) {
  const { world, scene } = game;
  const rand = (() => { let s = 991; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();
  const start = new THREE.Vector3(105 + rand() * 22, 0, -15 - rand() * 26);
  start.y = world.heightAt(start.x, start.z);
  const deer = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: '#9a6442', roughness: 0.92, flatShading: true, transparent: true });
  const dark = new THREE.MeshStandardMaterial({ color: '#51372b', roughness: 1, flatShading: true, transparent: true });
  const cream = new THREE.MeshStandardMaterial({ color: '#ead9bc', roughness: 1, flatShading: true, transparent: true });
  function part(geo, mat, pos, scale, rotY = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.scale.set(...scale); m.rotation.y = rotY; m.castShadow = true; deer.add(m); return m;
  }
  part(new THREE.IcosahedronGeometry(0.62, 1), coat, [0, 1.05, 0], [1.35, 0.86, 0.72]);
  part(new THREE.SphereGeometry(0.32, 8, 6), coat, [0.63, 1.55, 0], [0.8, 0.75, 0.75], -0.3);
  part(new THREE.ConeGeometry(0.11, 0.48, 5), dark, [0.9, 1.6, 0.13], [1, 1, 1], -0.65);
  part(new THREE.ConeGeometry(0.07, 0.5, 5), coat, [0.53, 2.0, -0.18], [1, 1, 1], -0.3);
  part(new THREE.ConeGeometry(0.07, 0.48, 5), coat, [0.54, 2.0, 0.18], [1, 1, 1], -0.25);
  part(new THREE.SphereGeometry(0.08, 6, 5), cream, [0.9, 1.68, 0.26], [1, 1, 1]);
  const legs = [];
  for (const x of [-0.38, 0.38]) for (const z of [-0.32, 0.32]) legs.push(part(new THREE.CylinderGeometry(0.055, 0.075, 0.8, 5), dark, [x, 0.4, z], [1, 1, 1]));
  deer.position.copy(start);
  scene.add(deer);

  const tracks = new THREE.Group();
  const trackMat = new THREE.MeshBasicMaterial({ color: '#8594a4', transparent: true, opacity: 0.65 });
  for (let i = 0; i < 7; i++) {
    const hoof = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 4), trackMat);
    hoof.rotation.x = Math.PI; hoof.position.set(start.x - 1.8 - i * 0.65, world.heightAt(start.x - 1.8 - i * 0.65, start.z) + 0.05, start.z + Math.sin(i * 1.4) * 0.6); tracks.add(hoof);
  }
  scene.add(tracks);
  let fleeing = false, fade = 1;
  const dir = new THREE.Vector3();
  const label = document.createElement('div');
  label.id = 'wildlife-note'; label.textContent = 'Taze geyik izleri'; document.body.appendChild(label);
  function update(g, dt) {
    const vehicle = g.vehicle;
    if (!vehicle?.body) return;
    const p = vehicle.body.position;
    const dist = Math.hypot(p.x - deer.position.x, p.z - deer.position.z);
    const loud = Math.abs(vehicle.speed || 0) > 3.2;
    if (!fleeing && dist < 27 && loud) {
      fleeing = true; fade = 1;
      dir.set(deer.position.x - p.x, 0, deer.position.z - p.z).normalize();
      g.events.emit('wildlife', { kind: 'deer', state: 'flee', distance: dist });
    }
    if (fleeing && fade > 0) {
      deer.position.addScaledVector(dir, dt * 8);
      deer.position.y = world.heightAt(deer.position.x, deer.position.z);
      deer.rotation.y = Math.atan2(dir.x, dir.z);
      fade = Math.max(0, fade - dt * 0.35);
      deer.traverse(o => { if (o.isMesh) o.material.opacity = fade; });
      if (fade === 0) deer.visible = false;
    }
    label.style.opacity = dist < 75 ? String(Math.min(1, (75 - dist) / 24)) : '0';
    label.textContent = fleeing ? 'Geyik motor sesinden ürküp kaçtı' : (dist < 45 ? 'Yakında geyik var — motor sesini duyabilir' : 'Taze geyik izleri');
    label.style.left = `${Math.max(16, Math.min(innerWidth - 260, innerWidth / 2 + (deer.position.x - p.x) * 1.1))}px`;
    label.style.top = `${Math.max(16, Math.min(innerHeight - 60, innerHeight / 2 + (deer.position.z - p.z) * 0.8))}px`;
    if (fleeing) tracks.visible = false;
  }
  game._wildlifeUpdate = update;
}

export function update(game, dt) { game._wildlifeUpdate?.(game, dt); }
