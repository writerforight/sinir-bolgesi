// Pure maths of aiming, recoil and arm posing: node --experimental-default-type=module tools/silah-test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
const map = /["']three["']\s*:\s*["']([^"']+)/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))?.[1];
if (map && !/^https?:/.test(map)) registerHooks({ resolve: (s, c, n) => n(s === 'three' ? new URL('../' + map.replace(/^\.?\//, ''), import.meta.url).href : s, c) });
const THREE = await import('three');
const { sightPose, Spring, approach } = await import('../src/viewpose.js');
const { PoseLayer, reach } = await import('../src/posefix.js');
const V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = () => Math.random() * 2 - 1;
const T = {
  'gez ve arpacık her silah için tam ekran ortasında (1000 rastgele silah)'() {
    for (let i = 0; i < 1000; i++) {
      const rear = V(rnd() * .05, .05 + rnd() * .05, .1 + rnd() * .1), front = V(rear.x + rnd() * .02, rear.y + rnd() * .03, rear.z - .1 - Math.random() * .4), eye = .05 + Math.random() * .3;
      const { pos, quat } = sightPose(rear, front, eye), r = rear.clone().applyQuaternion(quat).add(pos), f = front.clone().applyQuaternion(quat).add(pos);
      assert(Math.hypot(r.x, r.y) < 1e-9 && Math.hypot(f.x, f.y) < 1e-9 && Math.abs(r.z + eye) < 1e-9 && f.z < r.z);
    }
  },
  'geri tepme 20, 60 ve 144 karede aynı'() {
    const at = fps => { const s = new Spring(3.6, .62); s.kick(1); for (let i = 0; i < fps / 4; i++) s.step(1 / fps); return s.x; };
    assert(Math.abs(at(20) - at(60)) < 1e-9 && Math.abs(at(60) - at(144)) < 1e-9);
    const s = new Spring(3.6, .62); s.kick(5); for (let i = 0; i < 300; i++) s.step(1 / 60); assert(Math.abs(s.x) < 1e-4);
    assert(Math.abs(approach(approach(0, 1, 9, .1), 1, 9, .1) - approach(0, 1, 9, .2)) < 1e-12);
  },
  'gövde düzeltmesi 10000 karede birikmez (eski dönme hatası)'() {
    const b = new THREE.Bone(), L = new PoseLayer([b]), q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), .05), old = new THREE.Bone(); let worst = 0, spun = 0;
    for (let i = 0; i < 10000; i++) {
      L.begin(i % 5 ? null : () => {});                    // the mixer often leaves a bone untouched
      b.quaternion.premultiply(q); old.quaternion.premultiply(q); worst = Math.max(worst, b.quaternion.angleTo(new THREE.Quaternion())); spun = Math.max(spun, old.quaternion.angleTo(new THREE.Quaternion()));
    }
    assert(worst < .0501, 'sapma ' + worst); assert(spun > 3, 'eski yöntem de dönmeliydi');
  },
  'el hedefe ulaşır, dirsek doğru yanda, başlangıç pozundan bağımsız'() {
    for (let i = 0; i < 500; i++) {
      const root = new THREE.Group(), u = new THREE.Bone(), f = new THREE.Bone(), h = new THREE.Bone(); root.add(u); u.add(f); f.add(h); f.position.y = .3; h.position.y = .27;
      root.rotation.set(rnd(), rnd() * 3, rnd()); u.quaternion.set(rnd(), rnd(), rnd(), rnd()).normalize(); f.quaternion.set(rnd(), rnd(), rnd(), rnd()).normalize(); root.updateMatrixWorld(true);
      const t = V(rnd(), rnd(), rnd()).normalize().multiplyScalar(.1 + Math.random() * .44), pole = V(rnd(), rnd() - 1, rnd()); reach(u, f, h, t, pole); root.updateMatrixWorld(true);
      const p = h.getWorldPosition(V(0, 0, 0)), e = f.getWorldPosition(V(0, 0, 0)), n = t.clone().normalize(), side = e.clone().addScaledVector(n, -e.dot(n)), want = pole.clone().addScaledVector(n, -pole.dot(n));
      assert(p.distanceTo(t) < 1e-4, 'el ' + p.distanceTo(t)); assert(side.dot(want) >= -1e-6, 'dirsek ters');
    }
  },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('HATA ' + n + ': ' + e.message); } }
process.exit(bad ? 1 : 0);
