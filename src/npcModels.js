import * as THREE from 'three';

const coatColors = ['#3d6b4a', '#2f4a6b', '#b8892f', '#5a5f66', '#7a2f35', '#a8916a'];
const skinColors = ['#d0a17e', '#b98260', '#e0b894', '#986b50', '#c78f6c', '#d8ad8d'];
const mat = (color, roughness = 0.92) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });

export function buildSurvivor(variant) {
  const trader = variant === 'trader';
  const i = Number.isInteger(variant) ? ((variant % 6) + 6) % 6 : 0;
  const group = new THREE.Group();
  const coat = mat(trader ? '#554b3c' : coatColors[i]);
  const skin = mat(skinColors[i]);
  const dark = mat('#302d2a'), hair = mat(['#40352d','#292521','#6b4b32','#4b4d50','#382b29','#776047'][i]);
  const trim = mat(trader ? '#78664b' : '#373a38');
  const add = (parent, geometry, material, pos, scale) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...pos); if (scale) mesh.scale.set(...scale); parent.add(mesh); return mesh;
  };
  const capsule = (parent, radius, length, material, pos, scale) => add(parent, new THREE.CapsuleGeometry(radius, length, 3, 6), material, pos, scale);

  // Legs pivot at the hips; positive X rotation swings them toward the -Z facing direction.
  const legL = new THREE.Group(); legL.position.set(-0.15, 0.88, 0); group.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.15, 0.88, 0); group.add(legR);
  for (const leg of [legL, legR]) {
    capsule(leg, 0.105, 0.57, coat, [0, -0.39, 0]);
    capsule(leg, 0.105, 0.15, dark, [0, -0.79, -0.045], [1, 0.7, 1.35]);
  }
  const torso = new THREE.Group(); torso.position.y = 1.03; group.add(torso);
  capsule(torso, 0.27, 0.52, coat, [0, 0.04, 0], [1, 1.05, 0.72]);
  capsule(torso, 0.115, 0.16, skin, [0, 0.48, 0]);
  const armL = new THREE.Group(); armL.position.set(-0.29, 0.36, 0); torso.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.29, 0.36, 0); torso.add(armR);
  for (const arm of [armL, armR]) {
    capsule(arm, 0.105, 0.42, coat, [0, -0.27, 0]);
    capsule(arm, 0.09, 0.13, dark, [0, -0.54, -0.015]);
  }
  const head = new THREE.Group(); head.position.set(0, 0.66, 0); torso.add(head);
  add(head, new THREE.IcosahedronGeometry(0.19, 1), skin, [0, 0, 0], [0.86, 1.1, 0.9]);
  add(head, new THREE.BoxGeometry(0.07, 0.055, 0.025), dark, [-0.065, 0.015, -0.163]);
  add(head, new THREE.BoxGeometry(0.07, 0.055, 0.025), dark, [0.065, 0.015, -0.163]);

  const beard = [1, 3, 5].includes(i) || trader;
  if (beard) capsule(head, 0.105, 0.10, hair, [0, -0.115, -0.015], [1, 0.8, 0.85]);
  if (trader) {
    // Fur hood and a broad, compact pack with readable cargo details.
    capsule(head, 0.22, 0.10, trim, [0, 0.13, 0], [1.12, 0.75, 1.05]);
  } else {
    const hat = ['beanie', 'fur', 'hood', 'bare', 'beanie', 'fur'][i];
    if (hat === 'beanie') capsule(head, 0.195, 0.08, trim, [0, 0.17, 0], [1.04, 0.72, 1.02]);
    else if (hat === 'fur') {
      add(head, new THREE.IcosahedronGeometry(0.205, 0), trim, [0, 0.16, 0], [1, 0.65, 1]);
      capsule(head, 0.2, 0.045, dark, [0, 0.09, -0.015], [1.05, 0.7, 1]);
    } else if (hat === 'hood') capsule(head, 0.23, 0.12, coat, [0, 0.13, 0.015], [1.12, 0.8, 1.08]);
    else add(head, new THREE.IcosahedronGeometry(0.17, 0), hair, [0, 0.16, 0.015], [1, 0.46, 1]);
  }
  // Pack on the back, or a slim diagonal rifle sling across the coat.
  if (trader) {
    add(group, new THREE.BoxGeometry(0.42, 0.43, 0.22), trim, [0, 1.05, 0.27]);
    add(group, new THREE.BoxGeometry(0.18, 0.16, 0.18), mat('#80613c'), [-0.12, 1.35, 0.29]);
    add(group, new THREE.BoxGeometry(0.18, 0.16, 0.18), mat('#9a7849'), [0.12, 1.34, 0.29]);
    const pot = add(group, new THREE.CylinderGeometry(0.075, 0.09, 0.12, 7), dark, [0.27, 0.94, 0.27]);
    pot.rotation.z = Math.PI / 2;
    const lantern = new THREE.Group(); lantern.position.set(-0.3, 0.78, -0.05); group.add(lantern);
    add(lantern, new THREE.BoxGeometry(0.12, 0.16, 0.1), mat('#d5a74a'), [0, 0, 0]);
    add(lantern, new THREE.TorusGeometry(0.055, 0.009, 4, 8, Math.PI), dark, [0, 0.1, 0]);
  } else if (i % 2 === 0) {
    add(group, new THREE.BoxGeometry(0.34, 0.42, 0.16), dark, [0, 1.03, 0.25]);
    add(group, new THREE.BoxGeometry(0.05, 0.43, 0.025), trim, [-0.11, 1.03, 0.34]);
    add(group, new THREE.BoxGeometry(0.05, 0.43, 0.025), trim, [0.11, 1.03, 0.34]);
  } else {
    const sling = add(torso, new THREE.BoxGeometry(0.045, 0.78, 0.035), trim, [0, 0.02, -0.205]);
    sling.rotation.z = -0.38;
  }
  const weaponMount = new THREE.Object3D(); weaponMount.position.set(0, -0.52, -0.02); armR.add(weaponMount);
  group.userData = { torso, head, legL, legR, armL, armR, weaponMount };
  return group;
}
