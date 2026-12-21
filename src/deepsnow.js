import * as THREE from 'three';

const MAX_PARTICLES = 200;
let points, positions, colors, alpha, velocity, life, cursor = 0;
const _up = new THREE.Vector3(0, 1, 0);
const _forward = new THREE.Vector3();
const _side = new THREE.Vector3();

export function init(game) {
  positions = new Float32Array(MAX_PARTICLES * 3);
  colors = new Float32Array(MAX_PARTICLES * 4);
  alpha = new Float32Array(MAX_PARTICLES);
  velocity = new Float32Array(MAX_PARTICLES * 3);
  life = new Float32Array(MAX_PARTICLES);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage));
  points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, vertexColors: true, depthWrite: false, opacity: 0.9 }));
  points.frustumCulled = false;
  game.scene.add(points);
  game.events.on('step', e => {
    if (!e?.pos || !game.player?.onFoot) return;
    const d = depthAt(game, e.pos.x, e.pos.z);
    if (d <= 0.4) return;
    const n = 6 + Math.floor(Math.random() * 5);
    for (let j = 0; j < n; j++) {
      const a = cursor++ % MAX_PARTICLES, k = a * 3, c = a * 4;
      positions[k] = e.pos.x + (Math.random() - 0.5) * 0.22;
      positions[k + 1] = (game.world.heightAt?.(e.pos.x, e.pos.z) ?? e.pos.y) + 0.08;
      positions[k + 2] = e.pos.z + (Math.random() - 0.5) * 0.22;
      velocity[k] = (Math.random() - 0.5) * 1.5;
      velocity[k + 1] = 0.7 + Math.random() * 1.1;
      velocity[k + 2] = (Math.random() - 0.5) * 1.5;
      life[a] = 0.35 + Math.random() * 0.3;
      alpha[a] = 1;
      colors[c] = colors[c + 1] = colors[c + 2] = 1;
      colors[c + 3] = 1;
    }
  });
}

function depthAt(game, x, z) {
  const world = game.world;
  if (!world || world.onRoad?.(x, z) || world.onIce?.(x, z)) return 0;
  const trees = world.collidersNear?.(x, z) || [];
  for (const tree of trees) {
    if (!tree.cabin && !tree.rock && !tree.camp && Math.hypot(tree.x - x, tree.z - z) < 4) return 0.75;
  }
  return THREE.MathUtils.clamp(0.45 + (world.vnoise?.(x * 0.05, z * 0.05) || 0) * 0.4, 0, 1);
}

export function update(game, dt) {
  const p = game.player;
  if (p) {
    if (p.onFoot) {
      const d = depthAt(game, p.position.x, p.position.z);
      p.snowSlow = 1 - d * (p.running ? 0.4 : 0.35);
      p.sink = THREE.MathUtils.smoothstep(d, 0.12, 0.65) * d * 0.22;
    } else { p.snowSlow = 1; p.sink = 0; }
  }
  if (!points) return;
  const v = game.vehicle;
  if (game.started && !p?.onFoot && v && Math.abs(v.speed || 0) > 6 && v.wheels?.length >= 2 && !game.world.onRoad?.(v.body.position.x, v.body.position.z)) {
    const d = depthAt(game, v.body.position.x, v.body.position.z);
    if (d > 0.05 && Math.random() < dt * 30) {
      const w = v.wheels;
      _forward.set(w[0].worldPos.x - w[1].worldPos.x, 0, w[0].worldPos.z - w[1].worldPos.z).normalize();
      _side.crossVectors(_forward, _up).normalize();
      const pos = w[Math.random() < 0.5 ? 0 : 1].worldPos;
      const k = cursor++ % MAX_PARTICLES, i = k * 3;
      positions[i] = pos.x; positions[i + 1] = pos.y; positions[i + 2] = pos.z;
      velocity[i] = _side.x * (Math.random() - 0.5) * d * 5 + _forward.x * d * 2;
      velocity[i + 1] = d * (1.2 + Math.random() * 2.2);
      velocity[i + 2] = _side.z * (Math.random() - 0.5) * d * 5 + _forward.z * d * 2;
      life[k] = 0.45 + Math.random() * 0.35; alpha[k] = 1;
      colors[k * 4] = colors[k * 4 + 1] = colors[k * 4 + 2] = colors[k * 4 + 3] = 1;
    }
  }
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (life[i] <= 0) { colors[i * 4 + 3] = 0; continue; }
    life[i] -= dt;
    const k = i * 3;
    positions[k] += velocity[k] * dt; positions[k + 1] += velocity[k + 1] * dt; positions[k + 2] += velocity[k + 2] * dt;
    velocity[k + 1] -= 3.8 * dt;
    colors[i * 4 + 3] = Math.max(0, life[i] / 0.8);
  }
  points.geometry.attributes.position.needsUpdate = true;
  points.geometry.attributes.color.needsUpdate = true;
}
