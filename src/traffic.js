import * as THREE from 'three';
import { loadCars, makeCar } from './carAssets.js';

// Life on the roads: abandoned cars along the verge, two survivors' vehicles driving the loop,
// and a helicopter that sweeps over the valley now and then (searchlight after dark).
const _v = new THREE.Vector3(), _t = new THREE.Vector3();

export async function init(game) {
  let build = null;
  try { build = (await import('./vehicleModels.js?v=' + Date.now())).buildVehicle; } catch { return; }
  const cars = await loadCars();
  // Kenney models where we have them; the procedural ones only as a fallback (and the helicopter)
  const vehicle = (kind, opts) => makeCar(cars, { wreck_sedan: 'sedan', bus: 'truck', snowcat: 'suv' }[kind] || kind, { ...opts, wreck: kind.startsWith('wreck') }) || build(kind);
  const w = game.world, pts = w.road.points, N = pts.length;
  const T = game.traffic = { parked: [], movers: [], heli: null };

  // --- abandoned / parked vehicles on the verge ---
  const kinds = ['wreck_sedan', null, null, null, 'wreck_sedan', null, null, 'wreck_sedan', null, null, 'wreck_sedan']   // the usable ones: garage.js;
  kinds.forEach((kind, k) => {
    if (!kind) return;
    const i = Math.floor((k + 0.5) / kinds.length * N + 7) % N;
    const q = pts[i], qn = pts[(i + 2) % N];
    const t = _t.set(qn.x - q.x, 0, qn.z - q.z).normalize();
    const big = ['truck', 'firetruck', 'delivery'].includes(kind);
    const side = k % 2 ? 1 : -1, off = big ? 6 : 4.6;
    const x = q.x - t.z * off * side, z = q.z + t.x * off * side;
    const car = vehicle(kind);
    car.position.set(x, w.heightAt(x, z) - (kind.startsWith('wreck') ? 0.25 : 0.05), z);
    car.rotation.y = Math.atan2(-t.x, -t.z) + (kind.startsWith('wreck') ? (Math.random() - 0.5) * 1.2 : (Math.random() - 0.5) * 0.2);
    car.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    car.userData.static = true;
    game.scene.add(car);
    const len = big ? 3.5 : 2;
    for (const s of big ? [-1, 0, 1] : [0]) {
      const cx = x + Math.sin(car.rotation.y) * -len * s * 0.8, cz = z + Math.cos(car.rotation.y) * -len * s * 0.8;
      w.addCollider({ x: cx, z: cz, y: car.position.y, r: big ? 1.8 : 1.6 });
    }
    T.parked.push(car);
  });

  // --- two vehicles driving the loop (opposite directions, right-hand lane) ---
  [['suv', 0, 1, 7], ['van', Math.floor(N / 2), -1, 10]].forEach(([kind, start, dir, speed]) => {
    const car = vehicle(kind, { tint: kind === 'suv' ? '#8f9a86' : '#b5aea2' });
    car.traverse(o => { if (o.isMesh) o.castShadow = true; });
    // headlight glow cones (cheap: additive meshes instead of real lights)
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 14, 10, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe2a8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    cone.rotation.x = -Math.PI / 2; cone.position.set(0, 0.9, -8.5);
    car.add(cone);
    game.scene.add(car);
    T.movers.push({ car, kind, s: start, dir, speed, cur: speed, cone, honked: 0, near: false });
  });

  // --- helicopter ---
  const heli = build('helicopter');
  heli.visible = false;
  game.scene.add(heli);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 60, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#e8f0ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = -30;
  const pivot = new THREE.Group(); pivot.add(beam);
  (heli.userData.searchlight || heli).add(pivot);
  const spot = new THREE.SpotLight('#e8f0ff', 0, 160, 0.16, 0.5, 1);
  spot.position.set(0, -1, 0);
  heli.add(spot); game.scene.add(spot.target);   // target lives in world space
  T.heli = { obj: heli, pivot, beam, spot, t: -60 - Math.random() * 60, a: 0, active: false, loud: false };
}

export function update(game, dt) {
  const T = game.traffic;
  if (!T) return;
  const w = game.world, pts = w.road.points, N = pts.length;
  const night = (game.weather?.daylight ?? 1) < 0.35;
  const from = game.player?.onFoot ? game.player.position : game.vehicle.body.position;

  for (const m of T.movers) {
    // slow down when something is in front (the player, the player's truck)
    const i0 = Math.floor(m.s), f = m.s - i0;
    const a = pts[((i0 % N) + N) % N], b = pts[(((i0 + m.dir) % N) + N) % N];
    _t.set(b.x - a.x, 0, b.z - a.z).normalize();
    const x = a.x + (b.x - a.x) * f - _t.z * 1.3, z = a.z + (b.z - a.z) * f + _t.x * 1.3;   // keep right
    const ahead = _v.set(from.x - x, 0, from.z - z);
    let blocked = ahead.length() < 12 && ahead.normalize().dot(_t) > 0.7;
    m.wait = blocked ? (m.wait || 0) + dt : 0;
    if (m.wait > 4) blocked = false;          // don't park in front of the camp forever: edge past
    m.cur += ((blocked ? 0 : m.speed) - m.cur) * Math.min(1, dt * (blocked ? 3 : 0.8));
    m.s += m.dir * m.cur * dt / 2;      // road samples are ~2 m apart
    m.s = ((m.s % N) + N) % N;
    const car = m.car;
    // out of sight only its place on the road is kept, the rest is not worth computing
    car.visible = Math.hypot(from.x - x, from.z - z) < 340;
    if (!car.visible) { car.position.set(x, 0, z); m.near = false; continue; }
    car.position.set(x, w.heightAt(x, z), z);
    const yaw = Math.atan2(-_t.x, -_t.z);
    let dy = yaw - car.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    car.rotation.y += dy * Math.min(1, dt * 4);
    // pitch with the slope
    const ahead2 = w.heightAt(x + _t.x * 2, z + _t.z * 2) - w.heightAt(x - _t.x * 2, z - _t.z * 2);
    car.rotation.x = Math.atan2(ahead2, 4) * 0.8;
    for (const wh of car.userData.wheels || []) wh.rotation.x += m.cur * dt / 0.4;
    m.cone.material.opacity = night ? 0.07 : 0;
    // keep the player's truck from passing through it
    const vb = game.vehicle.body.position, dx = vb.x - x, dz = vb.z - z, dd = Math.hypot(dx, dz);
    if (dd < 3.6 && dd > 1e-3) {
      vb.x += dx / dd * (3.6 - dd); vb.z += dz / dd * (3.6 - dd);
      if (game.vehicle.velocity.length() > 3) game.events.emit('impact', { strength: 0.5, pos: car.position.clone() });
      game.vehicle.velocity.multiplyScalar(0.5);
    }
    // engine passes by
    const pd = Math.hypot(from.x - x, from.z - z);
    if (pd < 60 && !m.near) { m.near = true; game.events.emit('traffic', { kind: m.kind, dist: pd }); }
    if (pd > 80) m.near = false;
  }

  // helicopter: idle for a while, then a long arc across the valley
  const H = T.heli;
  if (!H) return;
  H.t += dt;
  if (!H.active && H.t > 0) {
    H.active = true; H.a = Math.random() * 6.28; H.t = 0; H.dur = 70 + Math.random() * 30;
    H.c = new THREE.Vector3((Math.random() - 0.5) * 200, 0, (Math.random() - 0.5) * 200);
  }
  if (H.active) {
    const k = H.t / H.dur;                      // 0..1 across the sky
    const ang = H.a + k * 3.6;
    const R = 230 - Math.sin(k * Math.PI) * 120;
    const x = H.c.x + Math.cos(ang) * R, z = H.c.z + Math.sin(ang) * R;
    const o = H.obj;
    o.visible = true;
    o.position.set(x, Math.max(w.heightAt(x, z) + 55, 60) + Math.sin(H.t * 0.7) * 2, z);
    const vx = -Math.sin(ang), vz = Math.cos(ang);
    o.rotation.set(0.12, Math.atan2(-vx, -vz), Math.sin(H.t * 0.4) * 0.08, 'YXZ');
    if (o.userData.rotor) o.userData.rotor.rotation.y += dt * 28;
    if (o.userData.tailRotor) o.userData.tailRotor.rotation.x += dt * 40;
    // searchlight sweeps the ground at night
    H.pivot.rotation.set(Math.sin(H.t * 0.6) * 0.5, 0, Math.cos(H.t * 0.45) * 0.4);
    H.beam.material.opacity = night ? 0.08 : 0;
    H.spot.intensity = night ? 400 : 0;
    H.spot.target.position.set(o.position.x + Math.sin(H.t * 0.6) * 20, w.heightAt(o.position.x, o.position.z), o.position.z + Math.cos(H.t * 0.45) * 20);
    const d = o.position.distanceTo(from);
    if (d < 500) { H.loud = true; game.events.emit('heli', { state: 'near', pos: o.position, dist: d }); }
    else if (H.loud) { H.loud = false; game.events.emit('heli', { state: 'far', pos: o.position, dist: d }); }
    if (k >= 1) { H.active = false; o.visible = false; H.t = -120 - Math.random() * 120; H.spot.intensity = 0; if (H.loud) { H.loud = false; game.events.emit('heli', { state: 'far', pos: o.position, dist: 999 }); } }
  }
}
