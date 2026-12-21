import * as THREE from 'three';

const MAX = 600;
const COOLDOWN = 10;
const _direction = new THREE.Vector3();
const _windFallback = new THREE.Vector3();

function makeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

export function init(game) {
  const positions = new Float32Array(MAX * 3);
  const colors = new Float32Array(MAX * 4);
  const velocity = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX);
  const lifetime = new Float32Array(MAX);
  const ground = new Float32Array(MAX);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ map: makeTexture(), size: 0.48, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
  points.frustumCulled = false;
  game.scene.add(points);
  const cooldown = new Map();
  let cursor = 0;

  function burst(tree, count = 90) {
    const now = game.time || 0;
    const key = tree;
    if ((cooldown.get(key) || -Infinity) + COOLDOWN > now) return;
    cooldown.set(key, now);
    const amount = Math.min(count, MAX);
    for (let n = 0; n < amount; n++) {
      const i = cursor++ % MAX, p = i * 3, c = i * 4;
      positions[p] = tree.x + (Math.random() - 0.5) * tree.r * 1.1;
      positions[p + 1] = tree.y + 3 + Math.random() * 3;
      positions[p + 2] = tree.z + (Math.random() - 0.5) * tree.r * 1.1;
      velocity[p] = (Math.random() - 0.5) * 0.55;
      velocity[p + 1] = -0.25 - Math.random() * 0.55;
      velocity[p + 2] = (Math.random() - 0.5) * 0.55;
      life[i] = lifetime[i] = 1.5 + Math.random() * 1.5;
      ground[i] = tree.y;
      colors[c] = colors[c + 1] = colors[c + 2] = 1;
      colors[c + 3] = 1;
    }
  }

  function near(x, z, radius) {
    const trees = game.world?.collidersNear?.(x, z) || [];
    const found = [];
    for (const tree of trees) {
      if (!tree || tree.cabin || tree.rock || tree.camp || !Number.isFinite(tree.x) || !Number.isFinite(tree.z)) continue;
      if ((tree.x - x) ** 2 + (tree.z - z) ** 2 <= radius * radius) found.push(tree);
    }
    return found;
  }
  game.events.on('impact', event => {
    if (!event?.pos) return;
    for (const tree of near(event.pos.x, event.pos.z, 4)) burst(tree);
  });
  game.events.on('melee', () => {
    const player = game.player?.position;
    if (!player || !game.camera) return;
    game.camera.getWorldDirection(_direction);
    const x = player.x + _direction.x * 2.5, z = player.z + _direction.z * 2.5;
    for (const tree of near(x, z, 2.5)) burst(tree);
  });
  game.events.on('shot', event => {
    if (!event?.point) return;
    for (const tree of near(event.point.x, event.point.z, 1.5)) burst(tree);
  });
  game._treefx = { positions, colors, velocity, life, lifetime, ground, points };
}

export function update(game, dt) {
  const state = game._treefx;
  if (!state) return;
  const { positions, colors, velocity, life, lifetime, ground, points } = state;
  const wind = game.weather?.wind || _windFallback.set(0, 0, 0);
  for (let i = 0; i < MAX; i++) {
    if (life[i] <= 0) continue;
    const p = i * 3, c = i * 4;
    life[i] = Math.max(0, life[i] - dt);
    positions[p] += (velocity[p] + (wind.x || 0) * 0.1) * dt;
    positions[p + 1] += velocity[p + 1] * dt;
    positions[p + 2] += (velocity[p + 2] + (wind.z || 0) * 0.1) * dt;
    if (positions[p + 1] <= ground[i]) life[i] = 0;
    colors[c + 3] = life[i] > 0 ? Math.min(1, life[i] / lifetime[i]) : 0;
  }
  points.geometry.attributes.position.needsUpdate = true;
  points.geometry.attributes.color.needsUpdate = true;
}
