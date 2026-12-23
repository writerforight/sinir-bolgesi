import * as THREE from 'three';
import { CARS, REST, boxGap } from './carspecs.js';
import { loadBodies, buildArt, buildWheel } from './carbody.js';

// Raycast-suspension vehicle: one rigid body, four spring-damper wheels with tyre friction.
// Size, weight, engine and wheels come from carspecs.js; the numbers below are for REF_MASS and scale with it.
const REF_MASS = 1300;
const K_SPRING = 42000;
const C_DAMP = 3800;
const BRAKE_F = 14000;
const GRAV = 9.81;
const SUBSTEPS = 4;


const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();
const _up = new THREE.Vector3(), _fwd = new THREE.Vector3(), _side = new THREE.Vector3(), _n = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();

// lamps and exhaust for the current body
function dress(body, art, s) {
  const head = new THREE.SpotLight('#ffe8c0', 40, 60, 0.55, 0.6, 1.4);
  head.position.set(s.lamp.x, s.lamp.y, s.lamp.z);
  head.target.position.set(0, s.lamp.y - 0.5, s.lamp.z - 10);
  body.add(head, head.target);
  const lamp = new THREE.MeshStandardMaterial({ color: '#fff6d8', emissive: '#ffe7a8', emissiveIntensity: 0.4 });
  const tail = new THREE.MeshStandardMaterial({ color: '#ff3b2f', emissive: '#ff2010', emissiveIntensity: 0.4 });
  for (const side of [-1, 1]) for (const [m, z] of [[lamp, s.lamp.z - 0.11], [tail, s.l / 2 - 0.01]]) {
    if (!s.model) continue;                              // the pickup model has its own lamps painted on
    const b = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.15, 0.13, 0.04), m); b.position.set(side * s.w * 0.36, s.lamp.y, z); body.add(b); art.userData.shell?.push(b);
  }
  Object.assign(body.userData, { art, head, lampMat: lamp, tailMat: tail, exhaust: new THREE.Vector3(s.exhaust.x, s.exhaust.y, s.exhaust.z) });
}

export async function init(game) {
  const { scene, world } = game;
  const body = buildTruck();
  scene.add(body);
  const v = {
    body, wheels: [],
    // turn into another vehicle: same object (every module keeps its reference), new body and physics
    configure(kind, tint = 0) {
      const s = CARS[kind];
      Object.assign(v, { kind, tint, spec: s, half: s.half, mass: s.mass });
      v.inertia = new THREE.Vector3(s.half.y ** 2 + s.half.z ** 2, s.half.x ** 2 + s.half.z ** 2, s.half.x ** 2 + s.half.y ** 2).multiplyScalar(s.mass / 3);
      for (const w of v.wheels) scene.remove(w.mesh);
      v.wheels = s.mounts.map(([x, y, z, front]) => { const mesh = buildWheel(s, x < 0); scene.add(mesh); return { local: new THREE.Vector3(x, y, z), front, mesh, spin: 0, compression: 0, prevComp: 0, onGround: false, slip: 0, worldPos: new THREE.Vector3(), load: 0 }; });
      const art = buildArt(kind, tint);
      if (art) { body.clear(); body.add(art); dress(body, art, s); }
    },
    settle() { v.velocity.set(0, 0, 0); v.angVel.set(0, 0, 0); v.throttle = v.steer = v.speed = 0; for (const w of v.wheels) w.compression = w.prevComp = 0.076; placeWheels(v); },
    // distance from a point to the bodywork on the ground plane, and the way out
    gap(p, out) { _fwd.set(0, 0, 1).applyQuaternion(body.quaternion); return boxGap(p.x, p.z, body.position.x, body.position.z, Math.atan2(_fwd.x, _fwd.z), v.half, out); },
    velocity: new THREE.Vector3(),
    angVel: new THREE.Vector3(),          // world space
    speed: 0, throttle: 0, steer: 0, brake: 0, handbrake: false, rpm: 0,
    airTime: 0,
    reset() {
      const p = body.position;
      p.y = world.heightAt(p.x, p.z) + v.spec.H + 0.6;
      const yaw = new THREE.Euler().setFromQuaternion(body.quaternion, 'YXZ').y;
      body.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
      v.velocity.set(0, 0, 0); v.angVel.set(0, 0, 0);
    },
  };
  body.position.set(0, world.heightAt(0, 0) + 1.5, 0);
  game.vehicle = v;
  await loadBodies();
  v.configure('pickup');
  addEventListener('keydown', e => { if (e.code === 'KeyR' && !game.player?.onFoot) v.reset(); });
}

export function update(game, dt) {
  const v = game.vehicle, inp = game.input, world = game.world;
  if (!game.started) { placeWheels(v); return; }

  // ---- driver input (smoothed) ----
  const drive = !game.player?.onFoot;                 // nobody at the wheel: coast and hold the handbrake
  const key = c => drive && inp.down(c);
  const fwdKey = key('KeyW') || key('ArrowUp');
  const backKey = key('KeyS') || key('ArrowDown');
  const left = key('KeyA') || key('ArrowLeft'), right = key('KeyD') || key('ArrowRight');
  let targetThrottle = 0, brake = 0;
  if (fwdKey) { if (v.speed < -0.5) brake = 1; else targetThrottle = 1; }
  if (backKey) { if (v.speed > 0.5) brake = 1; else targetThrottle = -0.55; }
  v.throttle += (targetThrottle - v.throttle) * Math.min(1, dt * 6);
  v.brake = brake;
  v.handbrake = drive ? inp.down('Space') : true;
  const steerTarget = (left ? 1 : 0) - (right ? 1 : 0);
  const steerLimit = v.spec.steer / (1 + Math.abs(v.speed) * 0.1);
  v.steer += (steerTarget * steerLimit - v.steer) * Math.min(1, dt * (steerTarget ? 3.5 : 6));

  const h = dt / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) step(game, v, world, h);

  // ---- derived values for other modules ----
  _fwd.set(0, 0, -1).applyQuaternion(v.body.quaternion);
  v.speed = v.velocity.dot(_fwd);
  const grounded = v.wheels.some(w => w.onGround);
  // v.rpm, v.drivePower: drivetrain.js
  if (!grounded) v.airTime += dt;
  else {
    if (v.airTime > 0.35) game.events.emit('land', { strength: Math.min(1, v.airTime / 1.5), pos: v.body.position.clone() });
    v.airTime = 0;
  }
  placeWheels(v, dt);

  // headlights follow daylight; tail lights glow brighter when braking
  const ud = v.body.userData, day = game.weather?.daylight ?? 1;
  const E = v.engine, contact = !E || E.key > 0, dim = E?.cranking ? 0.35 : 1;      // the starter pulls the battery down
  const lightsOn = contact && (v.lightMode === 'on' || (v.lightMode !== 'off' && day < 0.55));
  v.lightsOn = lightsOn;
  ud.head.intensity = lightsOn ? (55 * (1 - day) + 10) * dim * (game.player?.cockpit && !game.player.onFoot ? (game.look?.style === 'orijinal' ? 2.4 : 10) : 1) : 0;   // low eye point: more reach
  ud.lampMat.emissiveIntensity = lightsOn ? 2.2 * dim : 0.4;
  ud.tailMat.emissiveIntensity = (v.brake ? 2.5 : 0.4) + (lightsOn ? 0.8 : 0);

  // upside down or stuck on its side: tell the player about R
  _up.set(0, 1, 0).applyQuaternion(v.body.quaternion);
  v.flipped = _up.y < 0.35 && Math.abs(v.speed) < 2;
  if (v.flipped && game.survival?.toast && game.time - (v._flipHint || -99) > 6) { v._flipHint = game.time; game.survival.toast('Araç devrildi — R ile düzelt'); }
}

function step(game, v, world, h) {
  const body = v.body, q = body.quaternion, p = body.position;
  _up.set(0, 1, 0).applyQuaternion(q);
  _fwd.set(0, 0, -1).applyQuaternion(q);
  _side.set(1, 0, 0).applyQuaternion(q);

  const S = v.spec, m = S.mass, k = m / REF_MASS, WHEEL_R = S.wheelR;
  const force = _f.set(0, -GRAV * m, 0);
  const torque = new THREE.Vector3();
  const driven = 4;                                    // 4x4
  for (const w of v.wheels) {
    w.worldPos.copy(w.local).applyQuaternion(q).add(p);
    const ground = world.heightAt(w.worldPos.x, w.worldPos.z);
    // distance from mount down to the ground along world vertical, corrected by body tilt
    const dist = (w.worldPos.y - ground) / Math.max(0.3, _up.y) - WHEEL_R;
    w.prevComp = w.compression;
    w.compression = THREE.MathUtils.clamp(REST - dist, 0, REST);
    w.onGround = dist < REST;
    w.slip *= 0.9;
    w.load = 0;
    if (!w.onGround) continue;

    world.normalAt(w.worldPos.x, w.worldPos.z, _n);
    _r.copy(w.worldPos).sub(p);
    // contact point velocity
    _v.copy(v.angVel).cross(_r).add(v.velocity);

    // suspension
    const compVel = (w.compression - w.prevComp) / h;
    let susp = k * (K_SPRING * w.compression + C_DAMP * compVel);
    if (dist < -0.05) susp += (-dist) * K_SPRING * 4 * k;   // bump stop
    susp = Math.max(0, susp);
    w.load = susp;
    const fSusp = _w.copy(_up).multiplyScalar(susp);

    // tyre frame on the ground plane
    const wheelFwd = _fwd.clone();
    if (w.front) wheelFwd.applyAxisAngle(_up, v.steer);
    wheelFwd.addScaledVector(_n, -wheelFwd.dot(_n)).normalize();
    const wheelSide = new THREE.Vector3().crossVectors(_n, wheelFwd).normalize().negate();

    const vLong = _v.dot(wheelFwd), vLat = _v.dot(wheelSide);
    const road = world.onRoad?.(w.worldPos.x, w.worldPos.z);
    w.onRoad = road;
    const grip = (world.onIce?.(w.worldPos.x, w.worldPos.z) ? 0.22 : road ? 1.12 : 1) * (game.weather?.rutGrip ?? 1);
    w.onIce = grip < 1;
    const maxGrip = S.mu * grip * susp * (v.handbrake && !w.front ? 0.45 : 1);

    // lateral: kill sideways velocity, limited by grip
    let fLat = -vLat * 20000 * k * (w.onIce ? 0.3 : 1);
    // longitudinal: engine, brakes, rolling resistance
    let fLong = 0;
    if (v.throttle) fLong += (S.engine / driven) * (v.enginePower ?? 1) * (v.drivePower ?? 1) * v.throttle * Math.max(0.25, 1 - Math.abs(v.speed) / S.vmax);
    if (v.brake) fLong -= Math.sign(vLong) * k * Math.min(BRAKE_F / 4, Math.abs(vLong) * 6000);
    if (v.handbrake && !w.front) fLong -= Math.sign(vLong) * k * Math.min(BRAKE_F / 3, Math.abs(vLong) * 4000);
    fLong -= k * vLong * (w.onRoad ? 22 : w.onIce ? 15 : 85);   // packed road rolls easy, deep snow drags
    const total = Math.hypot(fLat, fLong);
    if (total > maxGrip) {
      w.slip = Math.max(w.slip, Math.min(1, (total - maxGrip) / maxGrip));
      fLat *= maxGrip / total; fLong *= maxGrip / total;
    }
    w.slip = Math.max(w.slip, Math.min(1, Math.abs(vLat) / 9));
    fSusp.addScaledVector(wheelSide, fLat).addScaledVector(wheelFwd, fLong);

    force.add(fSusp);
    torque.add(_r.clone().cross(fSusp));
    if (S.arm < 1) torque.addScaledVector(_fwd, fLat * (1 - S.arm) * _r.dot(_up) * _side.dot(wheelSide));   // tall bodies: cornering tips them less
    w.spinRate = vLong / WHEEL_R;
  }

  // air drag
  force.addScaledVector(v.velocity, -v.velocity.length() * 1.2);

  // integrate linear
  v.velocity.addScaledVector(force, h / m);
  p.addScaledVector(v.velocity, h);

  // integrate angular in body frame
  _qi.copy(q).invert();
  const tLocal = torque.applyQuaternion(_qi);
  const wLocal = v.angVel.clone().applyQuaternion(_qi);
  wLocal.x += tLocal.x / v.inertia.x * h;
  wLocal.y += tLocal.y / v.inertia.y * h;
  wLocal.z += tLocal.z / v.inertia.z * h;
  wLocal.multiplyScalar(1 - 1.2 * h);                 // angular damping
  v.angVel.copy(wLocal.applyQuaternion(q));
  const ang = v.angVel.length();
  if (ang > 1e-6) {
    _q.setFromAxisAngle(_w.copy(v.angVel).divideScalar(ang), ang * h);
    q.premultiply(_q).normalize();
  }

  // body never sinks into the ground (corners)
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
    const c = new THREE.Vector3(cx * S.half.x * 0.95, 0.64 - S.H, cz * S.half.z * 0.955).applyQuaternion(q).add(p);
    const g = world.heightAt(c.x, c.z);
    if (c.y < g) {
      const pen = g - c.y;
      p.y += pen * 0.5;
      if (v.velocity.y < 0) v.velocity.y *= 0.3;
      v.velocity.multiplyScalar(1 - 2 * h);
    }
  }

  collide(game, v, world);
}

function collide(game, v, world) {
  const p = v.body.position;
  const half = world.size / 2 - 8;
  for (const k of ['x', 'z']) if (Math.abs(p[k]) > half) { p[k] = Math.sign(p[k]) * half; v.velocity[k] *= -0.3; }
  // the hull is a row of circles along the car, so long vehicles do not cut through trees
  const hx = v.half.x + 0.12, hz = v.half.z, n = Math.max(2, Math.ceil(hz / hx)), yaw = Math.atan2(_fwd.x, _fwd.z);
  for (let i = 0; i < n; i++) {
    const s = (i / (n - 1) * 2 - 1) * (hz - hx * 0.8), ox = Math.sin(yaw) * s, oz = Math.cos(yaw) * s;
    for (const t of world.collidersNear(p.x + ox, p.z + oz)) {
      const dx = p.x + ox - t.x, dz = p.z + oz - t.z;
      const d = Math.hypot(dx, dz), min = t.r + hx;
      if (d >= min || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d;
      p.x += nx * (min - d); p.z += nz * (min - d);
      const vn = v.velocity.x * nx + v.velocity.z * nz;
      if (vn < 0) {
        v.velocity.x -= 1.4 * vn * nx; v.velocity.z -= 1.4 * vn * nz;
        v.velocity.multiplyScalar(0.7);
        v.angVel.y += (Math.random() - 0.5) * 0.6;
        if (-vn > 2) game.events.emit('impact', { strength: Math.min(1, -vn / 14), pos: new THREE.Vector3(t.x, p.y, t.z) });
      }
    }
  }
}

function placeWheels(v, dt = 0) {
  const q = v.body.quaternion;
  for (const w of v.wheels) {
    w.worldPos.copy(w.local).applyQuaternion(q).add(v.body.position);
    const drop = REST - w.compression;
    w.mesh.position.copy(w.local).add(_v.set(0, -drop, 0)).applyQuaternion(q).add(v.body.position);
    w.spin += (w.spinRate || 0) * dt;
    w.mesh.quaternion.copy(q);
    if (w.front) w.mesh.quaternion.multiply(_q.setFromAxisAngle(_v.set(0, 1, 0), v.steer));
    w.mesh.quaternion.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), -w.spin));
  }
}

// ---------- models ----------
function buildTruck() {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: '#c2462c', flatShading: true, roughness: 0.55, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2b2f36', flatShading: true, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: '#33475e', roughness: 0.15, metalness: 0.4 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.3, metalness: 0.8 });
  const lamp = new THREE.MeshStandardMaterial({ color: '#fff6d8', emissive: '#ffe7a8', emissiveIntensity: 1.4 });
  const tail = new THREE.MeshStandardMaterial({ color: '#ff3b2f', emissive: '#ff2010', emissiveIntensity: 0.8 });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };

  add(new THREE.BoxGeometry(2.0, 0.55, 4.5), paint, 0, 0.2, 0);                     // chassis / lower body
  add(new THREE.BoxGeometry(1.9, 0.5, 1.5), paint, 0, 0.62, -1.45);                  // hood
  add(new THREE.BoxGeometry(1.86, 0.85, 1.55), paint, 0, 0.92, -0.05);              // cab
  add(new THREE.BoxGeometry(1.7, 0.55, 0.05), glass, 0, 1.02, -0.84, -0.25);        // windscreen
  add(new THREE.BoxGeometry(0.05, 0.5, 1.2), glass, -0.94, 1.03, -0.05);
  add(new THREE.BoxGeometry(0.05, 0.5, 1.2), glass, 0.94, 1.03, -0.05);
  add(new THREE.BoxGeometry(1.95, 0.45, 0.08), paint, 0, 0.7, 2.22);                // tailgate
  add(new THREE.BoxGeometry(0.08, 0.45, 1.5), paint, -0.96, 0.7, 1.45);             // bed sides
  add(new THREE.BoxGeometry(0.08, 0.45, 1.5), paint, 0.96, 0.7, 1.45);
  add(new THREE.BoxGeometry(2.1, 0.22, 0.25), dark, 0, 0.0, -2.3);                  // bumpers
  add(new THREE.BoxGeometry(2.1, 0.22, 0.25), dark, 0, 0.0, 2.3);
  add(new THREE.BoxGeometry(1.5, 0.3, 0.06), chrome, 0, 0.45, -2.24);               // grille
  add(new THREE.BoxGeometry(0.35, 0.18, 0.06), lamp, -0.72, 0.5, -2.25);
  add(new THREE.BoxGeometry(0.35, 0.18, 0.06), lamp, 0.72, 0.5, -2.25);
  add(new THREE.BoxGeometry(0.22, 0.16, 0.06), tail, -0.82, 0.68, 2.27);
  add(new THREE.BoxGeometry(0.22, 0.16, 0.06), tail, 0.82, 0.68, 2.27);
  add(new THREE.BoxGeometry(1.5, 0.08, 0.08), dark, 0, 1.42, -0.55);                // roof light bar
  for (const x of [-0.5, -0.17, 0.17, 0.5]) add(new THREE.BoxGeometry(0.22, 0.14, 0.1), lamp, x, 1.5, -0.55);
  for (const s of [-1, 1]) for (const z of [-1.45, 1.35]) {                         // fenders
    const f = add(new THREE.CylinderGeometry(0.62, 0.62, 0.3, 8, 1, true, 0, Math.PI), dark, s * 1.0, 0.0, z);
    f.rotation.set(0, 0, Math.PI / 2);
    f.material = dark;
  }
  // snow on the roof and in the bed
  const snowM = new THREE.MeshStandardMaterial({ color: '#f3f6fa', flatShading: true });
  add(new THREE.BoxGeometry(1.6, 0.08, 1.2), snowM, 0, 1.38, 0.1);
  add(new THREE.BoxGeometry(1.75, 0.18, 1.3), snowM, 0, 0.55, 1.45);

  // headlight beams
  const head = new THREE.SpotLight('#ffe8c0', 40, 60, 0.55, 0.6, 1.4);
  g.userData.head = head; g.userData.lampMat = lamp; g.userData.tailMat = tail;
  head.position.set(0, 0.6, -2.3);
  head.target.position.set(0, -0.6, -12);
  g.add(head, head.target);
  g.userData.exhaust = new THREE.Vector3(0.7, -0.05, 2.35);
  return g;
}

