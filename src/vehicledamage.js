import * as THREE from 'three';

const MAX = 120;
const _world = new THREE.Vector3();
const _local = new THREE.Vector3();
const _impact = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _hood = new THREE.Vector3(0, 0.3, -1.6);

function meshes(body) {
  const found = [];
  body?.traverse(object => { if (object.isMesh && object.geometry?.attributes?.position) found.push(object); });
  return found;
}

function capture(state, body) {
  const next = meshes(body);
  if (next.length === state.meshes.length && next.every((mesh, i) => mesh.uuid === state.meshes[i].mesh.uuid)) return;
  state.meshes = next.map(mesh => {
    const source = mesh.geometry.attributes.position.array;
    return { mesh, original: new Float32Array(source), positions: new Float32Array(source) };
  });
}

function restore(state) {
  for (const item of state.meshes) {
    const attr = item.mesh.geometry.attributes.position;
    attr.array.set(item.original);
    attr.needsUpdate = true;
    item.mesh.geometry.computeVertexNormals();
    item.positions.set(item.original);
  }
}

export function init(game) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX * 3);
  const colors = new Float32Array(MAX * 4);
  const life = new Float32Array(MAX), duration = new Float32Array(MAX);
  const velocity = new Float32Array(MAX * 3), spread = new Float32Array(MAX);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
  points.frustumCulled = false;
  game.scene.add(points);
  const state = { meshes: [], positions, colors, life, duration, velocity, spread, points, cursor: 0, sparkTimer: 0, wasRepaired: false };
  game._vehicleDamage = state;
  capture(state, game.vehicle?.body);
  game.events.on('impact', event => {
    if (!event?.pos || !game.vehicle?.body) return;
    capture(state, game.vehicle.body);
    const strength = Math.max(0, Number(event.strength) || 0);
    if (!strength) return;
    _impact.copy(event.pos);
    const body = game.vehicle.body;
    for (const item of state.meshes) {
      const attr = item.mesh.geometry.attributes.position;
      item.mesh.updateWorldMatrix(true, false);
      for (let i = 0; i < attr.count; i++) {
        _local.fromBufferAttribute(attr, i);
        _world.copy(_local).applyMatrix4(item.mesh.matrixWorld);
        const distance = _world.distanceTo(_impact);
        if (distance > 0.9) continue;
        _local.copy(_world).sub(_impact);
        if (_local.lengthSq() < 1e-8) _local.set(0, 0, 1).applyQuaternion(body.quaternion);
        _normal.copy(_local).normalize();
        const amount = Math.min(0.12 * strength, 0.12) * (1 - distance / 0.9);
        _world.copy(_normal).multiplyScalar(-amount).transformDirection(item.mesh.matrixWorld.clone().invert());
        attr.setXYZ(i, attr.getX(i) + _world.x, attr.getY(i) + _world.y, attr.getZ(i) + _world.z);
      }
      attr.needsUpdate = true;
      item.mesh.geometry.computeVertexNormals();
    }
  });
}

export function update(game, dt) {
  const state = game._vehicleDamage, body = game.vehicle?.body;
  if (!state || !body) return;
  capture(state, body);
  const health = Math.max(0, Math.min(100, game.survival?.health ?? 100));
  if (health >= 100 && !state.wasRepaired) { restore(state); state.wasRepaired = true; }
  else if (health < 100) state.wasRepaired = false;

  const emitting = health < 35;
  if (emitting) {
    body.updateWorldMatrix(true, false);
    _hood.applyMatrix4(body.matrixWorld);
    const count = Math.min(8, Math.ceil(dt * 45));
    for (let n = 0; n < count; n++) {
      const i = state.cursor++ % MAX, p = i * 3, c = i * 4;
      state.positions[p] = _hood.x + (Math.random() - 0.5) * 0.16;
      state.positions[p + 1] = _hood.y;
      state.positions[p + 2] = _hood.z + (Math.random() - 0.5) * 0.16;
      state.velocity[p] = (Math.random() - 0.5) * 0.24;
      state.velocity[p + 1] = 0.35 + Math.random() * 0.45;
      state.velocity[p + 2] = (Math.random() - 0.5) * 0.24;
      state.life[i] = state.duration[i] = 1.4 + Math.random() * 1.4;
      state.spread[i] = 0.08 + Math.random() * 0.22;
      const dark = health < 15;
      state.colors[c] = dark ? 0.10 : 0.48;
      state.colors[c + 1] = dark ? 0.10 : 0.50;
      state.colors[c + 2] = dark ? 0.11 : 0.52;
      state.colors[c + 3] = 0.65;
    }
  }
  state.sparkTimer -= dt;
  if (health <= 0 && state.sparkTimer <= 0) {
    state.sparkTimer = 0.15 + Math.random() * 0.45;
    const i = state.cursor++ % MAX, p = i * 3, c = i * 4;
    state.positions[p] = _hood.x + (Math.random() - 0.5) * 0.5;
    state.positions[p + 1] = _hood.y;
    state.positions[p + 2] = _hood.z + (Math.random() - 0.5) * 0.5;
    state.velocity[p] = (Math.random() - 0.5) * 1.5;
    state.velocity[p + 1] = 0.4 + Math.random() * 1.1;
    state.velocity[p + 2] = (Math.random() - 0.5) * 1.5;
    state.life[i] = state.duration[i] = 0.25 + Math.random() * 0.2;
    state.spread[i] = 0;
    state.colors[c] = 1; state.colors[c + 1] = 0.35; state.colors[c + 2] = 0.04; state.colors[c + 3] = 1;
  }
  const wind = game.weather?.wind;
  for (let i = 0; i < MAX; i++) {
    if (state.life[i] <= 0) continue;
    state.life[i] = Math.max(0, state.life[i] - dt);
    const p = i * 3, c = i * 4, age = 1 - state.life[i] / state.duration[i];
    state.positions[p] += (state.velocity[p] + (wind?.x || 0) * 0.12) * dt;
    state.positions[p + 1] += state.velocity[p + 1] * dt;
    state.positions[p + 2] += (state.velocity[p + 2] + (wind?.z || 0) * 0.12) * dt;
    const widen = state.spread[i] * dt;
    state.positions[p] += (Math.random() - 0.5) * widen;
    state.positions[p + 2] += (Math.random() - 0.5) * widen;
    state.colors[c + 3] = state.life[i] > 0 ? (1 - age) * 0.65 : 0;
  }
  state.points.material.size = health < 15 ? 0.3 : 0.22;
  state.points.geometry.attributes.position.needsUpdate = true;
  state.points.geometry.attributes.color.needsUpdate = true;
}
