// Autosave to localStorage every 15 s and when the tab closes.
// The start screen offers "Yeni oyun" to wipe the save.
const KEY = 'sinir-bolgesi-save-v1';

export function init(game) {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { data = null; }
  const card = document.querySelector('#start .card');
  const go = document.getElementById('go');
  if (data && card && go) {
    go.textContent = 'Devam et';
    const fresh = document.createElement('button');
    fresh.textContent = 'Yeni oyun';
    fresh.className = 'secondary';
    go.after(fresh);
    fresh.addEventListener('click', () => { localStorage.removeItem(KEY); data = null; go.click(); });
  }
  game.events.on('start', () => { if (data) restore(game, data); });
  addEventListener('beforeunload', () => { if (game.started) save(game); });
  game.save = () => save(game);
}

let acc = 0;
export function update(game, dt) {
  if (!game.started) return;
  acc += dt;
  if (acc > 15) { acc = 0; save(game); }
}

function save(game) {
  const v = game.vehicle, b = v.body;
  const d = {
    t: game.time,
    vehicle: { p: b.position.toArray(), q: b.quaternion.toArray() },
    survival: game.survival && { fuel: game.survival.fuel, health: game.survival.health, warmth: game.survival.warmth, cans: game.survival.cans.map(c => c.taken ? 1 : 0) },
    inventory: game.inventory,
    player: game.player && { health: game.player.health, ammo: game.player.ammo, reserve: game.player.reserve },
    objective: game.objective?.phase,
  };
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ }
}

function restore(game, d) {
  const v = game.vehicle, b = v.body;
  if (d.vehicle) {
    b.position.fromArray(d.vehicle.p);
    b.quaternion.fromArray(d.vehicle.q);
    b.position.y = Math.max(b.position.y, game.world.heightAt(b.position.x, b.position.z) + 1.2);
    v.velocity.set(0, 0, 0); v.angVel.set(0, 0, 0);
  }
  if (typeof d.t === 'number') game.time = d.t;
  const s = game.survival;
  if (s && d.survival) {
    Object.assign(s, { fuel: d.survival.fuel, health: d.survival.health, warmth: d.survival.warmth });
    d.survival.cans?.forEach((taken, i) => { const c = s.cans[i]; if (c && taken) { c.taken = true; c.mesh.visible = false; } });
  }
  if (d.inventory) Object.assign(game.inventory, d.inventory);
  if (game.player && d.player) Object.assign(game.player, d.player);
  if (d.objective && game.objective) game.events.emit('restoreObjective', { phase: d.objective });
  game.survival?.toast?.('Kayıt yüklendi');
}
