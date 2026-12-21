import * as THREE from 'three';

const STRIP_COUNT = 4;
const BASE_OPACITY = 0.62;

export function init(game) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float phase = p.x * 9.0 + uTime * 0.17;
        p.y += sin(phase) * 0.055 + sin(phase * 0.43 + 1.7) * 0.035;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float x = vUv.x;
        float y = vUv.y;
        float wave = sin(x * 31.0 + uTime * 0.8) * 0.5 + sin(x * 13.0 - uTime * 0.47) * 0.5;
        float bands = 0.68 + 0.32 * sin(x * 21.0 + uTime * 0.52 + wave);
        float edge = smoothstep(0.0, 0.10, x) * (1.0 - smoothstep(0.88, 1.0, x));
        vec3 color = mix(vec3(0.239, 1.0, 0.690), vec3(0.690, 0.420, 1.0), smoothstep(0.04, 0.98, y));
        float vertical = smoothstep(0.0, 0.22, y) * (1.0 - smoothstep(0.78, 1.0, y));
        float alpha = uOpacity * edge * vertical * bands * (0.72 + wave * 0.16);
        gl_FragColor = vec4(color * bands, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  const meshes = [];
  for (let i = 0; i < STRIP_COUNT; i++) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 64, 1), material);
    mesh.scale.set(700 - i * 40, 190 + (i % 2) * 30, 1);
    mesh.rotation.y = Math.PI;
    mesh.position.set((i - 1.5) * 22, 185 + (i % 2) * 30, -500 - (i % 2) * 12);
    mesh.frustumCulled = false;
    game.scene.add(mesh);
    meshes.push(mesh);
  }
  game._aurora = { material, meshes, baseHemi: game.world?.hemi?.color?.clone() };
}

export function update(game, dt) {
  const state = game._aurora;
  if (!state) return;
  const daylight = THREE.MathUtils.clamp(game.weather?.daylight ?? 1, 0, 1);
  const storm = THREE.MathUtils.clamp(game.weather?.storm || 0, 0, 1);
  const visibility = (1 - daylight) * (1 - storm);
  state.material.uniforms.uTime.value = game.time || 0;
  state.material.uniforms.uOpacity.value = visibility * BASE_OPACITY;
  state.meshes.forEach((mesh, i) => {
    // high above the northern ridges, layered curtains, following the camera like the sky does
    mesh.visible = visibility > 0.001;
    mesh.position.x = game.camera.position.x + (i - 1.5) * 70;
    mesh.position.z = game.camera.position.z - 520 - i * 25;
    mesh.position.y = game.camera.position.y + 250 + (i % 2) * 45;
  });
  if (state.baseHemi && game.world?.hemi?.color) {
    game.world.hemi.color.copy(state.baseHemi).lerp(new THREE.Color('#70ffbd'), visibility * 0.15);
  }
}
