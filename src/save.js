// Autosave to localStorage every 15 s and when the tab closes.
// The start screen offers "Yeni oyun" to wipe the save.
const KEY = 'sinir-bolgesi-save-v1';

export function init(game) {
  if (new URLSearchParams(location.search).has('test')) { game.save = () => {}; return; }   // test sessions never touch the player's save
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
  if (!game.save || game.save.length === 0 && new URLSearchParams(location.search).has('test')) return;
  if (!game.started) return;
  acc += dt;
  if (acc > 15) { acc = 0; save(game); }
}

function save(game) {
  try { localStorage.setItem(KEY, JSON.stringify(snapshot(game))); } catch { /* storage full or blocked */ }
}

export function snapshot(game) {
  const v = game.vehicle, b = v.body;
  return {
    t: game.time,
    vehicle: { kind: v.kind, tint: v.tint, p: b.position.toArray(), q: b.quaternion.toArray() },
    survival: game.survival && { fuel: game.survival.fuel, health: game.survival.health, warmth: game.survival.warmth },
    world: game.sim?.save(),
    inventory: game.inventory,
    player: game.player && { health: game.player.health, ammo: game.player.ammo, reserve: game.player.reserve },
    objective: game.objective?.phase,
    objectiveIndex: game.objective?.index,
    objectiveMeatAtStart: game.objective?.meatAtStart,
    objectiveFuelAtStart: game.objective?.fuelAtStart,
  };
}

export function restore(game, d) {
  const v = game.vehicle, b = v.body;
  if (d.world && game.sim) { game.garage?.load(d.world); game.sim.load(d.world); }
  if (d.vehicle) {
    if (d.vehicle.kind && d.vehicle.kind !== v.kind) v.configure(d.vehicle.kind, d.vehicle.tint);
    b.position.fromArray(d.vehicle.p);
    b.quaternion.fromArray(d.vehicle.q);
    v.reset();                                   // upright, on the ground, keeping the heading
  }
  if (typeof d.t === 'number') game.time = d.t;
  const s = game.survival;
  if (s && d.survival) {
    Object.assign(s, { fuel: d.survival.fuel, health: d.survival.health, warmth: d.survival.warmth });
  }
  if (d.inventory) {
    Object.assign(game.inventory, d.inventory);
    if (d.inventory.fuelTaken === undefined) game.inventory.fuel = Math.min(20, (d.inventory.fuel || 0) * 20);   // older saves counted full cans
  }
  if (game.player && d.player) Object.assign(game.player, d.player);
  if (d.objective && game.objective) game.events.emit('restoreObjective', { phase: d.objective, index: d.objectiveIndex, meatAtStart: d.objectiveMeatAtStart, fuelAtStart: d.inventory?.fuelTaken === undefined ? 0 : d.objectiveFuelAtStart });
  game.survival?.toast?.('Kayıt yüklendi');
}
