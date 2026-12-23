import * as THREE from 'three';

// Compass strip at the top: cardinal points plus markers for the objective, the truck and nearby fuel.
// Other modules can add markers: game.compass.markers.push({ get: () => Vector3|null, color, label })
const FOV = Math.PI * 0.9;       // visible arc of the strip
let el, ticks, marks;
const dir = new THREE.Vector3();

export function init(game) {
  el = document.createElement('div');
  el.id = 'compass';
  el.innerHTML = '<div class="ticks"></div><div class="marks"></div><div class="mid"></div>';
  document.body.appendChild(el);
  ticks = el.querySelector('.ticks');
  marks = el.querySelector('.marks');
  const names = { 0: 'K', 45: 'KD', 90: 'D', 135: 'GD', 180: 'G', 225: 'GB', 270: 'B', 315: 'KB' };
  for (let d = 0; d < 360; d += 15) {
    const t = document.createElement('span');
    t.dataset.deg = d;
    t.className = names[d] ? (d % 90 ? 'n2' : 'n1') : 't';
    t.textContent = names[d] || '';
    ticks.appendChild(t);
  }
  game.compass = {
    markers: [
      { color: '#ffb454', label: 'HEDEF', get: () => {
        const o = game.objective; if (!o || o.phase === 'done') return null;
        return o.phase === 'return' ? o.origin : o.target;
      } },
      { color: '#ff5a43', label: 'ARAÇ', get: () => game.player?.onFoot ? game.vehicle.body.position : null },
      { color: '#ffd77a', label: 'BENZİN', get: () => {          // nearest station: close by, or whenever the tank runs low
        const p = from(game); let best = null, bd = (game.survival?.fuel ?? 100) < 40 ? 1e9 : 140;
        for (const c of game.world.stations) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
        return best;
      } },
    ],
  };
}

const from = game => game.player?.onFoot ? game.player.position : game.vehicle.body.position;

export function update(game) {
  if (!game.started) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  game.camera.getWorldDirection(dir);
  const heading = Math.atan2(dir.x, -dir.z);           // 0 = north (-z), clockwise
  const W = el.clientWidth;
  const place = (ang) => {
    let a = ang - heading;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    return Math.abs(a) > FOV / 2 ? null : W / 2 + (a / (FOV / 2)) * (W / 2);
  };
  for (const t of ticks.children) {
    const x = place(THREE.MathUtils.degToRad(+t.dataset.deg));
    t.style.display = x === null ? 'none' : 'block';
    if (x !== null) t.style.left = x + 'px';
  }
  const p = from(game);
  let html = '';
  for (const m of game.compass.markers) {
    const pos = m.get();
    if (!pos) continue;
    const ang = Math.atan2(pos.x - p.x, -(pos.z - p.z));
    let x = place(ang);
    const dist = Math.round(Math.hypot(pos.x - p.x, pos.z - p.z));
    const edge = x === null;
    if (edge) { let a = ang - heading; a = Math.atan2(Math.sin(a), Math.cos(a)); x = a > 0 ? W - 6 : 6; }
    html += `<i style="left:${x}px;--c:${m.color};opacity:${edge ? 0.5 : 1}"><em>${m.label} ${dist}m</em></i>`;
  }
  marks.innerHTML = html;
}
