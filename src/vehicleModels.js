import * as THREE from 'three';

const COLORS = {
  green: 0x3e5a4a,
  blue: 0x5a6f86,
  cream: 0xc9bfa5,
  rust: 0x7a3b2c,
  bus: 0xc9a227,
  glass: 0x26313d,
  snow: 0xeef3f8,
  rubber: 0x252a2d,
  metal: 0x687078,
};

function material(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.88, flatShading: true, ...extra });
}

function buildVehicle(kind, opts = {}) {
  const group = new THREE.Group();
  const wheels = [];
  const lights = [];
  const bodyColor = opts.color ?? (kind === 'bus' ? COLORS.bus : kind === 'wreck_sedan' ? COLORS.rust : kind === 'van' ? COLORS.cream : kind === 'snowcat' ? COLORS.green : COLORS.blue);
  const bodyMat = material(bodyColor);
  const glassMat = material(COLORS.glass, { metalness: 0.08, roughness: 0.42 });
  const rubberMat = material(COLORS.rubber);
  const snowMat = material(COLORS.snow);
  const metalMat = material(COLORS.metal, { metalness: 0.28 });

  function box(x, y, z, sx, sy, sz, mat, parent = group, rot = null) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  }
  function wheel(x, y, z, radius = 0.38, width = 0.22) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 10), rubberMat);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    group.add(mesh);
    wheels.push(mesh);
    return mesh;
  }
  function lamp(x, y, z) {
    const m = material(0xffdf91, { emissive: 0xffc75e, emissiveIntensity: 0.65 });
    const l = box(x, y, z, 0.22, 0.14, 0.08, m);
    lights.push(m);
    return l;
  }
  function snow(x, y, z, sx, sy, sz) { return box(x, y, z, sx, sy, sz, snowMat); }

  if (kind === 'sedan' || kind === 'wreck_sedan') {
    const wreck = kind === 'wreck_sedan';
    box(0, 0.76, 0, 1.82, 0.82, 4.4, bodyMat);
    box(0, 1.43, 0.12, 1.55, 0.7, 2.15, bodyMat);
    box(0, 1.47, -1.02, 1.4, 0.52, 0.08, glassMat);
    box(0, 1.47, 1.18, 1.4, 0.52, 0.08, glassMat);
    box(-0.79, 1.47, 0.12, 0.06, 0.48, 1.75, glassMat);
    box(0.79, 1.47, 0.12, 0.06, 0.48, 1.75, glassMat);
    for (const z of [-1.4, 1.4]) { wheel(-0.94, 0.39, z); wheel(0.94, 0.39, z); }
    lamp(-0.59, 0.91, -2.24); lamp(0.59, 0.91, -2.24);
    if (wreck) {
      group.rotation.z = -Math.PI / 2;
      group.position.y = 0.95;
      box(1.35, 1.25, 0.1, 0.12, 0.9, 1.25, bodyMat, group, [0, 0, -0.5]);
      box(-0.1, 1.92, 0.12, 1.5, 0.12, 1.3, snowMat);
      box(0.05, 0.9, -1.8, 1.7, 0.16, 0.8, snowMat);
    } else snow(0, 1.86, 0.05, 1.55, 0.08, 2.15);
  } else if (kind === 'van') {
    box(0, 1.45, 0, 2.05, 2.35, 5, bodyMat);
    box(0, 2.18, -1.95, 1.72, 0.72, 0.08, glassMat);
    box(-1.04, 1.9, -0.8, 0.06, 0.72, 1.0, glassMat);
    box(1.04, 1.9, -0.8, 0.06, 0.72, 1.0, glassMat);
    for (const z of [-1.65, 1.65]) { wheel(-1.08, 0.4, z, 0.4); wheel(1.08, 0.4, z, 0.4); }
    lamp(-0.72, 0.85, -2.54); lamp(0.72, 0.85, -2.54);
    snow(0, 2.65, 0, 1.9, 0.09, 4.65);
  } else if (kind === 'snowcat') {
    box(0, 0.82, 0, 2.55, 1.0, 4.5, rubberMat);
    box(0, 1.72, 0.45, 2.35, 1.65, 2.8, bodyMat);
    box(0, 1.95, -1.02, 2.1, 1.1, 0.08, glassMat);
    for (const x of [-1.33, 1.33]) {
      box(x, 0.72, 0, 0.24, 0.82, 4.65, rubberMat);
      for (const z of [-1.6, -0.55, 0.55, 1.6]) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.18, 10), metalMat);
        t.rotation.z = Math.PI / 2; t.position.set(x + (x < 0 ? 0.15 : -0.15), 0.72, z); group.add(t); wheels.push(t);
      }
    }
    snow(0, 2.6, 0.45, 2.25, 0.08, 2.65);
  } else if (kind === 'bus') {
    box(0, 2.15, 0, 2.55, 3.9, 10, bodyMat);
    box(0, 2.8, -4.95, 2.2, 1.35, 0.08, glassMat);
    for (const x of [-1.29, 1.29]) for (const z of [-3.6, -2.0, -0.4, 1.2, 2.8, 4.0]) box(x, 2.95, z, 0.06, 0.95, 1.15, glassMat);
    for (const z of [-3.5, 3.4]) { wheel(-1.35, 0.48, z, 0.48); wheel(1.35, 0.48, z, 0.48); }
    lamp(-0.9, 0.9, -5.04); lamp(0.9, 0.9, -5.04);
    snow(0, 4.16, 0, 2.4, 0.1, 9.7);
  } else if (kind === 'helicopter') {
    box(0, 2.0, 0, 2.25, 2.1, 4.6, bodyMat);
    box(0, 2.28, -2.25, 1.95, 1.35, 0.08, glassMat);
    box(0, 2.0, 3.65, 0.55, 0.5, 3.1, bodyMat);
    box(0, 2.0, 5.18, 0.22, 1.2, 0.55, bodyMat);
    for (const x of [-1.05, 1.05]) {
      const strut = box(x, 0.58, 0, 0.12, 1.0, 0.12, metalMat);
      box(x, 0.12, 0, 0.18, 0.12, 3.8, metalMat);
    }
    const rotor = new THREE.Group(); rotor.position.set(0, 3.25, 0); group.add(rotor);
    box(0, 0, 0, 0.3, 0.12, 10, metalMat, rotor);
    box(0, 0, 0, 10, 0.12, 0.3, metalMat, rotor);
    const tailRotor = new THREE.Group(); tailRotor.position.set(0, 2.0, 5.22); group.add(tailRotor);
    box(0, 0, 0, 0.12, 1.6, 0.12, metalMat, tailRotor);
    box(0, 0, 0, 1.4, 0.12, 0.12, metalMat, tailRotor);
    const searchlight = new THREE.Object3D(); searchlight.position.set(0, 0.85, -0.2); group.add(searchlight);
    group.userData.rotor = rotor; group.userData.tailRotor = tailRotor; group.userData.searchlight = searchlight;
  } else {
    throw new Error(`Unknown vehicle kind: ${kind}`);
  }
  group.userData.wheels = wheels;
  group.userData.lights = lights;
  return group;
}

export { buildVehicle };
