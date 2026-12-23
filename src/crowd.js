import * as THREE from 'three';

// Draws every zombie in the game with a few dozen draw calls, however many there are.
// Skeletons are posed off-screen; the world matrix of each body part is copied into one InstancedMesh
// per part shape. All glowing eyes are a single Points object.
export class Crowd {
  constructor(scene, glow) {
    this.scene = scene; this.batches = new Map(); this.drawn = 0;
    this.eyeCap = 0;
    this.eyeMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: glow }, uScale: { value: 400 }, uMin: { value: 3 } },
      vertexShader: `attribute float size; attribute vec3 tint; varying vec3 vTint; uniform float uScale, uMin;
        void main(){ vTint = tint; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * uScale / max(0.1, -mv.z), uMin, 90.0); }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vTint;
        void main(){ float a = texture2D(map, gl_PointCoord).a, core = smoothstep(0.55, 0.95, a); gl_FragColor = vec4(mix(vTint, vec3(dot(vTint, vec3(0.5))), core * 0.4) * (a * 0.8 + core), 1.0);
        #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.eyes = new THREE.Points(new THREE.BufferGeometry(), this.eyeMat); this.eyes.frustumCulled = false; scene.add(this.eyes);
    this.growEyes(64);
  }
  growEyes(n) {
    this.eyeCap = n;
    const g = new THREE.BufferGeometry(), add = (k, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 2 * s), s).setUsage(THREE.DynamicDrawUsage));
    add('position', 3); add('tint', 3); add('size', 1);
    this.eyes.geometry.dispose(); this.eyes.geometry = g;
  }
  batch(mesh, min = 24) {
    const key = mesh.geometry.uuid + mesh.material.uuid;
    let b = this.batches.get(key);
    if (b && b.n < b.cap) return b;
    const cap = Math.max(min, b ? b.cap * 2 : 0), im = new THREE.InstancedMesh(mesh.geometry, mesh.material, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0;
    if (b) { im.instanceMatrix.array.set(b.im.instanceMatrix.array); this.scene.remove(b.im); b.im.dispose(); b.im = im; b.cap = cap; }
    else this.batches.set(key, b = { im, cap, n: 0 });
    this.scene.add(im);
    return b;
  }
  begin() { for (const b of this.batches.values()) b.n = 0; this.drawn = 0; }
  // body: skeleton from zombies.js with up-to-date world matrices; eyes: { l, r, color, k, size }
  draw(body, eyes) {
    if (!body.parts) { body.parts = []; body.pivot.traverse(o => { if (o.isMesh) body.parts.push(o); }); }
    for (const m of body.parts) { const b = this.batch(m); b.im.setMatrixAt(b.n++, m.matrixWorld); }
    if (this.drawn >= this.eyeCap) { const old = this.eyes.geometry.attributes, keep = ['position', 'tint', 'size'].map(k => old[k].array); this.growEyes(this.eyeCap * 2); ['position', 'tint', 'size'].forEach((k, i) => this.eyes.geometry.attributes[k].array.set(keep[i])); }
    const { position: p, tint: t, size: s } = this.eyes.geometry.attributes, i = this.drawn++ * 2;
    p.setXYZ(i, eyes.l.x, eyes.l.y, eyes.l.z); p.setXYZ(i + 1, eyes.r.x, eyes.r.y, eyes.r.z);
    for (const j of [i, i + 1]) { t.setXYZ(j, eyes.color.r * eyes.k, eyes.color.g * eyes.k, eyes.color.b * eyes.k); s.setX(j, eyes.k > 0.02 ? eyes.size : 0); }
  }
  end(game) {
    for (const b of this.batches.values()) { b.im.count = b.n; b.im.visible = b.n > 0; if (b.n) b.im.instanceMatrix.needsUpdate = true; }
    const g = this.eyes.geometry; g.setDrawRange(0, this.drawn * 2);
    for (const k of ['position', 'tint', 'size']) g.attributes[k].needsUpdate = true;
    const h = innerHeight * (game.look?.res ?? 1) * (game.look && game.look.style !== 'orijinal' ? 1 : game.renderer.getPixelRatio());
    this.eyeMat.uniforms.uScale.value = h / (2 * Math.tan(game.camera.fov * Math.PI / 360));
    this.eyeMat.uniforms.uMin.value = Math.max(2, h / 260);
  }
}
