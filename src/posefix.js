import * as THREE from 'three';

// Procedural corrections on top of an animated skeleton (aim bend, hands on the gun).
// The animation clips update only 8-12 times a second and the mixer skips values that did not change,
// so a correction multiplied into a bone every frame piles up and the body starts to spin.
// PoseLayer keeps the clean animated pose: every frame starts from it, corrections never accumulate.
export class PoseLayer {
  constructor(bones) { this.bones = bones.filter(Boolean); this.clean = this.bones.map(b => b.quaternion.clone()); }
  // advance runs the animation clips (or nothing, when the pose is held this frame)
  begin(advance) {
    this.bones.forEach((b, i) => b.quaternion.copy(this.clean[i]));
    advance?.();
    this.bones.forEach((b, i) => this.clean[i].copy(b.quaternion));
  }
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
const from = new THREE.Vector3(), to = new THREE.Vector3(), swing = new THREE.Quaternion(), g = new THREE.Quaternion(), pg = new THREE.Quaternion();

// turn a bone in world space so that direction `u` becomes direction `v`
function swingBone(bone, u, v) {
  swing.setFromUnitVectors(from.copy(u).normalize(), to.copy(v).normalize());
  bone.getWorldQuaternion(g).premultiply(swing);
  bone.parent.getWorldQuaternion(pg).invert();
  bone.quaternion.copy(pg.multiply(g));
  bone.updateWorldMatrix(false, true);
}

// Two-bone reach: hand to `target`, elbow on the side of `pole`. The elbow is placed first with the law
// of cosines, then both bones swing towards it, so the result does not depend on the starting pose.
export function reach(upper, fore, hand, target, pole) {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(a); fore.getWorldPosition(b); hand.getWorldPosition(c);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  n.subVectors(target, a);
  const d = THREE.MathUtils.clamp(n.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.002);
  n.normalize();
  p.subVectors(pole, a); p.addScaledVector(n, -p.dot(n));
  if (p.lengthSq() < 1e-8) p.set(0, -1, 0).addScaledVector(n, n.y);
  p.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  e.copy(a).addScaledVector(n, x).addScaledVector(p, y);
  swingBone(upper, b.sub(a), n.copy(e).sub(a));
  fore.getWorldPosition(b); hand.getWorldPosition(c);
  swingBone(fore, c.sub(b), n.copy(target).sub(b));
}
