import * as THREE from 'three';

// Snowfall that stays put in the world: flakes live in a 70 m box that wraps around the camera
// (modulo in the shader), so moving through the snow never drags it along with you.
// Each flake falls, drifts with the wind and flutters; size and opacity depend on distance.
const N = 5000, BOX = new THREE.Vector3(70, 34, 70);

export function init(game) {
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random(); seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: BOX }, uWind: { value: new THREE.Vector3() },
      uDensity: { value: 0.5 }, uFall: { value: 1.2 }, uPx: { value: 1 }, uNear: { value: 0.4 }, uColor: { value: new THREE.Color('#ffffff') },
    },
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float uTime, uDensity, uFall, uPx, uNear; uniform vec3 uCam, uBox, uWind;
      varying float vA;
      void main(){
        // flakes beyond the current density are parked far away
        if (seed.w > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; return; }
        float speed = uFall * (0.6 + seed.z * 0.8);
        vec3 p = vec3(seed.x, seed.y, seed.z) * uBox;
        p += vec3(uWind.x, -speed, uWind.z) * uTime;                                  // fall + drift
        p.x += sin(uTime * (0.7 + seed.w) + seed.y * 30.0) * 0.6;                     // flutter
        p.z += cos(uTime * (0.6 + seed.x) + seed.x * 30.0) * 0.6;
        // wrap into a box centred on the camera: the world-space pattern stays fixed
        vec3 o = uCam - uBox * 0.5;
        p = o + mod(p - o, uBox);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        gl_PointSize = clamp((0.08 + seed.y * 0.08) * uPx / max(d, 0.5), 1.0, 9.0);
        vA = smoothstep(uNear, uNear + 2.1, d) * (1.0 - smoothstep(18.0, 34.0, d));           // fade very close and far
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float r = length(c);
        float a = smoothstep(0.5, 0.1, r) * vA * 0.9;
        if (a < 0.02) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  game.scene.add(pts);
  game.snowfall = { pts, mat };
}

export function update(game, dt) {
  const S = game.snowfall;
  if (!S) return;
  const u = S.mat.uniforms, w = game.weather || {};
  u.uTime.value = game.time;
  u.uNear.value = game.player?.cockpit && !game.player.onFoot ? 1.5 : 0.4;   // no flakes inside the cab
  u.uCam.value.copy(game.camera.position);
  const wind = w.wind || { x: 1, z: 0.5 };
  u.uWind.value.set(wind.x * 0.35, 0, wind.z * 0.35);
  u.uDensity.value = THREE.MathUtils.clamp(0.25 + (w.snow ?? 0.4) * 0.85, 0, 1);   // storms fill the air
  u.uFall.value = 1.1 + (w.storm || 0) * 1.2;
  // point size in pixels for ~1 cm flakes at the current render resolution
  const L = game.look, scale = L ? (L.res ?? { orijinal: 1, belgesel: 0.6, ps1: 0.3, murekkep: 0.55, gece: 0.5 }[L.style] ?? 1) : 1;
  u.uPx.value = innerHeight * scale / (2 * Math.tan(THREE.MathUtils.degToRad(game.camera.fov) / 2));
  // a touch darker at night so it doesn't glow
  const day = w.daylight ?? 1;
  u.uColor.value.setRGB(0.55 + day * 0.45, 0.6 + day * 0.4, 0.68 + day * 0.32);
}
