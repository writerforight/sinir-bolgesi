import * as THREE from 'three';
import { loadLibrary, makeCharacter, addProps, PALETTES } from './charanim.js';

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
    fps: false,                    // V: first-person view with the rifle in hand
    breath: 0, lean: 0, kick: 0, flinch: 0, reloadT: 0, lookDX: 0, lookDY: 0,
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
  p.vy = 0; p.grounded = true; p.airT = 0;
  // swap the blocky placeholder for the rigged, animated character once it has loaded
  loadLibrary().then(lib => {
    const ch = makeCharacter(lib, PALETTES.hunter);
    addProps(ch, 'hunter');
    for (const c of [...model.children]) if (!c.isLight) c.visible = false;
    model.add(ch.root);
    // the third-person weapon now lives in the right hand
    const rig = model.userData.rifle;
    rig.visible = true;
    ch.bones.handR.add(rig);
    rig.position.set(0.02, 0.09, 0.04); rig.rotation.set(Math.PI / 2, 0, Math.PI);
    p.rig = ch;
    const A = ch.animator;
    A.setBase('Idle_Loop');
    game.events.on('shot', e => { if (!e.npc && !e.quiet && p.onFoot) A.play('Pistol_Shoot', { speed: 1.4 }); });
    game.events.on('reload', e => { if (e.stage === 'out' && p.onFoot) A.play('Pistol_Reload', { speed: 3.0 / Math.max(1, (p.reloadTotal || 1.8)) * 0.9 }); });
    game.events.on('melee', () => { if (p.onFoot) A.play('Sword_Attack', { speed: 1.6 }); });
    game.events.on('playerHurt', () => { if (p.onFoot) A.play('Hit_Chest', { speed: 1.3 }); });
    game.events.on('pickup', () => { if (p.onFoot) A.play('Interact', { speed: 1.5 }); });
  });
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

  // first-person viewmodel: rifle + mittens, parented to the camera
  scene.add(game.camera);
  const vm = buildViewmodel();
  vm.visible = false;
  game.camera.add(vm);
  p.vm = vm;
  game.events.on('playerHurt', () => { p.flinch = 1; });

  const canvas = game.renderer.domElement;
  addEventListener('keydown', e => {
    if (!game.started) return;
    if (e.code === 'KeyF') toggleVehicle(game);
    if (e.code === 'KeyR' && p.onFoot) reload(p, game);
    if (e.code === 'Space' && p.onFoot && p.grounded && !p.downed) { p.vy = 5.2; p.grounded = false; p.airT = 0; p.jumpStart = true; }
    if (e.code === 'KeyV' && !p.onFoot) game.cabin?.toggle(game);
    else if (e.code === 'KeyV') { p.fps = !p.fps; game.survival?.toast?.(p.fps ? 'Birinci şahıs (V)' : 'Üçüncü şahıs (V)'); }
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
    p.lookDX += e.movementX; p.lookDY += e.movementY;   // feeds the weapon sway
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
    if (!p.cockpit) quietUnlock(window.game);
    game.events.emit('enterVehicle', {});
  }
}

const RELOAD_TIME = 1.8;
function reload(p, game) {
  if (game?.weapons) return game.weapons.reload();
  if (p.reloading > 0 || p.ammo === MAG || p.reserve <= 0) return;
  p.reloading = RELOAD_TIME;
  p.reloadStage = 0;
  game?.events.emit('reload', { stage: 'out' });
}

function fire(game) {
  if (game.weapons) return game.weapons.fire();
  const p = game.player;
  if (p.cooldown > 0 || p.reloading > 0) return;
  if (p.ammo <= 0) { reload(p, game); return; }
  p.ammo--; p.cooldown = 0.9; p.recoil = 1; p.kick = 1;
  setTimeout(() => game.events.emit('reload', { stage: 'bolt' }), 450);   // bolt cycle after the shot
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
  for (const t of [...(game.wildlife?.targets || []), ...(game.zombies?.targets || [])]) {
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
  const src = p.fps && p.vm?.visible ? p.vm.userData.muzzle : p.model.userData.muzzle;
  return src.getWorldPosition(new THREE.Vector3());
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
    if (game.weapons) { if (p.reloading <= 0) p.reloading = 0; }
    else if (p.reloadStage === 0 && p.reloading < RELOAD_TIME * 0.45) { p.reloadStage = 1; game.events.emit('reload', { stage: 'in' }); }
    if (!game.weapons && p.reloadStage === 1 && p.reloading < RELOAD_TIME * 0.15) { p.reloadStage = 2; game.events.emit('reload', { stage: 'bolt' }); }
    if (!game.weapons && p.reloading <= 0) { const n = Math.min(MAG - p.ammo, p.reserve); p.ammo += n; p.reserve -= n; p.reloading = 0; }
  }

  // health: slow regen, hurt overlay, black-out and wake up in the truck
  p.hurtFlash = Math.max(0, p.hurtFlash - dt * 1.5);
  if (p.downed > 0) {
    p.downed -= dt;
    if (p.downed <= 0) {
      p.health = 60; p.onFoot = false; p.aiming = false; p.model.visible = false;
      game.focus = game.vehicle.body;
      quietUnlock(window.game);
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
  const wdef = game.weapons?.def;
  const hasScope = !wdef || !!wdef.scope;
  p.scoped = p.fps && hasScope && p.aimTime > 0.3 && p.reloading <= 0;   // scope only in first person
  // weapons without a scope aim down the iron sights: first person while the right button is held
  p.ironsight = false;                          // third person keeps an over-the-shoulder aim (no forced FPS)
  p.fpsView = p.fps || p.ironsight;
  p.model.visible = p.onFoot && (p.downed > 0 || (!p.scoped && !p.fpsView));
  p.vm.visible = p.onFoot && p.fpsView && !p.scoped && p.downed <= 0;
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

  if (p.downed > 0 && !p.rig) {                // collapse into the snow
    p.model.rotation.x += (-1.45 - p.model.rotation.x) * Math.min(1, dt * 4);
    p.model.position.y = w.heightAt(p.position.x, p.position.z) + 0.25;
  } else if (p.model.rotation.x !== 0) p.model.rotation.x = 0;
  if (!p.onFoot || p.downed > 0) return;

  // movement relative to camera yaw
  const lock = 1;                               // never lock movement (trade window stays usable while walking)
  const f = ((inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0)) * lock;
  const s = ((inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0)) * lock;
  p.running = inp.down('ShiftLeft') && f > 0 && !p.aiming;
  const speed = (p.aiming ? WALK * 0.5 : p.running ? RUN : WALK) ;   // no cold/deep-snow slowdowns: the player never gets stuck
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
  p.moveDir = _d.clone();
  const half = w.size / 2 - 6;
  p.position.x = THREE.MathUtils.clamp(p.position.x, -half, half);
  p.position.z = THREE.MathUtils.clamp(p.position.z, -half, half);
  const ground = w.heightAt(p.position.x, p.position.z);
  if (!p.grounded) {                                  // jumping / falling
    p.airT += dt; p.vy -= 13 * dt; p.position.y += p.vy * dt;
    if (p.position.y <= ground && p.vy < 0) { p.position.y = ground; p.grounded = true; p.landT = 0.35; p.vy = 0; game.events.emit('land', { strength: 0.15, pos: p.position.clone(), foot: true }); }
  } else if (ground < p.position.y - 0.6) { p.grounded = false; p.vy = 0; p.airT = 0.2; }   // walked off a ledge
  else p.position.y += (ground - p.position.y) * Math.min(1, dt * 15);
  p.landT = Math.max(0, (p.landT || 0) - dt);

  const adt = game.anim ? game.anim.gate(p, dt) : dt;   // stepped poses in the stop-motion styles
  if (p.rig) animateRig(p, game, dt, adt);
  else if (adt) animateBody(p, adt);
  animateViewmodel(p, game, dt);
  if (p.moving) {
    p.stepAcc += dt * (p.running ? 11 : 7.5) / Math.PI;
    if (p.stepAcc >= 1) { p.stepAcc -= 1; game.events.emit('step', { running: p.running, pos: p.position.clone() }); }
  }
}

// --- rigged character: locomotion + weapon layers + aim pitch through the spine ---
const _ax = new THREE.Vector3(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const _aim = new THREE.Vector3(), _zero = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _lm = new THREE.Matrix4();
function animateRig(p, game, dt, adt) {
  const A = p.rig.animator, m = p.model, d = p.moveDir || _d;
  // facing: look direction when aiming / first person, otherwise where we walk
  const targetYaw = p.aiming || p.fpsView || !p.moving ? p.yaw : Math.atan2(-d.x, -d.z);
  let dy = targetYaw - m.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  // aiming: the body locks to the camera at once (no lagging swivel); otherwise turn smoothly
  if (p.aiming || p.fpsView) m.rotation.y = targetYaw;
  else m.rotation.y += dy * Math.min(1, dt * 9);
  const speed = p.moving ? (p.running ? 6.4 : 3.2) : 0;
  const def = game.weapons?.def, armed = def && !def.melee, axe = def?.melee;
  // full-body / legs
  if (p.downed > 0) A.setBase('Death01', { fade: 0.25 });
  else if (!p.grounded) A.setBase(p.airT < 0.25 && p.vy > 0 ? 'Jump_Start' : 'Jump_Loop', { fade: 0.12 });
  else if (p.landT > 0) A.setBase('Jump_Land', { fade: 0.08 });
  else if (speed > 5) A.setBase('Sprint_Loop', { speed: 1.0, upperFromBase: !p.aiming });
  else if (speed > 0) A.setBase(p.aiming ? 'Walk_Loop' : 'Jog_Fwd_Loop', { speed: p.aiming ? 0.8 : 0.85, upperFromBase: false });
  else A.setBase('Idle_Loop', { upperFromBase: !armed && !axe });
  // upper body: weapon pose (unless sprinting freely or in the air)
  const free = (speed > 5 && !p.aiming) || !p.grounded || p.downed > 0;
  A.setUpper(free ? null : armed ? (p.aiming ? 'Pistol_Aim_Neutral' : 'Pistol_Idle_Loop') : axe ? 'Sword_Idle' : (speed > 0 ? null : null));
  if (adt) A.update(adt);
  // bend the spine with the look pitch while holding a weapon (after the clips have posed it)
  if (!free && armed) {
    const chest = p.rig.bones.chest;
    _ax.set(1, 0, 0).applyQuaternion(m.quaternion);                // character's right
    chest.parent.getWorldQuaternion(_pq).invert();
    _ax.applyQuaternion(_pq).normalize();
    chest.quaternion.premultiply(_q.setFromAxisAngle(_ax, -THREE.MathUtils.clamp(p.pitch, -0.6, 0.6) * 0.6));
  }
  // the weapon follows the aim, not the hand's animated angle: point it at the crosshair when aiming,
  // or along the body in a low-ready angle otherwise. Long guns are shouldered while aiming (see shoulderGun).
  const gun = m.userData.rifle, handR = p.rig.bones.handR;
  const long = armed && game.weapons?.current !== 'pistol';
  if (gun && !free && p.aiming && long) shoulderGun(p, game, gun);
  else if (gun && !free) {
    if (gun.parent !== handR) handR.add(gun);
    m.updateMatrixWorld(true);
    if (p.aiming) game.camera.getWorldDirection(_aim);
    else _aim.set(-Math.sin(m.rotation.y), -0.45, -Math.cos(m.rotation.y)).normalize();
    _lm.lookAt(_zero, _aim, _up);                       // -Z along the aim, scope up
    _q.setFromRotationMatrix(_lm);
    gun.parent.getWorldQuaternion(_pq).invert();
    gun.quaternion.copy(_pq.multiply(_q));
    gun.position.set(0.02, 0.08, 0.03);
  } else if (gun && free) {
    if (gun.parent !== handR) handR.add(gun);
    gun.position.set(0.02, 0.09, 0.04); gun.rotation.set(Math.PI / 2, 0, Math.PI);
  }
}

// Shouldered long gun: butt in the right shoulder pocket, barrel along the crosshair,
// right hand on the grip and left hand on the fore-end (two-bone IK on top of the animated pose).
const _s = new THREE.Vector3(), _cc = new THREE.Vector3(), _go = new THREE.Vector3(), _gp = new THREE.Vector3();
const _grip = new THREE.Vector3(), _fore = new THREE.Vector3(), _poleR = new THREE.Vector3(), _poleL = new THREE.Vector3(), _rt = new THREE.Vector3();
const _wq = new THREE.Quaternion();
const GUN_BOX = { zmin: -0.5, zmax: 0.4, ymin: -0.12, ymax: 0.08 };
function shoulderGun(p, game, gun) {
  const m = p.model, R = p.rig;
  if (!R.byName) { R.byName = {}; R.root.traverse(o => { if (o.isBone) R.byName[o.name] = o; }); }
  const B = R.byName, upR = B['DEF-upper_armR'], foR = B['DEF-forearmR'], haR = B['DEF-handR'], upL = B['DEF-upper_armL'], foL = B['DEF-forearmL'], haL = B['DEF-handL'];
  if (!upR || !upL) return;
  m.updateMatrixWorld(true);
  const box = gun.children[0]?.userData.box || GUN_BOX;
  game.camera.getWorldDirection(_aim);
  _lm.lookAt(_zero, _aim, _up); _q.setFromRotationMatrix(_lm);           // gun world rotation: -Z along the aim
  // shoulder pocket: a little in from the shoulder joint towards the chest, slightly forward and down
  upR.getWorldPosition(_s); R.bones.chest.getWorldPosition(_cc);
  _cc.y = _s.y;
  _s.lerp(_cc, 0.3).addScaledVector(_aim, 0.04); _s.y -= 0.03;
  // place the gun so its butt (local +z end) sits in the pocket
  _go.set(0, (box.ymin + box.ymax) * 0.5, box.zmax).applyQuaternion(_q);
  _gp.copy(_s).sub(_go);
  if (gun.parent !== m) m.add(gun);
  m.getWorldQuaternion(_wq).invert();
  gun.quaternion.copy(_wq).multiply(_q);
  gun.position.copy(m.worldToLocal(_gp));
  gun.updateMatrixWorld(true);
  // hand targets on the gun, elbows down and out
  _grip.set(0, box.ymin * 0.55, box.zmax * 0.35); gun.localToWorld(_grip);
  _fore.set(0, box.ymin * 0.45, box.zmin * 0.42); gun.localToWorld(_fore);
  _rt.set(1, 0, 0).applyQuaternion(m.getWorldQuaternion(_wq));             // character's right
  _poleR.copy(_s).addScaledVector(_rt, 0.35); _poleR.y -= 0.6;
  upL.getWorldPosition(_poleL).addScaledVector(_rt, -0.35); _poleL.y -= 0.6;
  ik2(upR, foR, haR, _grip, _poleR);
  ik2(upL, foL, haL, _fore, _poleL);
}

// analytic two-bone IK (upper arm, forearm, hand) towards target, bending in the plane of the pole point
const _ia = new THREE.Vector3(), _ib = new THREE.Vector3(), _ic = new THREE.Vector3(), _iac = new THREE.Vector3(), _iab = new THREE.Vector3();
const _iba = new THREE.Vector3(), _ibc = new THREE.Vector3(), _iat = new THREE.Vector3(), _ipd = new THREE.Vector3(), _ax0 = new THREE.Vector3(), _ax1 = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const acosC = x => Math.acos(Math.max(-1, Math.min(1, x)));
function ik2(a, b, c, t, pole) {
  a.updateWorldMatrix(true, true);
  a.getWorldPosition(_ia); b.getWorldPosition(_ib); c.getWorldPosition(_ic);
  const lab = _ia.distanceTo(_ib), lcb = _ib.distanceTo(_ic);
  const lat = Math.max(0.01, Math.min(lab + lcb - 0.005, _ia.distanceTo(t)));
  _iac.subVectors(_ic, _ia).normalize(); _iab.subVectors(_ib, _ia).normalize();
  _iba.subVectors(_ia, _ib).normalize(); _ibc.subVectors(_ic, _ib).normalize(); _iat.subVectors(t, _ia).normalize();
  const ac_ab0 = acosC(_iac.dot(_iab)), ba_bc0 = acosC(_iba.dot(_ibc)), ac_at0 = acosC(_iac.dot(_iat));
  const ac_ab1 = acosC((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat)), ba_bc1 = acosC((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb));
  _ipd.subVectors(pole, _ia);
  _ax0.crossVectors(_iac, _ipd).normalize();
  _ax1.crossVectors(_iac, _iat); if (_ax1.lengthSq() < 1e-10) _ax1.copy(_ax0); _ax1.normalize();
  a.getWorldQuaternion(_qa); b.getWorldQuaternion(_qb);
  const rot = (bone, gq, axis, ang) => {           // apply a world-space rotation to a bone: local = local * inv(g) * r * g
    _qr.setFromAxisAngle(axis, ang);
    _qi.copy(gq).invert().multiply(_qr).multiply(gq);
    bone.quaternion.multiply(_qi);
  };
  rot(a, _qa, _ax0, ac_ab1 - ac_ab0);
  rot(b, _qb, _ax0, ba_bc1 - ba_bc0);
  rot(a, _qa, _ax1, ac_at0);
  a.updateWorldMatrix(false, true);
}

// --- third-person body animation: breathing, gait, lean, recoil, reload, flinch ---
function animateBody(p, dt) {
  const m = p.model, u = m.userData, d = p.moveDir || _d;
  const targetYaw = p.aiming || p.fps || !p.moving ? p.yaw : Math.atan2(-d.x, -d.z);
  let dy = targetYaw - m.rotation.y;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  m.rotation.y += dy * Math.min(1, dt * 10);
  const rate = p.running ? 11 : 7.5;
  if (p.moving) p.walkPhase += dt * rate; else p.walkPhase *= 1 - Math.min(1, dt * 8);
  const amp = p.moving ? (p.running ? 0.9 : 0.55) : 0;
  const sw = Math.sin(p.walkPhase) * amp;
  p.breath += dt * (p.running ? 4.5 : 1.6);
  p.kick = Math.max(0, p.kick - dt * 5);
  p.flinch = Math.max(0, p.flinch - dt * 3);
  // lean into turns and forward when running
  p.lean += ((p.running ? 0.22 : p.moving ? 0.08 : 0) - p.lean) * Math.min(1, dt * 6);
  const turnLean = THREE.MathUtils.clamp(-dy * 0.6, -0.25, 0.25);

  // legs with a knee-like lift: the back-swinging leg stays straight, the forward one lifts
  u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
  u.legL.position.y = 0.82 + Math.max(0, Math.sin(p.walkPhase)) * amp * 0.08;
  u.legR.position.y = 0.82 + Math.max(0, -Math.sin(p.walkPhase)) * amp * 0.08;

  // torso: bob, breathing, lean, recoil kick, flinch
  const bob = Math.abs(Math.sin(p.walkPhase)) * (p.moving ? (p.running ? 0.09 : 0.05) : 0);
  u.torso.position.y = 1.15 + bob + Math.sin(p.breath) * 0.012;
  u.torso.scale.set(1 + Math.sin(p.breath) * 0.012, 1, 1 + Math.sin(p.breath) * 0.02);
  u.torso.rotation.x = -p.lean + p.kick * 0.18 + p.flinch * 0.25 * Math.sin(p.flinch * 20);
  u.torso.rotation.z = turnLean * (p.moving ? 1 : 0.3) + Math.sin(p.walkPhase) * amp * 0.05;
  u.torso.rotation.y = -Math.sin(p.walkPhase) * amp * 0.12;

  // arms + rifle: low ready / shouldered aim / reload (left hand drops to the belt pouch)
  const rl = p.reloading > 0 ? Math.sin((1 - p.reloading / (p.reloadTotal || RELOAD_TIME)) * Math.PI) : 0;
  u.armL.rotation.x = (p.aiming ? 1.32 : 1.12) - sw * 0.12 - rl * 1.0;
  u.armR.rotation.x = (p.aiming ? 1.34 : 1.08) + sw * 0.12 - p.kick * 0.25;
  u.armL.rotation.z = -0.22 - rl * 0.25;
  u.armR.rotation.z = 0.22;
  u.armL.userData.elbow.rotation.x = (p.aiming ? -0.48 : -0.32) - rl * 0.6;
  u.armR.userData.elbow.rotation.x = p.aiming ? -0.52 : -0.38;
  u.rifle.rotation.x = (p.aiming ? p.pitch : 0.08) - p.kick * 0.2 + rl * 0.35;
  u.rifle.rotation.z = rl * 0.5;
  u.rifle.position.set(0, 0.14 - rl * 0.06, -0.24 + p.kick * 0.06);
}

// --- first-person viewmodel: bob, sway, recoil, aim, reload ---
const swayV = new THREE.Vector2();
function animateViewmodel(p, game, dt) {
  const vm = p.vm;
  // decay mouse input into a lagging sway
  swayV.x += (THREE.MathUtils.clamp(-p.lookDX * 0.0009, -0.06, 0.06) - swayV.x) * Math.min(1, dt * 8);
  swayV.y += (THREE.MathUtils.clamp(p.lookDY * 0.0009, -0.06, 0.06) - swayV.y) * Math.min(1, dt * 8);
  p.lookDX = 0; p.lookDY = 0;
  if (!vm.visible) return;
  const ads = p.aiming ? 1 : 0;
  vm.userData.ads = (vm.userData.ads || 0) + (ads - (vm.userData.ads || 0)) * Math.min(1, dt * 10);
  const a = vm.userData.ads;
  const amp = p.moving ? (p.running ? 1 : 0.5) : 0;
  const bobX = Math.sin(p.walkPhase * 0.5) * 0.025 * amp * (1 - a * 0.8);
  const bobY = -Math.abs(Math.cos(p.walkPhase * 0.5)) * 0.02 * amp * (1 - a * 0.8) + Math.sin(p.breath) * 0.003;
  const rl = p.reloading > 0 ? Math.sin((1 - p.reloading / (p.reloadTotal || RELOAD_TIME)) * Math.PI) : 0;
  // hip position (right, low) → aim position (centred under the eye)
  vm.position.set(
    THREE.MathUtils.lerp(0.22, 0, a) + bobX + swayV.x,
    THREE.MathUtils.lerp(-0.24, -(vm.userData.sightHeight ?? 0.105), a) + bobY + swayV.y - rl * 0.12 + (p.running ? -0.04 : 0),
    THREE.MathUtils.lerp(-0.42, -(0.26 + (vm.userData.sightZ ?? 0.04)), a) + p.kick * 0.09);   // rear sight ~26 cm ahead of the eye
  vm.rotation.set(p.kick * 0.22 + rl * 0.5 + swayV.y * 2, swayV.x * 2 + (p.running ? 0.5 : 0), rl * 0.9 + (p.running ? 0.35 : 0));
  // the left mitten leaves the foregrip during the reload
  vm.userData.handL.position.set(-0.06 - rl * 0.1, -0.06 - rl * 0.16, -0.35 + rl * 0.2);
  vm.userData.mag.position.y = -0.07 - rl * 0.12;
  vm.userData.mag.visible = !(p.reloading > RELOAD_TIME * 0.45 && p.reloading < RELOAD_TIME * 0.8);
  // fov: a little wider when running, narrower when aiming (the scope takes over after a moment)
  const cam = game.camera, fov = a > 0.5 ? 48 : p.running ? 78 : 72;
  if (!p.scoped && Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 10); cam.updateProjectionMatrix(); }
}

function buildViewmodel() {
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.8, ...o });
  const wood = M('#6b4528'), steel = M('#33363b', { metalness: 0.6, roughness: 0.35 }), mitt = M('#323a43'), sleeve = M('#d96a2b');
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
  add(new THREE.BoxGeometry(0.06, 0.1, 0.42), wood, 0, -0.04, 0.12);                                  // stock
  add(new THREE.BoxGeometry(0.055, 0.07, 0.34), wood, 0, -0.03, -0.25);                               // fore-end
  add(new THREE.CylinderGeometry(0.014, 0.016, 0.62, 8), steel, 0, 0.0, -0.45, Math.PI / 2);         // barrel
  add(new THREE.BoxGeometry(0.06, 0.06, 0.2), steel, 0, 0.01, -0.04);                                 // receiver
  add(new THREE.CylinderGeometry(0.026, 0.026, 0.26, 10), steel, 0, 0.075, -0.06, Math.PI / 2);      // scope tube
  add(new THREE.CylinderGeometry(0.034, 0.03, 0.05, 10), steel, 0, 0.075, -0.2, Math.PI / 2);        // objective bell
  add(new THREE.CylinderGeometry(0.031, 0.028, 0.04, 10), steel, 0, 0.075, 0.08, Math.PI / 2);       // eyepiece
  const bolt = add(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6), steel, 0.045, 0.02, 0.02); bolt.rotation.z = Math.PI / 2;
  add(new THREE.SphereGeometry(0.014, 6, 4), steel, 0.08, 0.02, 0.02);                                // bolt knob
  const mag = add(new THREE.BoxGeometry(0.04, 0.07, 0.08), steel, 0, -0.07, -0.02);
  // right mitten on the grip, sleeve going back to the shoulder
  const handR = add(new THREE.IcosahedronGeometry(0.045, 0), mitt, 0.03, -0.07, 0.07);
  const armR = add(new THREE.CylinderGeometry(0.035, 0.045, 0.35, 7), sleeve, 0.09, -0.15, 0.24, Math.PI / 2 - 0.55); armR.rotation.z = 0.35;
  // left mitten under the fore-end
  const handL = add(new THREE.IcosahedronGeometry(0.045, 0), mitt, -0.06, -0.06, -0.35);
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.45, 7), sleeve); armL.position.set(-0.1, -0.12, 0.2); armL.rotation.set(Math.PI / 2 - 0.55, 0, -0.55); handL.add(armL);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -0.78); g.add(muzzle);
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.renderOrder = 10; } });
  g.userData = { muzzle, mag, handL, handR, armR };
  return g;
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

function quietUnlock(game) {   // release the mouse without opening the pause menu
  if (game) { game._unlockQuiet = true; setTimeout(() => { game._unlockQuiet = false; }, 300); }
  document.exitPointerLock?.();
}
