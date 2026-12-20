import * as THREE from 'three';

// Ground drift: thin streaks of snow that skim the surface with the wind, around the camera.
// Strength follows game.weather.wind (and storms). One InstancedMesh, cheap.
const N = 260, R = 38;
let mesh;
const parts = [];
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();

export function init(game) {
  const tex = streakTexture();
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: '#cfdcec', transparent: true, opacity: 0.0, depthWrite: false, fog: true });
  mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  game.scene.add(mesh);
  for (let i = 0; i < N; i++) parts.push({ x: 0, z: 0, h: 0, len: 0, life: -Math.random() * 3, max: 1, ph: Math.random() * 6 });
}

export function update(game, dt) {
  if (!game.started) return;
  const w = game.weather?.wind || new THREE.Vector3(2, 0, 1);
  const speed = Math.hypot(w.x, w.z);
  const strength = THREE.MathUtils.clamp((speed - 0.8) / 5, 0, 1);
  mesh.material.opacity = 0.1 + strength * 0.45;
  const cam = game.camera.position, world = game.world;
  const yaw = Math.atan2(w.x, w.z);
  const vel = 3 + speed * 2.2;
  for (let i = 0; i < N; i++) {
    const a = parts[i];
    a.life -= dt;
    if (a.life <= 0) {
      if (Math.random() > 0.25 + strength * 0.75) { hide(i); a.hidden = true; a.life = Math.random() * 0.5; continue; }
      a.hidden = false;
      const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R;
      a.x = cam.x + Math.cos(ang) * r - w.x * 1.5; a.z = cam.z + Math.sin(ang) * r - w.z * 1.5;
      a.h = 0.05 + Math.random() * 0.5;
      a.len = 1 + Math.random() * 2.5 * (0.5 + strength);
      a.max = a.life = 0.8 + Math.random() * 1.4;
    }
    if (a.hidden) continue;
    a.x += (w.x / (speed || 1)) * vel * dt;
    a.z += (w.z / (speed || 1)) * vel * dt;
    const k = a.life / a.max;                  // fade in and out
    const fade = Math.sin(k * Math.PI);
    p.set(a.x, world.heightAt(a.x, a.z) + a.h + Math.sin(game.time * 3 + a.ph) * 0.05, a.z);
    q.setFromEuler(e.set(0, yaw, 0));
    s.set(0.25 + fade * 0.3, 1, a.len * fade);
    m4.compose(p, q, s);
    mesh.setMatrixAt(i, m4);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function hide(i) { m4.makeScale(0, 0, 0); mesh.setMatrixAt(i, m4); }

function streakTexture() {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 64;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 16, 64);
  const h = x.createLinearGradient(0, 0, 16, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out';
  x.fillStyle = h; x.fillRect(0, 0, 16, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
