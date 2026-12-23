import * as THREE from 'three';

// Chase camera: follows the vehicle, mouse drag orbits, wheel zooms, never dips under the terrain.
let yawOff = 0, pitch = 0.32, dist = 9, dragging = false, lastDrag = -10;
const pos = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3();

let shake = 0, wasInCab = false;
const shakeV = new THREE.Vector3();
export function init(game) {
  game.events.on('impact', e => { shake = Math.min(1, shake + e.strength * 0.9); });
  game.events.on('land', e => { shake = Math.min(1, shake + e.strength * 0.5); });
  game.events.on('shot', () => { shake = Math.min(1, shake + 0.12); });
  const el = game.renderer.domElement;
  el.addEventListener('pointerdown', e => { if (game.player?.onFoot || game.player?.cockpit) return; dragging = true; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointerup', () => { dragging = false; });
  el.addEventListener('pointermove', e => {
    if (!dragging) return;
    yawOff -= e.movementX * 0.005;
    pitch = THREE.MathUtils.clamp(pitch + e.movementY * 0.004, 0.05, 1.2);
    lastDrag = game.time;
  });
  el.addEventListener('wheel', e => { dist = THREE.MathUtils.clamp(dist * (1 + Math.sign(e.deltaY) * 0.1), 5, 28); }, { passive: true });
  const b = game.vehicle.body.position;
  game.camera.position.set(b.x, b.y + 4, b.z + 10);
  pos.copy(game.camera.position);
}

function zoom(cam, fov, rate, dt) {
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * rate)); cam.updateProjectionMatrix(); }
}

const fwd = new THREE.Vector3(), right = new THREE.Vector3(), piv = new THREE.Vector3();
function onFoot(game, dt) {
  const p = game.player, cam = game.camera, world = game.world;
  const pitch = p.pitch - p.recoil * 0.04;
  fwd.set(-Math.sin(p.yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(p.yaw) * Math.cos(pitch));
  right.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
  if (p.scoped) {
    // first person through the scope, with a slow breathing sway
    const sway = 0.0035;
    fwd.set(-Math.sin(p.yaw + Math.sin(game.time * 0.9) * sway) * Math.cos(pitch), -Math.sin(pitch + Math.sin(game.time * 1.3) * sway), -Math.cos(p.yaw + Math.sin(game.time * 0.9) * sway) * Math.cos(pitch));
    pos.copy(p.position).add(tmp.set(0, 1.72, 0)).addScaledVector(fwd, 0.3);
    cam.position.copy(pos);
    cam.lookAt(look.copy(pos).add(fwd));
    zoom(cam, 16, 16, dt);
    return;
  }
  if (p.fpsView ?? p.fps) {
    // first person (also while aiming over iron sights): eye height with a soft head bob; the viewmodel handles its own fov
    const amp = p.moving ? (p.running ? 1 : p.aiming ? 0.15 : 0.5) : 0;
    pos.copy(p.position);
    pos.y += 1.68 + Math.abs(Math.sin(p.walkPhase * 0.5)) * 0.04 * amp - (p.aiming ? 0.02 : 0);
    pos.x += Math.cos(p.yaw) * Math.sin(p.walkPhase * 0.5) * 0.02 * amp;
    pos.z -= Math.sin(p.yaw) * Math.sin(p.walkPhase * 0.5) * 0.02 * amp;
    cam.position.copy(pos);
    cam.lookAt(look.copy(pos).add(fwd));
    // only the world zooms while aiming: the weapon has its own lens (viewmodel.js)
    const melee = game.weapons?.def.melee, hip = (game.settings?.fov ?? 60) + 12;
    zoom(cam, p.aiming && !melee && p.reloading <= 0 ? hip * 0.74 : p.running ? hip + 6 : hip, 10, dt);
    return;
  }
  const back = p.aiming ? 2.1 : 3.6, sh = p.aiming ? 0.85 : 0.7;   // over-the-shoulder aim, Last of Us style
  piv.copy(p.position).add(tmp.set(0, 1.65, 0)).addScaledVector(right, sh);
  tmp.copy(piv).addScaledVector(fwd, -back);
  const minY = world.heightAt(tmp.x, tmp.z) + 0.4;
  if (tmp.y < minY) tmp.y = minY;
  pos.lerp(tmp, 1 - Math.exp(-dt * 18));
  cam.position.copy(pos);
  cam.lookAt(look.copy(piv).addScaledVector(fwd, 20));
  const base = game.settings?.fov ?? 60, fov = p.aiming ? 42 : p.running ? base + 6 : base;
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 10); cam.updateProjectionMatrix(); }
}

export function update(game, dt) {
  if (game.debugCam) return;                 // console/testing: camera placed by hand
  if (!game.started) {
    // title screen: slow orbit around the truck
    const b = game.vehicle.body.position, a = performance.now() * 0.00006;
    game.camera.position.set(b.x + Math.sin(a) * 13, b.y + 3.2, b.z + Math.cos(a) * 13);
    game.camera.lookAt(b.x, b.y + 1, b.z);
    pos.copy(game.camera.position);
    return;
  }
  const inCab = !game.player?.onFoot && game.player?.cockpit && game.cabin;
  if (inCab !== wasInCab) { wasInCab = inCab; game.camera.near = inCab ? 0.05 : 0.1; game.camera.updateProjectionMatrix(); pos.copy(game.camera.position); }
  if (inCab) game.cabin.camera(game, dt);
  else if (game.player?.onFoot) onFoot(game, dt); else onVehicle(game, dt);
  // short, decaying screen shake
  if (shake > 0.001) {
    const t = game.time * 45;
    shakeV.set(Math.sin(t * 1.3), Math.sin(t * 1.7 + 1), Math.sin(t * 1.1 + 2)).multiplyScalar(shake * shake * (inCab ? 0.05 : 0.35));
    game.camera.position.add(shakeV);
    shake *= Math.exp(-dt * 5);
  }
}

function onVehicle(game, dt) {
  const v = game.vehicle, cam = game.camera, world = game.world;
  // relax the orbit back behind the car after the player lets go
  if (!dragging && game.time - lastDrag > 1.5 && Math.abs(v.speed) > 3) yawOff *= 1 - Math.min(1, dt * 1.2);
  const carYaw = new THREE.Euler().setFromQuaternion(v.body.quaternion, 'YXZ').y;
  const yaw = carYaw + yawOff;
  const d = dist + Math.min(4, Math.abs(v.speed) * 0.12);
  tmp.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d + 1.2, Math.cos(yaw) * Math.cos(pitch) * d).add(v.body.position);
  const minY = world.heightAt(tmp.x, tmp.z) + 1.2;
  if (tmp.y < minY) tmp.y = minY;
  pos.lerp(tmp, 1 - Math.exp(-dt * 6));
  cam.position.copy(pos);
  look.copy(v.body.position).add(tmp.set(0, 1.3, 0));
  look.addScaledVector(v.velocity, 0.12);
  cam.lookAt(look);
  const fov = (game.settings?.fov ?? 60) + Math.min(14, Math.abs(v.speed) * 0.4);
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
}
