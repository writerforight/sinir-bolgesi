// P: pause menu with graphics quality, mouse sensitivity and a new-game button.
const KEY = 'sinir-bolgesi-settings';

export function init(game) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
  game.settings = { quality: saved.quality || 'high', sens: saved.sens || 1, zombies: saved.zombies || 'night' };

  const el = document.createElement('div');
  el.id = 'pause';
  el.innerHTML = `<div class="card">
    <h2>DURAKLATILDI</h2>
    <label>Grafik <select id="q"><option value="high">Yüksek (gölgeler)</option><option value="low">Düşük (hızlı)</option></select></label>
    <label>Zombiler <select id="zmb"><option value="night">Geceleri</option><option value="always">Her zaman</option><option value="off">Kapalı</option></select></label>
    <label>Fare hassasiyeti <input id="sens" type="range" min="0.3" max="2.5" step="0.1"></label>
    <div class="row"><button id="resume">Devam (P)</button><button id="newgame" class="secondary">Yeni oyun</button></div>
    <p class="keys">W/S/A/D sür · Boşluk el freni · F in/bin · Sağ tık nişan/dürbün · Sol tık ateş · V birinci/üçüncü şahıs · R düzelt/şarjör · E al/pişir/doldur · Tab harita · M müzik</p>
  </div>`;
  document.body.appendChild(el);
  const q = el.querySelector('#q'), sens = el.querySelector('#sens');
  q.value = game.settings.quality; sens.value = game.settings.sens;
  const zmb = el.querySelector('#zmb');
  zmb.value = game.settings.zombies;
  zmb.addEventListener('change', () => { game.settings.zombies = zmb.value; store(); });
  apply(game);

  const store = () => localStorage.setItem(KEY, JSON.stringify(game.settings));
  q.addEventListener('change', () => { game.settings.quality = q.value; apply(game); store(); });
  sens.addEventListener('input', () => { game.settings.sens = +sens.value; store(); });
  const toggle = on => {
    game.paused = on ?? !game.paused;
    el.classList.toggle('open', game.paused);
    if (game.paused) document.exitPointerLock?.();
  };
  el.querySelector('#resume').addEventListener('click', () => toggle(false));
  el.querySelector('#newgame').addEventListener('click', () => {
    game.started = false;                       // keep beforeunload from saving again
    localStorage.removeItem('sinir-bolgesi-save-v1');
    location.reload();
  });
  addEventListener('keydown', e => { if (e.code === 'KeyP' && game.started) toggle(); });
}

function apply(game) {
  const high = game.settings.quality === 'high';
  const r = game.renderer;
  r.shadowMap.enabled = high;
  r.setPixelRatio(high ? Math.min(devicePixelRatio, 1.25) : 0.8);
  r.setSize(innerWidth, innerHeight);
  game.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
}
