import * as THREE from 'three';

// Pure maths of the first-person weapon (tested in tools/silah-test.mjs). View space: eye at the
// origin, looking along -z. Gun space: muzzle towards -z, sights on top.

// Pose that puts the rear sight `eye` metres in front of the eye and the front sight exactly behind it,
// so the line rear → front is the line of sight. Works for any model whose two sight points are known.
export function sightPose(rear, front, eye, outPos = new THREE.Vector3(), outQuat = new THREE.Quaternion()) {
  outQuat.setFromUnitVectors(new THREE.Vector3().subVectors(front, rear).normalize(), new THREE.Vector3(0, 0, -1));
  outPos.copy(rear).applyQuaternion(outQuat).negate();
  outPos.z -= eye;
  return { pos: outPos, quat: outQuat };
}

// Damped spring, exact solution of x'' = -w²x - 2zwx' (z < 1): same motion at 20 and at 144 fps.
export class Spring {
  constructor(freq, damp) { this.w = freq * Math.PI * 2; this.z = damp; this.x = 0; this.v = 0; }
  kick(v) { this.v += v; }
  step(dt) {
    const { w, z } = this, wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt);
    const x0 = this.x, k = (this.v + z * w * x0) / wd;
    this.x = e * (x0 * c + k * s);
    this.v = e * ((k * wd - z * w * x0) * c - (x0 * wd + z * w * k) * s);
    return this.x;
  }
}

export const approach = (x, target, rate, dt) => target + (x - target) * Math.exp(-rate * dt);
