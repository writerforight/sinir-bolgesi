import * as THREE from 'three';

// Hold Tab: paper-style relief map of the whole region with the important places.
const PX = 320;
let wrap, base, ctx, size;

export function init(game) {
  const w = game.world;
  size = w.size;
  // shaded relief drawn once
  base = document.createElement('canvas');
  base.width = base.height = PX;
  const b = base.getContext('2d');
  const img = b.createImageData(PX, PX);
  const sun = new THREE.Vector3(-0.6, 0.7, -0.4).normalize();
  const n = new THREE.Vector3();
  for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) {
    const x = (i / PX - 0.5) * size, z = (j / PX - 0.5) * size;
    const h = w.heightAt(x, z);
    w.normalAt(x, z, n);
    const shade = THREE.MathUtils.clamp(n.dot(sun) * 0.9 + 0.25, 0, 1.2);
    let r = 236, g = 232, bl = 220;                        // paper
    if (n.y < 0.78) { r = 170; g = 165; bl = 158; }        // rock
    if (w.onIce(x, z)) { r = 168; g = 202; bl = 222; }
    const contour = Math.abs(((h % 6) + 6) % 6 - 3) < 0.25 ? 0.82 : 1;
    const k = shade * contour;
    const o = (j * PX + i) * 4;
    img.data[o] = r * k; img.data[o + 1] = g * k; img.data[o + 2] = bl * k; img.data[o + 3] = 255;
  }
  b.putImageData(img, 0, 0);
  // road: a dark line with a light core, like a printed trail map
  if (w.road) {
    for (const [col, lw] of [['rgba(80,60,45,0.9)', 4], ['rgba(250,240,220,0.95)', 1.6]]) {
      b.strokeStyle = col; b.lineWidth = lw; b.lineJoin = 'round'; b.beginPath();
      w.road.points.forEach((q, i) => { const X = (q.x / size + 0.5) * PX, Y = (q.z / size + 0.5) * PX; i ? b.lineTo(X, Y) : b.moveTo(X, Y); });
      b.closePath(); b.stroke();
    }
  }
  // forests as small green dots
  b.fillStyle = 'rgba(60,100,80,0.55)';
  for (const t of w.trees) if (!t.cabin && !t.rock && !t.camp) b.fillRect((t.x / size + 0.5) * PX - 0.7, (t.z / size + 0.5) * PX - 0.7, 1.6, 1.6);

  wrap = document.createElement('div');
  wrap.id = 'map';
  wrap.innerHTML = '<canvas></canvas><div class="legend">TAB · HARİTA &nbsp; <i style="--c:#d23a2a"></i>araç <i style="--c:#2a6fd2"></i>sen <i style="--c:#ff8a3c"></i>kamp <i style="--c:#6b4c36"></i>kulübe <i style="--c:#e0a020"></i>hedef</div>';
  document.body.appendChild(wrap);
  const cv = wrap.querySelector('canvas');
  cv.width = cv.height = PX * 2;
  ctx = cv.getContext('2d');

  addEventListener('keydown', e => { if (e.code === 'Tab') { e.preventDefault(); if (game.started) wrap.classList.add('open'); } });
  addEventListener('keyup', e => { if (e.code === 'Tab') wrap.classList.remove('open'); });
}

export function update(game) {
  if (!wrap.classList.contains('open')) return;
  const S = PX * 2, toPx = v => (v / size + 0.5) * S;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(base, 0, 0, S, S);
  const w = game.world;
  const dot = (x, z, c, r = 5, label) => {
    ctx.fillStyle = c; ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(toPx(x), toPx(z), r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (label) { ctx.fillStyle = '#2a2622'; ctx.font = '600 12px system-ui'; ctx.fillText(label, toPx(x) + r + 4, toPx(z) + 4); }
  };
  for (const c of w.cabins) dot(c.x, c.z, '#6b4c36', 5, 'kulübe');
  if (w.camp) dot(w.camp.position.x, w.camp.position.z, '#ff8a3c', 6, 'kamp');
  for (const p of w.pois || []) if (p.label) dot(p.x, p.z, '#8a8f96', 4, p.label);
  if (w.landmarks) { dot(w.landmarks.mast.x, w.landmarks.mast.z, '#c23a2b', 4, 'direk'); dot(w.landmarks.stand.x, w.landmarks.stand.z, '#6b4c36', 4, 'av kulesi'); dot(w.landmarks.wreck.x, w.landmarks.wreck.z, '#7a4a33', 4, 'hurda'); }
  const o = game.objective;
  if (o && o.phase !== 'done') { const t = o.phase === 'return' ? o.origin : o.target; ctx.strokeStyle = '#e0a020'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(toPx(t.x), toPx(t.z), 11 + Math.sin(game.time * 4) * 2, 0, Math.PI * 2); ctx.stroke(); }
  for (const e of game.garage?.cars || []) if (e.fixed) dot(e.car.x, e.car.z, '#b0483a', 4, e.spec.name.toLocaleLowerCase('tr'));   // cars you left
  // truck as an arrow
  const v = game.vehicle.body;
  const yaw = new THREE.Euler().setFromQuaternion(v.quaternion, 'YXZ').y;
  arrow(toPx(v.position.x), toPx(v.position.z), yaw, '#d23a2a');
  if (game.player?.onFoot) arrow(toPx(game.player.position.x), toPx(game.player.position.z), game.player.yaw, '#2a6fd2', 7);
}

function arrow(x, y, yaw, color, s = 9) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-yaw);                  // yaw 0 faces -z, which is "up" on the map
  ctx.fillStyle = color; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.7, s * 0.8); ctx.lineTo(0, s * 0.4); ctx.lineTo(-s * 0.7, s * 0.8); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
}
