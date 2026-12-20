import * as THREE from 'three';

// On-foot player: F enters/leaves the truck, WASD walk (Shift run), mouse look (pointer lock),
// right mouse aims, left mouse fires the rifle, R reloads.
const WALK = 3.2, RUN = 6.4, MAG = 5;
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3();

export function init(game) {
  const { scene } = game;
  const model = buildHunter();
  model.visible = false;
  scene.add(model);

  const p = {
    model,
    position: model.position,
    onFoot: false, moving: false, running: false, aiming: false,
    yaw: 0, pitch: 0.15,           // camera look while on foot
    recoil: 0,
    ammo: MAG, reserve: 20, reloading: 0,
    walkPhase: 0, stepAcc: 0,
    cooldown: 0,
    health: 100, hurtFlash: 0, downed: 0,
    // damage from wolves, falls etc. At 0 the player blacks out and wakes up at the truck.
    damage(amount, from) {
      if (!p.onFoot || p.downed > 0) return;
      p.health = Math.max(0, p.health - amount);
      p.hurtFlash = 1;
      game.events.emit('playerHurt', { amount, from, health: p.health });
      if (p.health <= 0) { p.downed = 3; game.events.emit('playerDown', {}); game.survival?.toast?.('Bayıldın… araçta uyandın'); }
    },
  };
  game.player = p;
  const hurt = document.createElement('div');
  hurt.id = 'hurt';
  document.body.appendChild(hurt);
  game.focus = game.vehicle.body;
  p.fire = () => fire(game);            // also handy for console testing
  game.inventory = game.inventory || { meat: 0, hide: 0, fuel: 0 };

  // --- crosshair + ammo HUD ---
  const cross = document.createElement('div');
  cross.id = 'crosshair';
  cross.innerHTML = '<i></i><i></i><i></i><i></i>';
  document.body.appendChild(cross);
  const ammoEl = document.createElement('div');
  ammoEl.id = 'ammo';
  document.body.appendChild(ammoEl);
  const tip = document.createElement('div');
  tip.id = 'enter-tip';
  document.body.appendChild(tip);
  const scope = document.createElement('div');
  scope.id = 'scope';
  scope.innerHTML = '<div class="ring"></div><div class="h"></div><div class="v"></div><div class="dot"></div>';
  document.body.appendChild(scope);
  p.ui = { cross, ammoEl, tip, scope };

  // muzzle flash
  const flash = new THREE.PointLight('#ffcf80', 0, 12, 2);
  scene.add(flash);
  const flashMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: '#ffd58a' }));
  flashMesh.visible = false;
  scene.add(flashMesh);
  p.flash = { light: flash, mesh: flashMesh, t: 0 };

  // head torch for the night: a spot light on the beanie, aimed where the camera looks
  const torch = new THREE.SpotLight('#dfe9ff', 0, 28, 0.45, 0.5, 1.3);
  torch.position.set(0, 1.85, -0.1);
  model.add(torch);
  const torchTarget = new THREE.Object3D();
  scene.add(torchTarget);
  torch.target = torchTarget;
  p.torch = torch; p.torchTarget = torchTarget;

  // tracer line
  const tracerGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const tracer = new THREE.Line(tracerGeo, new THREE.LineBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0 }));
  tracer.frustumCulled = false;
  scene.add(tracer);
  p.tracer = tracer;

  const canvas = game.renderer.domElement;
  addEventListener('keydown', e => {
    if (!game.started) return;
    if (e.code === 'KeyF') toggleVehicle(game);
    if (e.code === 'KeyR' && p.onFoot) reload(p);
  });
  canvas.addEventListener('mousedown', e => {
    if (!p.onFoot) return;
    if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
    if (e.button === 2) p.aiming = true;
    if (e.button === 0) fire(game);
  });
  addEventListener('mouseup', e => { if (e.button === 2) p.aiming = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (!p.onFoot || document.pointerLockElement !== canvas) return;
    const sens = (p.scoped ? 0.0005 : p.aiming ? 0.0012 : 0.0025) * (game.settings?.sens || 1);
    p.yaw -= e.movementX * sens;
    p.pitch = THREE.MathUtils.clamp(p.pitch + e.movementY * sens, -0.9, 1.1);
  });
}

function toggleVehicle(game) {
  const p = game.player, v = game.vehicle, w = game.world;
  if (!p.onFoot) {
    if (Math.abs(v.speed) > 4) return;                // no jumping out at speed
    // step out on the driver's (left) side
    _o.set(-2.0, 0, -0.1).applyQuaternion(v.body.quaternion).add(v.body.position);
    p.position.set(_o.x, w.heightAt(_o.x, _o.z), _o.z);
    p.yaw = new THREE.Euler().setFromQuaternion(v.body.quaternion, 'YXZ').y;
    p.pitch = 0.15;
    p.onFoot = true;
    p.model.visible = true;
    game.focus = p.model;
    game.events.emit('exitVehicle', {});
  } else {
    if (p.position.distanceTo(v.body.position) > 4.5) return;
    p.onFoot = false; p.aiming = false;
    p.model.visible = false;
    game.focus = v.body;
    document.exitPointerLock?.();
    game.events.emit('enterVehicle', {});
  }
}

function reload(p) {
  if (p.reloading > 0 || p.ammo === MAG || p.reserve <= 0) return;
  p.reloading = 1.6;
}

function fire(game) {
  const p = game.player;
  if (p.cooldown > 0 || p.reloading > 0) return;
  if (p.ammo <= 0) { reload(p); return; }
  p.ammo--; p.cooldown = 0.9; p.recoil = 1;
  const cam = game.camera;
  const origin = cam.position.clone();
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  if (!p.aiming) {                                       // hip fire is inaccurate
    dir.x += (Math.random() - 0.5) * 0.06; dir.y += (Math.random() - 0.5) * 0.06; dir.z += (Math.random() - 0.5) * 0.06;
    dir.normalize();
  }
  // nearest of: wildlife sphere, tree trunk, terrain
  let best = 400, hitTarget = null;
  for (const t of game.wildlife?.targets || []) {
    if (t.alive === false) continue;
    const d = raySphere(origin, dir, t.center, t.radius);
    if (d !== null && d < best) { best = d; hitTarget = t; }
  }
  const tTerrain = rayTerrain(game.world, origin, dir, best);
  if (tTerrain !== null && tTerrain < best) { best = tTerrain; hitTarget = null; }
  const point = origin.clone().addScaledVector(dir, best);
  if (hitTarget) hitTarget.onHit?.(1, point, dir);
  game.events.emit('shot', { origin: muzzle(p), dir, hit: !!hitTarget, point, ground: tTerrain !== null && !hitTarget });

  const m = muzzle(p);
  p.flash.light.position.copy(m); p.flash.light.intensity = 30;
  p.flash.mesh.position.copy(m); p.flash.mesh.visible = true; p.flash.t = 0.06;
  const pos = p.tracer.geometry.attributes.position;
  pos.setXYZ(0, m.x, m.y, m.z); pos.setXYZ(1, point.x, point.y, point.z); pos.needsUpdate = true;
  p.tracer.material.opacity = 0.7;
}

function muzzle(p) {
  return p.model.userData.muzzle.getWorldPosition(new THREE.Vector3());
}

function raySphere(o, d, c, r) {
  _v.copy(o).sub(c);
  const b = _v.dot(d), cc = _v.lengthSq() - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : null;
}

function rayTerrain(world, o, d, maxT) {
  let prev = 0;
  for (let t = 0.5; t < maxT; t += 0.75) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < world.heightAt(x, z)) {
      // refine
      let a = prev, b = t;
      for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (o.y + d.y * m < world.heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
      return b;
    }
    // tree trunks as vertical cylinders
    for (const tr of world.collidersNear(x, z)) {
      if (tr.cabin) continue;
      if ((x - tr.x) ** 2 + (z - tr.z) ** 2 < (tr.r * 0.7) ** 2 && y < tr.y + 6) return t;
    }
    prev = t;
  }
  return null;
}

export function update(game, dt) {
  const p = game.player, w = game.world, inp = game.input;
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.recoil = Math.max(0, p.recoil - dt * 4);
  if (p.flash.t > 0) { p.flash.t -= dt; if (p.flash.t <= 0) { p.flash.light.intensity = 0; p.flash.mesh.visible = false; } }
  if (p.tracer.material.opacity > 0) p.tracer.material.opacity = Math.max(0, p.tracer.material.opacity - dt * 6);
  if (p.reloading > 0) {
    p.reloading -= dt;
    if (p.reloading <= 0) { const n = Math.min(MAG - p.ammo, p.reserve); p.ammo += n; p.reserve -= n; p.reloading = 0; }
  }

  // health: slow regen, hurt overlay, black-out and wake up in the truck
  p.hurtFlash = Math.max(0, p.hurtFlash - dt * 1.5);
  if (p.downed > 0) {
    p.downed -= dt;
    if (p.downed <= 0) {
      p.health = 60; p.onFoot = false; p.aiming = false; p.model.visible = false;
      game.focus = game.vehicle.body;
      document.exitPointerLock?.();
      if (game.inventory) { game.inventory.meat = Math.floor(game.inventory.meat / 2); }
    }
  } else if (p.health < 100) p.health = Math.min(100, p.health + dt * (p.onFoot ? 1.2 : 4));
  const hurtEl = document.getElementById('hurt');
  hurtEl.style.opacity = String(Math.max(p.hurtFlash * 0.8, (1 - p.health / 100) * 0.55, p.downed > 0 ? 1 - p.downed / 3 + 0.3 : 0));
  hurtEl.classList.toggle('down', p.downed > 0);

  // UI
  const near = !p.onFoot ? Math.abs(game.vehicle.speed) < 4 : p.position.distanceTo(game.vehicle.body.position) < 4.5;
  p.ui.tip.textContent = game.started && near ? (p.onFoot ? 'F: araca bin' : 'F: araçtan in') : '';
  p.ui.cross.style.display = p.onFoot ? 'block' : 'none';
  p.ui.cross.className = p.aiming ? 'aim' : '';
  p.ui.ammoEl.style.display = p.onFoot ? 'block' : 'none';
  p.ui.ammoEl.innerHTML = `TÜFEK <b>${p.ammo}</b> / ${p.reserve}${p.reloading > 0 ? ' · dolduruluyor…' : ''}` +
    (p.onFoot && document.pointerLockElement !== game.renderer.domElement ? '<br><small>bakmak için tıkla</small>' : '');

  // scope: after holding aim briefly, switch to first person
  p.aimTime = p.aiming && p.onFoot ? (p.aimTime || 0) + dt : 0;
  p.scoped = p.aimTime > 0.3 && p.reloading <= 0;
  p.model.visible = p.onFoot && !p.scoped && p.downed <= 0 ? true : p.onFoot && p.downed > 0;
  p.ui.scope.style.display = p.scoped ? 'block' : 'none';
  p.ui.cross.style.visibility = p.scoped ? 'hidden' : 'visible';

  // head torch on at dusk/night while on foot
  const day = game.weather?.daylight ?? 1;
  p.torch.intensity = p.onFoot && day < 0.45 ? 30 * (1 - day) : 0;
  if (p.torch.intensity > 0) {
    const cam = game.camera;
    cam.getWorldDirection(_v);
    p.torchTarget.position.copy(cam.position).addScaledVector(_v, 20);
  }

  if (!p.onFoot || p.downed > 0) return;

  // movement relative to camera yaw
  const f = (inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0);
  const s = (inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0);
  p.running = inp.down('ShiftLeft') && f > 0 && !p.aiming;
  const speed = (p.aiming ? WALK * 0.5 : p.running ? RUN : WALK) * (p.coldSlow ?? 1);
  _d.set(0, 0, 0);
  if (f || s) {
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    _d.set(-sin * f + cos * s, 0, -cos * f - sin * s).normalize().multiplyScalar(speed * dt);
  }
  p.moving = _d.lengthSq() > 0;
  if (p.moving) {
    const nx = p.position.x + _d.x, nz = p.position.z + _d.z;
    const climb = w.heightAt(nx, nz) - p.position.y;
    if (climb < speed * dt * 1.6) { p.position.x = nx; p.position.z = nz; }   // too steep: blocked
    // trees, rocks, cabins
    for (const t of w.collidersNear(p.position.x, p.position.z)) {
      const dx = p.position.x - t.x, dz = p.position.z - t.z, d = Math.hypot(dx, dz), min = t.r + 0.35;
      if (d < min && d > 1e-4) { p.position.x += dx / d * (min - d); p.position.z += dz / d * (min - d); }
    }
    // the truck is solid too
    const vb = game.vehicle.body.position;
    const dx = p.position.x - vb.x, dz = p.position.z - vb.z, d = Math.hypot(dx, dz);
    if (d < 2.2 && d > 1e-4) { p.position.x += dx / d * (2.2 - d); p.position.z += dz / d * (2.2 - d); }
  }
  const half = w.size / 2 - 6;
  p.position.x = THREE.MathUtils.clamp(p.position.x, -half, half);
  p.position.z = THREE.MathUtils.clamp(p.position.z, -half, half);
  p.position.y += (w.heightAt(p.position.x, p.position.z) - p.position.y) * Math.min(1, dt * 15);

  // animation: face the look direction when aiming, else the move direction
  const m = p.model;
  const targetYaw = p.aiming || !p.moving ? p.yaw : Math.atan2(-_d.x, -_d.z);
  let dy = targetYaw - m.rotation.y;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  m.rotation.y += dy * Math.min(1, dt * 10);
  const rate = p.running ? 11 : 7.5;
  if (p.moving) p.walkPhase += dt * rate; else p.walkPhase *= 1 - Math.min(1, dt * 8);
  const sw = Math.sin(p.walkPhase) * (p.moving ? (p.running ? 0.9 : 0.55) : 0);
  const u = m.userData;
  u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
  // The rifle belongs to the chest rig; articulated forearms meet the stock and foregrip.
  // Keep a low-ready pose while walking and bring it tight to the shoulder when aiming.
  u.armL.rotation.x = (p.aiming ? 1.32 : 1.12) - sw * 0.12;
  u.armR.rotation.x = (p.aiming ? 1.34 : 1.08) + sw * 0.12;
  u.armL.rotation.z = -0.22;
  u.armR.rotation.z = 0.22;
  u.armL.userData.elbow.rotation.x = p.aiming ? -0.48 : -0.32;
  u.armR.userData.elbow.rotation.x = p.aiming ? -0.52 : -0.38;
  u.rifle.rotation.x = p.aiming ? p.pitch : 0.08;
  u.rifle.position.set(0, 0.14, -0.24);
  u.torso.position.y = 1.15 + Math.abs(Math.sin(p.walkPhase)) * (p.moving ? 0.05 : 0);
  if (p.moving) {
    p.stepAcc += dt * rate / Math.PI;
    if (p.stepAcc >= 1) { p.stepAcc -= 1; game.events.emit('step', { running: p.running, pos: p.position.clone() }); }
  }
}

// --- model: chunky low-poly hunter in a red-orange parka ---
function buildHunter() {
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.85, ...o });
  const parka = M('#d96a2b'), pants = M('#3b4250'), skin = M('#e0b08c'), boots = M('#2b2420'), hat = M('#2f5a8a'), fur = M('#e9e2d4'), pack = M('#5b6b4a');
  const box = (w, h, d, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.castShadow = true; return m; };

  const torso = new THREE.Group(); torso.position.y = 1.15; g.add(torso);
  const cap = (r, len, mat, segs = 6) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, segs), mat); m.castShadow = true; return m; };
  const body = cap(0.3, 0.32, parka, 7); body.scale.set(1.05, 1, 0.72); torso.add(body);
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.35, 0.12, 8), M('#b8551f')); hem.position.y = -0.38; hem.scale.z = 0.75; torso.add(hem);
  const zip = box(0.03, 0.6, 0.02, M('#2a2a2a')); zip.position.set(0, 0, -0.225); torso.add(zip);
  const hood = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.08, 5, 10), fur); hood.rotation.x = Math.PI / 2; hood.position.y = 0.42; hood.castShadow = true; torso.add(hood);
  const bp = box(0.46, 0.55, 0.24, pack); bp.position.set(0, 0.04, 0.32); torso.add(bp);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 6), M('#8a6a44')); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.36, 0.34); roll.castShadow = true; torso.add(roll);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), skin); head.position.y = 0.62; head.scale.set(1, 1.1, 1); head.castShadow = true; torso.add(head);
  const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.215, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), hat); beanie.position.y = 0.68; torso.add(beanie);
  const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), fur); pom.position.y = 0.9; torso.add(pom);
  // simple face: two dark eyes, no expression
  for (const x of [-0.07, 0.07]) { const e = box(0.04, 0.04, 0.02, M('#222')); e.position.set(x, 0.64, -0.19); torso.add(e); }

  const limb = (w, h, mat, foot) => {
    const pivot = new THREE.Group();
    const m = cap(w / 2, h - w, mat); m.position.y = -h / 2; pivot.add(m);
    if (foot) { const b = box(w * 1.05, 0.14, w * 1.55, boots); b.position.set(0, -h + 0.02, -0.06); pivot.add(b); }
    else { const mit = new THREE.Mesh(new THREE.IcosahedronGeometry(w * 0.55, 0), M('#3a3f46')); mit.position.y = -h - 0.02; mit.castShadow = true; pivot.add(mit); }
    return pivot;
  };
  const legL = limb(0.22, 0.8, pants, true); legL.position.set(-0.15, 0.82, 0); g.add(legL);
  const legR = limb(0.22, 0.8, pants, true); legR.position.set(0.15, 0.82, 0); g.add(legR);
  const makeArm = side => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.34, 0.27, -0.015);
    const sleeve = cap(0.085, 0.29, parka, 7); sleeve.position.y = -0.17; upper.add(sleeve);
    const elbow = new THREE.Group(); elbow.position.y = -0.31; upper.add(elbow);
    const forearm = cap(0.078, 0.27, parka, 7); forearm.position.y = -0.16; elbow.add(forearm);
    const mitten = new THREE.Mesh(new THREE.IcosahedronGeometry(0.095, 0), M('#323a43'));
    mitten.position.set(0, -0.31, -0.015); mitten.castShadow = true; elbow.add(mitten);
    upper.userData.elbow = elbow;
    torso.add(upper);
    return upper;
  };
  const armL = makeArm(-1), armR = makeArm(1);

  const rifle = new THREE.Group();
  const wood = M('#6b4528'), steel = M('#3a3d42', { metalness: 0.6, roughness: 0.4 });
  const stock = box(0.07, 0.14, 0.55, wood); stock.position.z = 0.2; rifle.add(stock);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), steel); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.04, -0.45); rifle.add(barrel);
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 6), steel); scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.12, -0.1); rifle.add(scope);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.04, -0.9); rifle.add(muzzle);
  rifle.position.set(0, 0.14, -0.24);
  rifle.rotation.x = 0.08;
  torso.add(rifle);

  g.userData = { torso, legL, legR, armL, armR, rifle, muzzle };
  return g;
}
