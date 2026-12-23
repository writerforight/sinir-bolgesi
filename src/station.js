import * as THREE from 'three';
import { Pump } from './sim/fuel.js';

// Filling stations: the only places where petrol comes out of a pump. world.js picks and levels the
// ground (world.stations); local axes: +z faces the road, the shop stands at the back.
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...o });
let lit = [], glow = null, sign = null;

export function init(game) {
  const { scene, world } = game;
  const m = { white: M('#cfd4d6'), red: M('#a8352a'), concrete: M('#8f959b'), dark: M('#2c3136'), steel: M('#6c747b', { metalness: 0.4, roughness: 0.6 }), wall: M('#a99f8d'), wood: M('#5b4636'), snow: M('#eef3f8', { roughness: 0.95 }), oil: new THREE.MeshBasicMaterial({ color: '#20242a', transparent: true, opacity: 0.38, depthWrite: false }), rust: M('#7a4a33') };
  const lamp = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffdf9e', emissiveIntensity: 1 }), window_ = new THREE.MeshStandardMaterial({ color: '#7d6a4c', emissive: '#ff9c45', emissiveIntensity: 0.4, roughness: 0.4 }), led = new THREE.MeshStandardMaterial({ color: '#1b2320', emissive: '#7dffb0', emissiveIntensity: 0.9 });
  glow = new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ffcf8a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  sign = new THREE.MeshStandardMaterial({ map: signTexture(), emissiveMap: signTexture(), emissive: '#ffffff', emissiveIntensity: 0.3, roughness: 0.6 });
  lit = [[lamp, 0.35, 2.6], [window_, 0.3, 1.9], [led, 0.8, 1.2], [sign, 0.15, 0.9]];
  const box = new THREE.BoxGeometry(1, 1, 1);
  const pumps = [];

  for (const s of world.stations) {
    const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); g.rotation.y = s.yaw; g.userData.static = true; scene.add(g);
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), at = (x, z) => [s.x + cy * x + sy * z, s.z - sy * x + cy * z];
    const solid = (x, z, r, o = {}) => { const [wx, wz] = at(x, z); world.addCollider({ x: wx, z: wz, y: s.y, r, rock: true, ...o }); };
    const add = (geo, mat, x, y, z, sx = 1, sY = 1, sz = 1, shade = true) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sY, sz); o.castShadow = o.receiveShadow = shade; g.add(o); return o; };
    // canopy: two columns on the islands, a red band, lamps underneath, snow on top
    add(box, m.white, 0, 4.75, 0, 12, 0.5, 6.4); add(box, m.red, 0, 4.72, 0, 12.1, 0.2, 6.5); add(box, m.snow, 0, 5.1, 0, 11.7, 0.24, 6.1);
    for (const x of [-4.4, 4.4]) for (const z of [-3.05, 3.05]) for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry(0.05, 0.3 + ((k * 7 + x) % 3 + 3) % 3 * 0.16, 4), m.snow, x + (k - 1) * 0.35, 4.32, z).rotation.x = Math.PI;   // icicles
    for (const x of [-3.2, 3.2]) {
      add(box, lamp, x, 4.47, 0, 2.6, 0.07, 0.5, false);
      add(box, m.concrete, x, 0.11, 0, 1.5, 0.24, 4.4);
      add(box, m.steel, x, 2.4, -1.55, 0.26, 4.7, 0.26); add(box, m.steel, x, 2.4, 1.55, 0.26, 4.7, 0.26);
      // the pump: body, head with a glowing counter on both sides, hose and nozzle
      add(box, m.red, x, 0.93, 0, 0.62, 1.4, 0.95); add(box, m.white, x, 1.86, 0, 0.66, 0.5, 1); add(box, m.snow, x, 2.15, 0, 0.6, 0.12, 0.92);
      for (const k of [-1, 1]) {
        add(box, led, x + k * 0.335, 1.88, 0, 0.02, 0.2, 0.6, false); add(box, m.dark, x + k * 0.33, 1.2, 0.3, 0.1, 0.3, 0.12);
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.3, 1.65, 0.46], [0.5, 0.9, 0.5], [0.52, 0.5, 0.2], [0.42, 0.85, 0.12], [0.37, 1.2, 0.3]].map(([a, b, c]) => new THREE.Vector3(x + a * k, b, c))), 10, 0.028, 5), m.dark, 0, 0, 0);
      }
      const [px, pz] = at(x, 0); pumps.push({ x: px, z: pz, y: s.y, top: s.y + 1.65, tank: new Pump() });
      for (const z of [-1.5, 0, 1.5]) solid(x, z, 0.62);
      const oil = add(new THREE.CircleGeometry(1.2, 10), m.oil, x + 1.9, 0.07, 0.5, 1, 1.5, 1, false); oil.rotation.x = -Math.PI / 2;
    }
    // shop: warm window, door, awning, tyres and barrels against the wall
    add(box, m.wall, 0, 1.6, -9, 9.4, 3.2, 4.6); add(box, m.dark, 0, 3.3, -9, 9.8, 0.24, 5); add(box, m.snow, 0, 3.56, -9, 9.7, 0.32, 4.9); add(box, m.red, 0, 2.95, -6.66, 9.45, 0.36, 0.06);
    add(box, window_, -2, 1.65, -6.68, 3.6, 1.5, 0.06, false); for (const x of [-3.8, -2, -0.2]) add(box, m.wood, x, 1.65, -6.63, 0.1, 1.6, 0.08); add(box, m.wood, 2.1, 1.1, -6.66, 1.1, 2.2, 0.08); add(box, m.steel, 2.5, 1.1, -6.58, 0.06, 0.3, 0.06);
    add(box, m.steel, 3.2, 4.1, -10, 0.5, 1.3, 0.5);
    const tyre = new THREE.TorusGeometry(0.33, 0.14, 6, 10);
    for (const [x, y, t] of [[-5.3, 0.16, 0], [-5.32, 0.42, 0.4], [-5.26, 0.68, 0.8]]) add(tyre, m.dark, x, y, -7.4).rotation.set(Math.PI / 2, 0, t);
    for (const [x, z, c] of [[5.4, -7.6, m.rust], [5.5, -8.6, m.red]]) add(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 9), c, x, 0.48, z);
    for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const z of [-7.9, -10]) solid(x, z, 1.3);
    // price sign by the road
    add(box, m.steel, 8.6, 2.6, 6.3, 0.2, 5.2, 0.2); add(box, m.steel, 10.4, 2.6, 6.3, 0.2, 5.2, 0.2); add(box, m.snow, 9.5, 5.75, 6.3, 2.5, 0.14, 0.42);
    const face = add(box, m.dark, 9.5, 4.2, 6.3, 2.4, 3, 0.3); face.castShadow = true;
    for (const k of [-1, 1]) { const p = add(new THREE.PlaneGeometry(2.24, 2.84), sign, 9.5, 4.2, 6.3 + k * 0.16, 1, 1, 1, false); p.rotation.y = k < 0 ? Math.PI : 0; }
    solid(9.5, 6.3, 0.9);
    // cheap light pool instead of a real lamp
    for (const [x, z, r] of [[0, 0, 11], [-2, -4.6, 5]]) { const p = add(new THREE.PlaneGeometry(r * 2, r * 1.6), glow, x, 0.1, z, 1, 1, 1, false); p.rotation.x = -Math.PI / 2; p.renderOrder = 1; }
    // lore.js puts a note 4 m off this point: aim it at the shop door. The map dot uses it too.
    const [nx, nz] = at(3.4, -5.4); world.pois.push({ x: nx - Math.cos(2.4) * 4, z: nz - Math.sin(2.4) * 4, label: 'benzin istasyonu', fuel: true });
  }
  game.station = { pumps };
}

export function update(game) {
  const dark = 1 - (game.weather?.daylight ?? 1), t = game.time, bad = Math.sin(t * 1.7) * Math.sin(t * 0.37) > 0.86 ? 0.35 + 0.5 * Math.abs(Math.sin(t * 41)) : 1;   // a tube that is about to go
  lit.forEach(([m, day, night], i) => { m.emissiveIntensity = (day + (night - day) * dark) * (i === 0 ? bad : 1); });
  if (glow) glow.opacity = 0.5 * dark * bad;
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(0.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function signTexture() {
  const c = document.createElement('canvas'); c.width = 224; c.height = 284; const x = c.getContext('2d');
  x.fillStyle = '#a8352a'; x.fillRect(0, 0, 224, 100); x.fillStyle = '#e9e4d6'; x.fillRect(0, 100, 224, 184);
  x.textAlign = 'center'; x.fillStyle = '#f6efe0'; x.font = '800 46px system-ui'; x.fillText('BENZİN', 112, 66);
  x.fillStyle = '#22282d'; x.font = '700 30px monospace'; for (const [t, y] of [['95  4–.–9', 150], ['DZL –9.2–', 200], ['AÇIK 24', 256]]) x.fillText(t, 112, y);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
