// Every drivable vehicle as data. Physics, model, cab, sound and spawn chance all read from here, so a
// new vehicle is one new entry. Metres, kilograms, newtons; front is -z.
const V = (x, y, z) => ({ x, y, z });
export const REST = 0.55;                                       // suspension rest length
const SAG = REST - 0.076;                                       // wheel drop when the vehicle stands still

// w h l: outer size · wz: front and rear axle in the model's own units · seat: driver's eye from the
// ground, side and forward position · arm: how much of the cornering force tips the body (tall = less) · tank: litres
function car(o) {
  const sx = o.w / 1.5, sy = o.h / o.src[1], sz = o.l / o.src[2];
  const wheelR = 0.3 * sy, H = 0.36 * o.h + 0.24;                // H: body origin above the ground
  const y = wheelR + SAG - H, x = 0.46 * sx;
  return {
    mu: 1.05, steer: 0.6, arm: 0.5, tank: 60, spawn: 1, ...o, scale: [sx, sy, sz], wheelR, wheelW: 0.22 * sx, H,
    half: V(o.w / 2, o.h * 0.4, o.l / 2),
    mounts: [[-x, y, -o.wz[0] * sz, true], [x, y, -o.wz[0] * sz, true], [-x, y, -o.wz[1] * sz, false], [x, y, -o.wz[1] * sz, false]],
    lamp: V(0, 0.36 * o.h - H + 0.25, -o.l / 2 + 0.1), exhaust: V(o.w * 0.35, 0.3 - H, o.l / 2),
  };
}
export const CARS = {
  pickup: {
    name: 'KAMYONET', mass: 1300, engine: 9500, vmax: 38, mu: 1.05, steer: 0.6, arm: 1, tank: 75, spawn: 0.5, profile: 'v8',
    w: 2.1, h: 1.9, l: 4.45, half: V(1.05, 0.55, 2.2), wheelR: 0.42, wheelW: 0.38, H: 0.99,
    mounts: [[-0.87, -0.1, -1.43, true], [0.87, -0.1, -1.43, true], [-0.87, -0.1, 1.22, false], [0.87, -0.1, 1.22, false]],
    lamp: V(0, -0.25, -2.05), exhaust: V(0.7, -0.55, 2.0), cab: { s: 1, y: 0, z: 0 },
  },
  mini:      car({ name: 'KÜÇÜK ARABA', tank: 35, model: 'sedan', src: [1.5, 1.3, 2.55], w: 1.66, h: 1.46, l: 3.5, mass: 850, engine: 5600, vmax: 34, wz: [0.66, -0.66], profile: 'i4', spawn: 1.6, eye: [1.13, -0.34, 0.12], cs: 0.9 }),
  sedan:     car({ name: 'SEDAN', tank: 50, model: 'sedan', src: [1.5, 1.3, 2.55], w: 1.84, h: 1.5, l: 4.5, mass: 1200, engine: 9000, vmax: 44, wz: [0.66, -0.66], profile: 'i4', spawn: 2, eye: [1.16, -0.38, 0.1], cs: 0.95 }),
  suv:       car({ name: 'ARAZİ ARACI', tank: 70, model: 'suv', src: [1.5, 1.3, 2.7], w: 1.98, h: 1.86, l: 4.7, mass: 1750, engine: 13500, vmax: 40, mu: 1.15, wz: [0.76, -0.56], profile: 'i6', spawn: 1.3, eye: [1.46, -0.4, 0.1], cs: 1 }),
  van:       car({ name: 'MİNİBÜS', tank: 75, model: 'van', src: [1.5, 1.35, 2.75], w: 2.0, h: 2.1, l: 5.1, mass: 1900, engine: 12000, vmax: 34, wz: [0.76, -0.76], profile: 'i6', spawn: 1.2, eye: [1.66, -0.4, -0.35], cs: 1 }),
  ambulance: car({ name: 'AMBULANS', tank: 90, model: 'ambulance', src: [1.5, 1.8, 3.25], w: 2.1, h: 2.6, l: 5.9, mass: 2900, engine: 18000, vmax: 38, wz: [1.01, -0.91], profile: 'i6', spawn: 0.5, eye: [1.72, -0.42, -1.15], cs: 1.02 }),
  truck:     car({ name: 'KAMYON', tank: 150, model: 'truck', src: [1.5, 1.3, 2.95], w: 2.3, h: 2.35, l: 6.4, mass: 3600, engine: 23000, vmax: 32, steer: 0.55, wz: [0.86, -0.76], profile: 'diesel', spawn: 0.8, eye: [1.9, -0.46, -0.1], cs: 1.1 }),
  delivery:  car({ name: 'KASALI KAMYON', tank: 160, model: 'delivery', src: [1.5, 1.65, 3.25], w: 2.3, h: 2.85, l: 6.6, mass: 4200, engine: 25000, vmax: 30, steer: 0.55, wz: [1.01, -0.61], profile: 'diesel', spawn: 0.7, eye: [1.92, -0.46, -1.35], cs: 1.1 }),
  firetruck: car({ name: 'İTFAİYE', tank: 200, model: 'firetruck', src: [1.5, 1.7, 3.4], w: 2.5, h: 3.1, l: 8.2, mass: 8500, engine: 52000, vmax: 32, steer: 0.52, wz: [0.96, -0.66], profile: 'diesel', spawn: 0.25, eye: [2.1, -0.5, -2.3], cs: 1.15 }),
};
// cab.js models the pickup's cab around an eye at (-0.38, 0.64, 0): move and scale it to each driver's eye
for (const c of Object.values(CARS)) c.cab ||= { s: c.cs, x: c.eye[1] + 0.38 * c.cs, y: c.eye[0] - c.H - 0.64 * c.cs, z: c.eye[2] };
CARS.pickup.cab.x = 0;

export function pickCar(r, kinds = Object.keys(CARS)) {
  let x = r * kinds.reduce((a, k) => a + CARS[k].spawn, 0);
  for (const k of kinds) { x -= CARS[k].spawn; if (x <= 0) return k; }
  return kinds[0];
}

// distance from a point to the vehicle's outline on the ground (negative inside); out: direction away from it
export function boxGap(px, pz, cx, cz, yaw, half, out) {
  const s = Math.sin(yaw), c = Math.cos(yaw), dx = px - cx, dz = pz - cz;
  const lx = c * dx - s * dz, lz = s * dx + c * dz, sx = Math.sign(lx) || 1, sz = Math.sign(lz) || 1;
  const ax = Math.abs(lx) - half.x, az = Math.abs(lz) - half.z;
  const gap = ax > 0 && az > 0 ? Math.hypot(ax, az) : Math.max(ax, az);
  if (out) {
    let ox = 0, oz = 0;
    if (ax > 0 && az > 0) { ox = sx * ax / gap; oz = sz * az / gap; } else if (ax > az) ox = sx; else oz = sz;
    out.x = c * ox + s * oz; out.z = -s * ox + c * oz;
  }
  return gap;
}
