import * as THREE from 'three';
import { bake } from './bake.js';

// Driver's seat view: a modelled cab with working instruments, a steering wheel held by the driver's
// hands, pedals, wipers that really clear the windscreen, a live mirror and a dangling pine tree.
// The truck model is one solid shell whose inside faces are not drawn, so from here its bonnet and
// mirrors show through the windscreen while this cab hides the rest. Units: metres, in the truck's own
// space (front is -z, driver on the left, -x). The cab is a scene child that copies the truck's pose:
// vehicle.js clears its body group when the model loads, and crash marks must not reach the interior.
const V3 = THREE.Vector3;
const EYE = new V3(-0.38, 0.64, 0.0);
const WS = { bl: new V3(-0.8, 0.33, -1.06), br: new V3(0.8, 0.33, -1.06), tl: new V3(-0.67, 0.9, -0.74), tr: new V3(0.67, 0.9, -0.74) };
const WHEEL_R = 0.185, STEER_RATIO = 3.2;
const KEY_AT = new V3(-0.2, 0.13, -0.6), LEVER_BASE = new V3(0.0, -0.3, -0.42), BRAKE_BASE = new V3(0.03, -0.22, 0.02);
const GEAR_POS = { '-1': [0.3, 0.26], 0: [0, 0], 1: [-0.26, -0.26], 2: [-0.26, 0.26], 3: [0, -0.26], 4: [0, 0.26], 5: [0.26, -0.26] };
const ease = (r, dt) => 1 - Math.exp(-r * dt);
const clamp = THREE.MathUtils.clamp;

const a = new V3(), b = new V3(), c = new V3(), d = new V3(), acc = new V3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), e3 = new THREE.Euler();

export function init(game) {
  const root = new THREE.Group();
  root.visible = false;
  game.scene.add(root);
  const mats = makeMaterials();
  const C = game.cabin = {
    root, mats, yaw: 0, pitch: 0, lookT: -9, enter: 1, door: 0,
    head: new V3(), headV: new V3(), lastV: new V3(), pend: { x: 0, z: 0, vx: 0, vz: 0 }, frame: 0,
    wipe: { t: 0, ang: 0, prev: 0, busy: false, wait: 0 }, frost: 1, snowAcc: 0,
    right: { pos: new V3(-0.2, 0.2, -0.5), mode: 'wheel', t: 0 }, left: { pos: new V3(-0.55, 0.2, -0.5) },
    keyRot: 0, lever: { x: 0, z: 0 }, hbrake: 1, pedal: { gas: 0, brake: 0, clutch: 0 },
    needles: { speed: 0, rpm: 0, fuel: 0, temp: 0 }, lcd: '',
    toggle: g => set(g, !g.player.cockpit), set, camera: placeCamera,
  };
  const fixed = new THREE.Group(); root.add(fixed);
  buildShell(fixed, mats);
  bake(fixed);
  buildMoving(C, root, mats);
  root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; if (o.material.isMeshStandardMaterial) o.receiveShadow = true; } });

  game.events.on('start', () => { game.player.cockpit = !!game.settings?.cockpit; C.enter = 1; });
  game.events.on('enterVehicle', () => { C.enter = 0; C.yaw = 0.9; C.pitch = 0; C.lookT = -9; C.lastV.copy(game.vehicle.velocity); });
  game.events.on('engine', e => {
    if (e.state === 'shift') reach(C, 'gear', 0.6);
    if (e.state === 'off') reach(C, 'key', 0.5);
    if (e.state === 'catch') reach(C, 'key', 0.3);
  });
  const canvas = game.renderer.domElement;
  const inCab = () => game.started && !game.paused && game.player?.cockpit && !game.player.onFoot;
  canvas.addEventListener('mousedown', () => { if (inCab() && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {}); });
  addEventListener('mousemove', e => {
    if (!inCab() || document.pointerLockElement !== canvas) return;
    const s = 0.0022 * (game.settings?.sens || 1);
    C.yaw = clamp(C.yaw - e.movementX * s, -2.3, 2.5);
    C.pitch = clamp(C.pitch - e.movementY * s, -1.0, 0.7);
    C.lookT = game.time;
  });
}

function reach(C, mode, t) { C.right.mode = mode; C.right.t = t; }

function set(game, on) {
  const C = game.cabin;
  game.player.cockpit = on;
  if (game.settings) game.settings.cockpit = on;
  game.saveSettings?.();
  C.enter = 1; C.yaw = C.pitch = 0;
  C.lastV.copy(game.vehicle.velocity); C.headV.set(0, 0, 0); C.head.set(0, 0, 0);
  if (!on && !game.player.onFoot && document.pointerLockElement) { game._unlockQuiet = true; setTimeout(() => { game._unlockQuiet = false; }, 300); document.exitPointerLock(); }
  if (game.started) game.survival?.toast?.(on ? 'İçeriden (V) — bakmak için tıkla' : 'Dışarıdan (V)');
}

// ---------------- per frame ----------------
export function update(game, dt) {
  const C = game.cabin, v = game.vehicle, E = v.engine;
  if (!C) return;
  const seen = game.started && game.player.cockpit && !game.player.onFoot;
  C.root.visible = seen;
  document.body.classList.toggle('coarse', !!seen && (game.look?.res ?? (game.look?.style === 'orijinal' ? 1 : 0.5)) < 0.8);   // dials too blocky to read: show the numbers
  if (seen !== C.wasSeen) { C.wasSeen = seen; document.body.classList.toggle('in-cab', !!seen); }
  // the engine shakes the truck a little on its springs: seen from outside, felt inside
  const art = v.body.userData.art;
  const shakeAmp = E.cranking ? 0.006 : E.on ? 0.0016 * (1 + E.rough * 3) * (1 - v.rpm * 0.7) : 0;
  C.buzz = Math.sin(game.time * (E.cranking ? 74 : 97)) * shakeAmp;
  if (art) {
    art.rotation.z = C.buzz + E.load * 0.006;
    if (art.userData.shell && art.userData.inside !== seen) { art.userData.inside = seen; for (const o of art.userData.shell) o.visible = !seen; for (const o of art.userData.hood) o.visible = seen; }
  }
  C.frost += ((E.on ? clamp(0.85 - E.temp * 3, 0, 1) : 0.85) - C.frost) * dt * (E.on ? 0.12 : 0.004);
  if (!seen || dt <= 0) return;

  // the cab is modelled for the pickup: scale and move it to this vehicle's seat
  const K = v.spec.cab;
  C.root.quaternion.copy(v.body.quaternion); C.root.scale.setScalar(K.s);
  C.root.position.set(K.x, K.y, K.z).applyQuaternion(v.body.quaternion).add(v.body.position);
  C.frame++;

  // acceleration felt in the cab (drives head, pendant)
  acc.copy(v.velocity).sub(C.lastV).divideScalar(dt); C.lastV.copy(v.velocity);
  qi.copy(v.body.quaternion).invert(); acc.applyQuaternion(qi).clampLength(0, 30);
  if (acc.length() > 22 && game.time - (C.rattleT || 0) > 0.25) { C.rattleT = game.time; game.events.emit('rattle', { k: Math.min(1, acc.length() / 30) }); }

  // head on a damped spring
  a.set(-acc.x, -acc.y * 0.6, -acc.z).multiplyScalar(1.4);
  C.headV.addScaledVector(a, dt).addScaledVector(C.head, -170 * dt).multiplyScalar(Math.exp(-13 * dt));
  C.head.addScaledVector(C.headV, dt).clampLength(0, 0.07);

  // steering wheel
  const spin = v.steer * STEER_RATIO;
  C.wheel.rotation.z = spin;

  // key, lever, handbrake, pedals
  const keyT = E.key === 2 ? 1.25 : E.key === 1 ? 0.7 : 0;
  C.keyRot += (keyT - C.keyRot) * ease(16, dt);
  C.key.rotation.z = -C.keyRot;
  C.fob.rotation.z = C.keyRot + Math.sin(game.time * 9) * 0.05 * (Math.abs(acc.x) * 0.1 + (E.cranking ? 1 : 0.1)) - acc.x * 0.02;
  const gp = GEAR_POS[E.shift > 0 ? (E.shift > 0.2 ? 0 : E.shiftTo) : E.gear] || GEAR_POS[0];
  C.lever.x += (gp[0] - C.lever.x) * ease(16, dt); C.lever.z += (gp[1] - C.lever.z) * ease(16, dt);
  C.leverG.rotation.set(C.lever.z, 0, -C.lever.x + C.buzz * 4);
  C.hbrake += ((v.handbrake ? 1 : 0) - C.hbrake) * ease(14, dt);
  C.brakeG.rotation.x = 0.12 + C.hbrake * 0.5;
  const P = C.pedal;
  P.gas += (Math.abs(v.throttle) - P.gas) * ease(14, dt); P.brake += ((v.brake ? 1 : 0) - P.brake) * ease(14, dt); P.clutch += ((E.shift > 0 ? 1 : 0) - P.clutch) * ease(18, dt);
  C.pedals.gas.rotation.x = 0.5 - P.gas * 0.35; C.pedals.brake.rotation.x = 0.5 - P.brake * 0.35; C.pedals.clutch.rotation.x = 0.5 - P.clutch * 0.4;

  limbs(C, v, E, spin, dt);
  gauges(C, game, dt);
  wipers(C, game, dt);
  pendant(C, dt);
  mirror(C, game);

  // door swings shut while the driver settles
  if (C.enter < 1) C.enter = Math.min(1, C.enter + dt / 1.0);
  C.doorG.rotation.y = -1.0 * (1 - THREE.MathUtils.smoothstep(C.enter, 0.35, 0.8));

  // instruments and trim glow at night while there is contact
  const night = 1 - (game.weather?.daylight ?? 1), on = E.key > 0 ? (E.cranking ? 0.45 : 1) : 0;
  const film = !game.look || game.look.style === 'orijinal' ? 1 : 2 + night * 1.6;    // the film styles crush dark tones
  C.mats.face.emissiveIntensity = on * (0.25 + night * 0.75) * film;
  C.mats.needle.emissiveIntensity = (0.3 + on * 0.9) * film;
  C.lcdMat.color.setScalar(film);
  const trim = 0.1 + 0.12 * night * on - 0.07 * night * (1 - on);
  for (const m of C.mats.trim) m.emissiveIntensity = trim * film;
  const ice = 0.1 + 0.85 * (1 - night);                              // snow on the glass is only as bright as the sky
  C.mats.glass.color.setRGB(ice, ice, ice * 1.03); C.mats.frost.color.copy(C.mats.glass.color);
}

// camera on the driver's head, rolling with the truck
function placeCamera(game, dt) {
  const C = game.cabin, v = game.vehicle, cam = game.camera;
  if (game.time - C.lookT > 2 && C.enter >= 0.6 && (Math.abs(v.speed) > 3 || C.enter < 1)) { const k = ease(2.5, dt); C.yaw -= C.yaw * k; C.pitch -= C.pitch * k; }
  const t = THREE.MathUtils.smoothstep(C.enter, 0, 0.75);
  C.glance = (C.glance || 0) + ((C.reachMode === 'key' ? 1 : 0) - (C.glance || 0)) * ease(6, dt);   // eyes follow the hand to the key
  C.turn = (C.turn || 0) + (v.steer * 0.35 - (C.turn || 0)) * ease(3, dt);            // glance into the corner
  const yaw = C.yaw + C.turn, lean = Math.max(0, Math.abs(yaw) - 1.2) * 0.14;             // lean aside to look back
  a.copy(EYE).add(C.head);
  a.x += (1 - t) * -0.5 + Math.sign(yaw) * -lean * 0.4; a.y += (1 - t) * 0.12 + C.buzz * 0.25; a.z += (1 - t) * 0.12 - lean;
  const K = v.spec.cab;
  cam.position.copy(a).multiplyScalar(K.s).add(b.set(K.x, K.y, K.z)).applyQuaternion(v.body.quaternion).add(v.body.position);
  e3.set(C.pitch - 0.15 - C.glance * 0.26 + C.head.z * 0.5, yaw - C.glance * 0.12, -C.head.x * 0.7 + C.buzz * 0.4, 'YXZ');
  cam.quaternion.copy(v.body.quaternion).multiply(q.setFromEuler(e3));
  const fov = (game.settings?.fov ?? 60) + 6 + Math.min(6, Math.abs(v.speed) * 0.2);
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * ease(8, dt); cam.updateProjectionMatrix(); }
}

// ---------------- driver ----------------
const gripAt = (C, ang, out) => C.column.localToWorld(out.set(Math.cos(ang) * WHEEL_R, Math.sin(ang) * WHEEL_R, 0.012));
function limbs(C, v, E, spin, dt) {
  C.root.updateMatrixWorld(true);
  const slide = clamp(spin, -1.05, 1.05), R = C.right, L = C.left;      // past this the rim slips through the mittens
  // left hand: rim, or the horn
  if (v.horn) C.column.localToWorld(b.set(-0.02, 0, 0.05)); else gripAt(C, Math.PI - 0.25 + slide, b);
  C.root.worldToLocal(b);
  L.pos.lerp(b, ease(v.horn ? 18 : 22, dt));
  // right hand: rim, key, gear lever or handbrake
  R.t -= dt;
  let mode = R.t > 0 ? R.mode : 'wheel';
  if (E.hold > 0 && !E.on) mode = 'key';
  else if (mode === 'wheel' && C.hbrake > 0.3 && v.handbrake && Math.abs(v.speed) > 1) mode = 'hand';
  if (mode === 'key') b.copy(KEY_AT).add(c.set(0.02, 0.0, 0.05));
  else if (mode === 'gear') { C.knob.getWorldPosition(b); C.root.worldToLocal(b); b.y += 0.03; }
  else if (mode === 'hand') { C.brakeTip.getWorldPosition(b); C.root.worldToLocal(b); }
  else { gripAt(C, 0.25 + slide, b); C.root.worldToLocal(b); }
  C.reachMode = mode;
  R.pos.lerp(b, ease(mode === 'wheel' ? 15 : 17, dt));

  limb(C.armL, a.set(-0.6, 0.36, 0.14), L.pos, d.set(-0.82, -0.25, 0.1), 0.35, 0.34);
  limb(C.armR, a.set(-0.16, 0.36, 0.14), R.pos, d.set(0.1, -0.3, 0.15), 0.35, 0.34);
  C.armR.hand.rotateZ(mode === 'key' ? -C.keyRot * 0.9 : 0);
  // feet: the right one moves between accelerator and brake
  const br = C.pedal.brake, cl = C.pedal.clutch;
  C.footX = (C.footX ?? -0.22) + ((br > 0.1 ? -0.36 : -0.22) - (C.footX ?? -0.22)) * ease(16, dt);
  limb(C.legR, a.set(-0.29, -0.06, 0.02), b.set(C.footX, -0.38 - Math.max(br, C.pedal.gas) * 0.03, -0.74 - Math.max(br, C.pedal.gas) * 0.04), d.set(-0.2, 0.9, -0.6), 0.44, 0.44);
  limb(C.legL, a.set(-0.48, -0.06, 0.02), b.set(-0.56 + cl * 0.05, -0.4, -0.7 - cl * 0.06), d.set(-0.55, 0.9, -0.6), 0.44, 0.44);
}

// two-segment limb from s to t, elbow or knee towards the pole
function limb(L, s, t, pole, l1, l2) {
  const n = c.subVectors(t, s); let len = n.length(); n.divideScalar(len || 1);
  const stretch = Math.max(1, len / (l1 + l2 - 0.005)); l1 *= stretch; l2 *= stretch; len = Math.max(len, 0.05);
  const x = clamp((l1 * l1 - l2 * l2 + len * len) / (2 * len), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = L.tmp.subVectors(pole, s); p.addScaledVector(n, -p.dot(n)).normalize();
  const el = L.elbow.copy(s).addScaledVector(n, x).addScaledVector(p, h);
  L.dir.subVectors(t, el).normalize();
  span(L.upper, s, el, l1); L.end.copy(t).addScaledVector(L.dir, -L.gap); span(L.lower, el, L.end, l2 - L.gap);
  L.joint.position.copy(el); L.hand.position.copy(t);
  L.hand.quaternion.setFromUnitVectors(L.fwd, L.dir);
}
const UP = new V3(0, 1, 0), sv = new V3();
function span(m, s, t, l) { m.position.addVectors(s, t).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, sv.subVectors(t, s).normalize()); m.scale.y = l / m.userData.len; }

// ---------------- instruments ----------------
const sweep = (x, max) => 2.3 - clamp(x / max, 0, 1.03) * 4.6;       // needle angle, 0 → lower left
function gauges(C, game, dt) {
  const v = game.vehicle, E = v.engine, s = game.survival || {}, N = C.needles, on = E.key > 0;
  const kmh = Math.abs(v.speed) * 3.6;
  N.speed += (kmh - N.speed) * ease(9, dt); N.rpm += (E.rpm - N.rpm) * ease(20, dt);
  N.fuel += ((on ? s.fuel ?? 50 : 0) - N.fuel) * ease(2.5, dt); N.temp += ((on ? E.temp * 62 : 0) - N.temp) * ease(2, dt);
  C.nd.speed.rotation.z = sweep(N.speed + (N.speed > 2 ? Math.sin(game.time * 31) * 0.4 : 0), 140);
  C.nd.rpm.rotation.z = sweep(N.rpm, 6000);
  C.nd.fuel.rotation.z = 1.0 - N.fuel / 100 * 2.0; C.nd.temp.rotation.z = 1.0 - N.temp / 100 * 2.0;
  // warning lights + small display, redrawn only when something changes
  const g = !on ? '' : !E.on ? 'P' : E.gear === 0 ? 'N' : E.gear < 0 ? 'R' : 'D' + E.gear;
  const h = game.weather?.hour ?? 12, clock = String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h % 1 * 6) * 10).padStart(2, '0');
  const flags = [on && !E.on, on && !E.on, on && ((s.health ?? 100) < 40 || !E.on), on && v.handbrake, on && (s.fuel ?? 50) < 15, on && v.lightsOn].map(x => x ? 1 : 0).join('');
  const key = g + clock + flags + on;
  if (key === C.lcd) return;
  C.lcd = key;
  const x = C.lcdCtx, W = 256;
  x.fillStyle = '#0a0d10'; x.fillRect(0, 0, W, 96);
  if (on) { x.fillStyle = '#ffb454'; x.font = 'bold 44px system-ui'; x.textAlign = 'left'; x.fillText(g, 16, 44); x.textAlign = 'right'; x.font = '34px system-ui'; x.fillText(clock, W - 12, 42); }
  const names = ['AKÜ', 'YAĞ', 'MOTOR', 'FREN', 'YAKIT', 'FAR'], cols = ['#ff3b2f', '#ff3b2f', '#ffb020', '#ff3b2f', '#ffb020', '#4db4ff'];
  x.textAlign = 'center'; x.font = 'bold 15px system-ui';
  names.forEach((n, i) => { x.fillStyle = flags[i] === '1' ? cols[i] : '#20262c'; x.fillText(n, 23 + i * 42, 80, 40); });
  C.lcdTex.needsUpdate = true;
}

// ---------------- windscreen ----------------
const GW = 512, GH = 208, PX = GW / 1.6;                  // glass canvas; pixels per metre
const WIPERS = [{ x: -0.5, len: 0.5 }, { x: 0.12, len: 0.5 }], PARK = 0.04, FULL = 1.75;
function wipers(C, game, dt) {
  const W = C.wipe, x = C.glassCtx, w = game.weather || {}, E = game.vehicle.engine, snow = w.snow ?? 0.2;
  // flakes stick to the glass
  C.snowAcc += dt * snow * (26 + Math.abs(game.vehicle.speed) * 5);
  const n = Math.min(30, Math.floor(C.snowAcc)); C.snowAcc -= n;
  x.fillStyle = 'rgba(240,246,252,.62)';
  for (let i = 0; i < n; i++) { x.beginPath(); x.arc(Math.random() * GW, Math.random() * GH, 1 + Math.random() * 2.6, 0, 7); x.fill(); }
  W.dirt = (W.dirt || 0) + n;
  // intermittent in light snow, continuous in a storm; needs contact
  if (!W.busy) { W.wait -= dt; if (E.key > 0 && !E.cranking && W.wait <= 0 && W.dirt > 40) { W.busy = true; W.t = 0; } }
  if (W.busy) {
    const was = W.t;
    W.t += dt * (snow > 0.5 ? 1.5 : 1.05);
    if (was === 0 || (was < 0.5 && W.t >= 0.5)) game.events.emit('wiper', { up: was === 0 });
    if (W.t >= 1) { W.t = 0; W.busy = false; W.dirt = 0; W.wait = snow > 0.5 ? 0.1 : 3.5; }
    W.ang = (0.5 - Math.cos(W.t * Math.PI * 2) * 0.5) * (FULL - PARK);
    // rub out the wedge the blades passed over
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000';
    for (const p of WIPERS) {
      const px = (p.x + 0.8) * PX, r = p.len * PX, a0 = -(PARK + Math.min(W.ang, W.prev) - 0.03), a1 = -(PARK + Math.max(W.ang, W.prev) + 0.03);
      x.beginPath(); x.arc(px, GH - 4, r, a0, a1, true); x.arc(px, GH - 4, r * 0.14, a1, a0, false); x.fill();
    }
    x.globalCompositeOperation = 'source-over';
    W.prev = W.ang;
  }
  C.blades.forEach(m => { m.rotation.z = PARK + W.ang; });
  if (n || W.busy) C.glassTex.needsUpdate = true;
  C.mats.frost.opacity = clamp(C.frost, 0, 1);
}

// little pine tree under the mirror
function pendant(C, dt) {
  const P = C.pend, h = Math.min(dt, 0.033);
  P.vx += (-P.x * 95 - acc.x * 7) * h; P.vz += (-P.z * 95 + acc.z * 7) * h;
  const k = Math.exp(-1.6 * h); P.vx *= k; P.vz *= k;
  P.x = clamp(P.x + P.vx * h, -1.1, 1.1); P.z = clamp(P.z + P.vz * h, -1.1, 1.1);
  C.tree.rotation.set(P.z, 0, P.x);
}

// rear view: a second, tiny render of the scene, refreshed every fifth frame
function mirror(C, game) {
  const live = game.settings?.mirror !== false;
  C.mats.mirror.color.setScalar(live ? 0.95 : 0.25);
  if (!live || C.frame % 5) return;
  const v = game.vehicle, r = game.renderer, cam = C.rearCam, shadows = r.shadowMap.autoUpdate, flakes = game.snowfall?.pts, was = flakes?.visible;
  cam.position.set(0, 0.6 + v.spec.cab.y, v.half.z - 1.8).applyQuaternion(v.body.quaternion).add(v.body.position);
  cam.quaternion.copy(v.body.quaternion).multiply(q.setFromEuler(e3.set(-0.06, Math.PI, 0, 'YXZ')));
  C.root.visible = false; if (flakes) flakes.visible = false; r.shadowMap.autoUpdate = false;
  try { r.setRenderTarget(C.rearRT); r.render(game.scene, cam); }
  finally { r.setRenderTarget(null); C.root.visible = true; if (flakes) flakes.visible = was; r.shadowMap.autoUpdate = shadows; }
}

// ---------------- models ----------------
function makeMaterials() {
  const trim = [];
  const M = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, emissive: new THREE.Color(color).multiply(new THREE.Color('#ffc890')), emissiveIntensity: 0.05, ...o }); trim.push(m); return m; };
  return {
    trim,
    dash: M('#434a52'), dark: M('#262b30'), light: M('#6f6a60'), roof: M('#8d877b'), paint: M('#a5261d'), seat: M('#5a4638'), seatB: M('#43352b'),
    metal: M('#aeb4ba', { metalness: 0.6, roughness: 0.35 }), rubber: M('#15171a'), sleeve: M('#d96a2b'), mitt: M('#56626e'), pants: M('#3b4250'), boot: M('#2b2420'),
    wood: M('#7a5232'), pine: M('#2f7d46'), paper: M('#d9cfb2'),
    face: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.3 }),
    needle: new THREE.MeshStandardMaterial({ color: '#ff5a2a', emissive: '#ff4a1a', emissiveIntensity: 0.8 }),
    frost: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    glass: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    mirror: new THREE.MeshBasicMaterial({ color: '#f2f2f2' }),
  };
}

function box(g, mat, w, h, dd, x, y, z, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; }
function beam(g, mat, p, t, w, h) {            // bar between two points
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, p.distanceTo(t) + 0.03), mat);
  m.position.addVectors(p, t).multiplyScalar(0.5); m.lookAt(t); g.add(m); return m;
}
function prism(g, mat, pts, w, x = 0) {        // side profile [z, y] extruded across the cab
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); geo.translate(0, 0, -w / 2); geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.x = x; g.add(m); return m;
}

function buildShell(g, M) {
  // floor, firewall, tunnel, rear wall
  box(g, M.dark, 1.76, 0.04, 1.5, 0, -0.53, -0.38);
  box(g, M.dark, 1.76, 0.8, 0.04, 0, -0.12, -1.06);
  prism(g, M.dark, [[-1.05, -0.52], [-1.05, -0.26], [0.34, -0.3], [0.34, -0.52]], 0.26);
  box(g, M.light, 1.7, 0.92, 0.05, 0, -0.06, 0.36);
  box(g, M.roof, 1.6, 0.1, 0.05, 0, 0.87, 0.34);
  for (const s of [-1, 1]) box(g, M.roof, 0.14, 0.5, 0.05, s * 0.72, 0.62, 0.35, 0, 0, s * 0.12);
  // dashboard
  prism(g, M.dash, [[-1.08, 0.3], [-0.8, 0.31], [-0.72, 0.275], [-0.69, 0.11], [-0.76, -0.04], [-1.05, -0.1]], 1.64);
  box(g, M.dark, 1.6, 0.012, 0.24, 0, 0.312, -0.93);                                        // top pad
  box(g, M.dark, 0.44, 0.02, 0.17, -0.38, 0.345, -0.735, 0.12);                                // binnacle hood
  for (const s of [-1, 1]) box(g, M.dark, 0.02, 0.17, 0.12, -0.38 + s * 0.215, 0.265, -0.715, -0.15);
  box(g, M.metal, 1.62, 0.012, 0.012, 0, 0.1, -0.688);                                        // trim strip
  // centre stack: radio, knobs, vents
  box(g, M.dark, 0.3, 0.19, 0.03, 0.1, 0.19, -0.695, -0.17);
  box(g, M.rubber, 0.2, 0.05, 0.02, 0.1, 0.22, -0.678, -0.17);
  for (const x of [-0.02, 0.22]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.03, 8), M.metal); k.rotation.x = Math.PI / 2 - 0.17; k.position.set(x, 0.222, -0.672); g.add(k); }
  for (const x of [0.02, 0.1, 0.18]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.03, 10), M.dash); k.rotation.x = Math.PI / 2 - 0.17; k.position.set(x, 0.145, -0.665); g.add(k); }
  for (const x of [-0.7, 0.68]) for (let i = 0; i < 4; i++) box(g, M.rubber, 0.13, 0.008, 0.03, x, 0.2 + i * 0.018, -0.695, 0.5);
  // glove box, grab handle, a folded map and a thermos
  box(g, M.dark, 0.42, 0.13, 0.015, 0.52, 0.16, -0.685, -0.17); box(g, M.metal, 0.07, 0.015, 0.02, 0.52, 0.2, -0.672);
  beam(g, M.rubber, new V3(0.36, 0.29, -0.66), new V3(0.68, 0.29, -0.66), 0.022, 0.022);
  box(g, M.paper, 0.24, 0.006, 0.17, 0.45, 0.322, -0.9, 0, 0.35); box(g, M.paper, 0.13, 0.008, 0.16, 0.42, 0.328, -0.89, 0, 0.42, 0.05);
  const th = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10), M.pine); th.position.set(0.02, -0.17, -0.2); g.add(th);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.05, 10), M.metal); cap.position.set(0.02, -0.05, -0.2); g.add(cap);
  // steering column
  beam(g, M.dark, new V3(-0.38, 0.17, -0.53), new V3(-0.38, 0.05, -0.8), 0.09, 0.09);
  box(g, M.dark, 0.09, 0.07, 0.1, -0.27, 0.125, -0.64, -0.2);                               // ignition barrel housing
  // pillars, header, roof, visors
  for (const s of [-1, 1]) {
    beam(g, M.dash, new V3(s * 0.84, 0.3, -1.07), new V3(s * 0.7, 0.92, -0.72), 0.055, 0.05);
    beam(g, M.roof, new V3(s * 0.7, 0.92, -0.74), new V3(s * 0.7, 0.92, 0.36), 0.06, 0.05);
    beam(g, M.light, new V3(s * 0.84, 0.3, 0.3), new V3(s * 0.7, 0.92, 0.3), 0.05, 0.12);
    box(g, M.roof, 0.4, 0.012, 0.15, s * 0.36, 0.89, -0.63, 0.3);
  }
  beam(g, M.roof, new V3(-0.7, 0.92, -0.73), new V3(0.7, 0.92, -0.73), 0.05, 0.05);
  box(g, M.roof, 1.44, 0.03, 1.12, 0, 0.94, -0.18);
  box(g, M.light, 0.16, 0.02, 0.09, 0, 0.92, -0.3);                                         // dome lamp
  doorPanel(g, M, 1, 0, 0);
  // seats
  for (const x of [-0.38, 0.4]) {
    box(g, M.seat, 0.5, 0.13, 0.5, x, -0.2, 0.02, 0.08); box(g, M.seatB, 0.46, 0.14, 0.42, x, -0.34, 0.03);
    box(g, M.seat, 0.48, 0.6, 0.12, x, 0.12, 0.28, -0.12); for (const s of [-1, 1]) box(g, M.seatB, 0.07, 0.56, 0.15, x + s * 0.22, 0.12, 0.26, -0.12);
    box(g, M.seatB, 0.26, 0.15, 0.08, x, 0.5, 0.3, -0.1);
  }
}

function doorPanel(g, M, s, ox, oz) {          // s: -1 driver, 1 passenger; ox/oz: hinge offset
  const X = s * 0.87 - ox;
  box(g, M.paint, 0.04, 0.84, 1.34, X + s * 0.02, -0.11, -0.36 - oz);
  box(g, M.light, 0.03, 0.6, 1.26, X - s * 0.015, -0.12, -0.36 - oz);
  box(g, M.dash, 0.06, 0.03, 1.32, X - s * 0.02, 0.31, -0.36 - oz);
  box(g, M.dark, 0.08, 0.05, 0.4, X - s * 0.05, 0.06, -0.22 - oz);                          // armrest
  box(g, M.metal, 0.02, 0.025, 0.1, X - s * 0.045, 0.19, -0.5 - oz);                        // handle
  const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8), M.metal); crank.rotation.z = Math.PI / 2; crank.position.set(X - s * 0.04, 0.0, -0.58 - oz); g.add(crank);
  box(g, M.metal, 0.015, 0.1, 0.018, X - s * 0.055, 0.045, -0.58 - oz);
  box(g, M.dark, 0.05, 0.14, 0.6, X - s * 0.04, -0.36, -0.45 - oz);                         // pocket
}

const cyl = (r1, r2, len, mat, n = 8) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, n), mat); m.userData.len = len; return m; };

function buildMoving(C, root, M) {
  const keep = o => { root.add(o); return o; };
  // steering wheel: thin rim, three low spokes so the dials stay readable
  const col = C.column = keep(new THREE.Group()); col.position.set(-0.38, 0.2, -0.5); col.rotation.x = -0.42;
  const w = C.wheel = new THREE.Group(); col.add(w);
  w.add(new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R, 0.0145, 7, 28), M.rubber));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.04, 10), M.dark); hub.rotation.x = Math.PI / 2; w.add(hub);
  for (const an of [0, Math.PI, -Math.PI / 2]) { const s = new THREE.Mesh(new THREE.BoxGeometry(WHEEL_R, 0.03, 0.012), M.dark); s.position.set(Math.cos(an) * WHEEL_R / 2, Math.sin(an) * WHEEL_R / 2, -0.005); s.rotation.z = an; w.add(s); }
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.032, 0.032), M.sleeve); mark.position.y = WHEEL_R; w.add(mark);    // tape at top centre

  // key in the barrel, fob on its ring
  const k = C.key = keep(new THREE.Group()); k.position.copy(KEY_AT);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.034, 0.05), M.metal); k.add(blade);
  C.fob = new THREE.Group(); C.fob.position.set(0, -0.014, 0.02); k.add(C.fob);
  const chain = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.05, 0.004), M.metal); chain.position.y = -0.025; C.fob.add(chain);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.04, 0.01), M.sleeve); tag.position.y = -0.068; C.fob.add(tag);

  // gear lever and handbrake
  const lv = C.leverG = keep(new THREE.Group()); lv.position.copy(LEVER_BASE);
  const rod = cyl(0.009, 0.012, 0.3, M.metal, 6); rod.position.y = 0.15; lv.add(rod);
  const boot = cyl(0.02, 0.06, 0.08, M.rubber); boot.position.y = 0.03; lv.add(boot);
  C.knob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 1), M.wood); C.knob.position.y = 0.31; lv.add(C.knob);
  const hb = C.brakeG = keep(new THREE.Group()); hb.position.copy(BRAKE_BASE);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.26), M.metal); arm.position.z = -0.13; hb.add(arm);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.036, 0.11), M.rubber); grip.position.z = -0.24; hb.add(grip);
  C.brakeTip = new THREE.Object3D(); C.brakeTip.position.set(0, 0.03, -0.24); hb.add(C.brakeTip);

  // pedals hang from the firewall
  C.pedals = {};
  for (const [n, x, pw] of [['gas', -0.22, 0.055], ['brake', -0.36, 0.085], ['clutch', -0.5, 0.085]]) {
    const p = keep(new THREE.Group()); p.position.set(x, -0.12, -0.92);
    box(p, M.metal, 0.014, 0.26, 0.014, 0, -0.13, 0); box(p, M.rubber, pw, n === 'gas' ? 0.13 : 0.07, 0.018, 0, -0.26, 0.012);
    C.pedals[n] = p;
  }

  // instruments
  const face = document.createElement('canvas'); face.width = 768; face.height = 288; drawFace(face.getContext('2d'));
  const ft = new THREE.CanvasTexture(face); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 4; M.face.map = M.face.emissiveMap = ft;
  const cl = keep(new THREE.Group()); cl.position.set(-0.38, 0.258, -0.672); cl.rotation.x = -0.3;
  cl.add(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.15), M.face));
  C.nd = {};
  const needle = (n, x, y, len) => { const p = new THREE.Group(); p.position.set(x, y, 0.006); const m = new THREE.Mesh(new THREE.BoxGeometry(0.0045, len, 0.003), M.needle); m.position.y = len * 0.4; p.add(m); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 8), M.rubber); h.rotation.x = Math.PI / 2; p.add(h); cl.add(p); C.nd[n] = p; };
  needle('speed', -0.125, 0, 0.066); needle('rpm', 0.125, 0, 0.066); needle('fuel', -0.027, 0.018, 0.034); needle('temp', 0.027, 0.018, 0.034);
  const lc = document.createElement('canvas'); lc.width = 256; lc.height = 96; C.lcdCtx = lc.getContext('2d');
  C.lcdTex = new THREE.CanvasTexture(lc); C.lcdTex.colorSpace = THREE.SRGBColorSpace;
  const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.075), C.lcdMat = new THREE.MeshBasicMaterial({ map: C.lcdTex, toneMapped: false })); lcd.position.set(0.1, 0.212, -0.664); lcd.rotation.x = -0.17; keep(lcd);

  // windscreen: snow layer, frost layer, wiper blades, all in the plane of the glass
  const gc = document.createElement('canvas'); gc.width = GW; gc.height = GH; C.glassCtx = gc.getContext('2d');
  C.glassTex = new THREE.CanvasTexture(gc); C.glassTex.colorSpace = THREE.SRGBColorSpace; C.glassTex.generateMipmaps = false; C.glassTex.minFilter = THREE.LinearFilter; M.glass.map = C.glassTex;
  const fc = document.createElement('canvas'); fc.width = 512; fc.height = 208; drawFrost(fc.getContext('2d'), 512, 208);
  const frT = new THREE.CanvasTexture(fc); frT.colorSpace = THREE.SRGBColorSpace; M.frost.map = frT;
  const pane = new THREE.BufferGeometry(), P = [WS.bl, WS.br, WS.tr, WS.tl];
  pane.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap(p => p.toArray()), 3));
  const top = 0.67 / 1.6;
  pane.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5 + top, 1, 0.5 - top, 1], 2)); pane.setIndex([0, 1, 2, 0, 2, 3]); pane.computeVertexNormals();
  const gl = keep(new THREE.Mesh(pane, M.glass)); gl.renderOrder = 6;
  const fr = keep(new THREE.Mesh(pane, M.frost)); fr.renderOrder = 7;
  const plane = keep(new THREE.Group()); plane.position.set(0, 0.33, -1.075); plane.rotation.x = Math.atan2(0.32, 0.57);
  plane.rotation.x *= 1;                                                                     // top leans towards the driver
  C.blades = WIPERS.map(p => { const g = new THREE.Group(); g.position.set(p.x, 0.012, -0.008); const m = new THREE.Mesh(new THREE.BoxGeometry(p.len, 0.012, 0.012), M.rubber); m.position.x = p.len / 2; g.add(m); plane.add(g); return g; });

  // mirror + pine tree
  C.rearRT = new THREE.WebGLRenderTarget(320, 96, { type: THREE.HalfFloatType });
  C.rearCam = new THREE.PerspectiveCamera(20, 320 / 96, 0.3, 260);
  M.mirror.map = C.rearRT.texture; C.rearRT.texture.wrapS = THREE.RepeatWrapping; C.rearRT.texture.repeat.x = -1; C.rearRT.texture.offset.x = 1;
  const mg = keep(new THREE.Group()); mg.position.set(0, 0.8, -0.66); mg.rotation.set(-0.12, -0.32, 0);
  box(mg, M.dark, 0.29, 0.09, 0.02, 0, 0, -0.012); const mp = new THREE.Mesh(new THREE.PlaneGeometry(0.272, 0.074), M.mirror); mp.position.z = 0.001; mg.add(mp);
  box(mg, M.dark, 0.02, 0.08, 0.02, 0, 0.07, -0.02);
  const tr = C.tree = keep(new THREE.Group()); tr.position.set(0, 0.76, -0.68);
  const str = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.07, 0.003), M.paper); str.position.y = -0.035; tr.add(str);
  for (const [r, y] of [[0.018, -0.083], [0.026, -0.103], [0.034, -0.127]]) { const t = new THREE.Mesh(new THREE.ConeGeometry(r, 0.034, 4), M.pine); t.position.y = y; tr.add(t); }

  // driver's door on its hinge
  const dg = C.doorG = keep(new THREE.Group()); dg.position.set(-0.87, 0, -1.02);
  const dp = new THREE.Group(); doorPanel(dp, M, -1, -0.87, -1.02); bake(dp); dg.add(dp);

  // driver: parka sleeves, mittens, legs, boots
  const makeLimb = (m1, m2, r1, r2, l1, l2, end) => {
    const L = { upper: keep(cyl(r1 * 0.9, r1, l1, m1)), lower: keep(cyl(r2, r1 * 0.9, l2, m1)), hand: keep(new THREE.Group()), elbow: new V3(), end: new V3(), gap: end === 'foot' ? 0.03 : 0.07, tmp: new V3(), dir: new V3(), fwd: end === 'foot' ? new V3(0, -1, -0.2).normalize() : new V3(0, 0, -1) };
    L.joint = keep(new THREE.Mesh(new THREE.IcosahedronGeometry(r1 * 0.98, 1), m1));
    if (end === 'foot') { box(L.hand, m2, 0.1, 0.1, 0.13, 0, -0.01, 0); box(L.hand, m2, 0.098, 0.07, 0.17, 0, -0.03, -0.11); }
    else {
      const palm = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 1), m2); palm.scale.set(0.9, 0.8, 1.2); L.hand.add(palm);
      const th = new THREE.Mesh(new THREE.IcosahedronGeometry(0.02, 0), m2); th.scale.z = 1.7; th.position.set(end === 'L' ? 0.036 : -0.036, 0.018, -0.01); L.hand.add(th);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.046, 0.06, 8), m2); cuff.rotation.x = Math.PI / 2; cuff.position.z = 0.07; L.hand.add(cuff);
    }
    return L;
  };
  C.armL = makeLimb(M.sleeve, M.mitt, 0.058, 0.04, 0.35, 0.34, 'L'); C.armR = makeLimb(M.sleeve, M.mitt, 0.058, 0.04, 0.35, 0.34, 'R');
  C.legL = makeLimb(M.pants, M.boot, 0.082, 0.055, 0.44, 0.44, 'foot'); C.legR = makeLimb(M.pants, M.boot, 0.082, 0.055, 0.44, 0.44, 'foot');
}

function drawFace(x) {
  x.fillStyle = '#0c0f12'; x.fillRect(0, 0, 768, 288);
  const dial = (cx, cy, r, max, step, label, unit, red) => {
    x.strokeStyle = '#59626b'; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke();
    const at = f => Math.PI / 2 + 0.84 + f * 4.6;                   // same sweep as the needles
    if (red) { x.strokeStyle = '#ff3b2f'; x.lineWidth = 9; x.beginPath(); x.arc(cx, cy, r - 10, at(red / max), at(1)); x.stroke(); }
    x.fillStyle = x.strokeStyle = '#f2ead8'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 27px system-ui';
    for (let i = 0; i <= max; i += step / 2) { const an = at(i / max), big = i % step === 0; x.lineWidth = big ? 5 : 2; x.beginPath(); x.moveTo(cx + Math.cos(an) * (r - 6), cy + Math.sin(an) * (r - 6)); x.lineTo(cx + Math.cos(an) * (r - (big ? 24 : 15)), cy + Math.sin(an) * (r - (big ? 24 : 15))); x.stroke(); if (big) x.fillText(label(i), cx + Math.cos(an) * (r - 43), cy + Math.sin(an) * (r - 43)); }
    x.font = '19px system-ui'; x.fillStyle = '#b8b0a0'; x.fillText(unit, cx, cy + r * 0.5);
  };
  dial(144, 144, 134, 140, 20, i => i, 'km/sa'); dial(624, 144, 134, 6, 1, i => i, 'x1000 d/dk', 5);
  for (const [cx, l, r, n] of [[332, 'B', 'D', 'YAKIT'], [436, 'S', 'H', 'ISI']]) {
    x.strokeStyle = '#59626b'; x.lineWidth = 3; x.beginPath(); x.arc(cx, 109, 48, 0, 7); x.stroke();
    x.strokeStyle = '#f2ead8'; x.lineWidth = 5; for (const f of [-1, -0.5, 0, 0.5, 1]) { const an = -Math.PI / 2 + f; x.beginPath(); x.moveTo(cx + Math.cos(an) * 45, 109 + Math.sin(an) * 45); x.lineTo(cx + Math.cos(an) * 34, 109 + Math.sin(an) * 34); x.stroke(); }
    x.fillStyle = '#f2ead8'; x.font = 'bold 18px system-ui'; x.fillText(l, cx - 30, 122); x.fillText(r, cx + 30, 122); x.font = '15px system-ui'; x.fillStyle = '#b8b0a0'; x.fillText(n, cx, 142);
  }
}

function drawFrost(x, w, h) {                  // thick at the rim, nearly clear where the driver looks
  const im = x.createImageData(w, h), sm = new Float32Array(w * h);
  for (let i = 0; i < sm.length; i++) sm[i] = Math.random();
  const n = (u, v, s) => { const X = u * s, Y = v * s, xi = X | 0, yi = Y | 0, f = X - xi, g = Y - yi, R = (i, j) => sm[((j * 131 + i) % sm.length)]; return (R(xi, yi) * (1 - f) + R(xi + 1, yi) * f) * (1 - g) + (R(xi, yi + 1) * (1 - f) + R(xi + 1, yi + 1) * f) * g; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w, v = j / h, edge = Math.min(u, 1 - u) * 2.4, e2 = Math.min(v, 1 - v) * 1.7, r = Math.min(edge, e2);
    const t = n(u * 2.4, v, 8) * 0.5 + n(u * 2.4, v, 24) * 0.3 + n(u * 2.4, v, 70) * 0.2;
    const al = clamp((0.5 - r) * 1.8 + (t - 0.5) * 1.1, 0.04, 0.92), k = (j * w + i) * 4;
    im.data[k] = 226; im.data[k + 1] = 238; im.data[k + 2] = 248; im.data[k + 3] = al * (0.75 + t * 0.35) * 255;
  }
  x.putImageData(im, 0, 0);
}
