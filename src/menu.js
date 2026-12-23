import { STYLES, ANIMS } from './postfx.js';

// Pause menu with sections: Devam · Görünüm · Ses · Oynanış · Kontroller · Kayıt.
// Opens with P or Esc (also when the mouse lock is released while on foot).
const KEY = 'sinir-bolgesi-settings';
const TABS = [['devam', 'Devam'], ['gorunum', 'Görünüm'], ['ses', 'Ses'], ['oynanis', 'Oynanış'], ['kontroller', 'Kontroller'], ['kayit', 'Kayıt']];
const CONTROLS = [
  ['W A S D', 'sür / yürü'], ['Shift', 'koş'], ['Boşluk', 'el freni'], ['T', 'kontak: basılı tut = marş, çalışırken = kapat'], ['L / H', 'farlar / korna'], ['F', 'araçtan in / yakındaki araca bin'],
  ['Fare', 'bak (tıkla: fareyi kilitle)'], ['Sol tık', 'ateş / balta savur'], ['Sağ tık', 'nişan · tüfekte dürbün, diğerlerinde gez-arpacık'],
  ['1–5, tekerlek', 'silah değiştir'], ['R', 'şarjör / aracı düzelt'], ['E', 'al, topla, kurtar, takas, pişir, sefer'],
  ['E / Q basılı', 'benzin: bidona çek, depoya boşalt, pompadan doldur'], ['G', 'yoldaşa emir'], ['V', 'birinci / üçüncü şahıs · araçta: içeriden / dışarıdan'], ['Tab', 'harita'], ['K', 'görünüm paneli'], ['M', 'müzik aç/kapat'], ['P / Esc', 'bu menü'],
];

export function init(game) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
  game.settings = Object.assign({ quality: 'high', sens: 1, zombies: 'night', zombiesDay: 'none', dawnRetreat: true, fov: 60, ignition: 'manual', cockpit: false, mirror: true, volume: { master: 1, music: 1, ambience: 1 } }, game.settings || {}, saved);
  const S = game.settings;
  const store = () => localStorage.setItem(KEY, JSON.stringify({ quality: S.quality, sens: S.sens, zombies: S.zombies, zombiesDay: S.zombiesDay, dawnRetreat: S.dawnRetreat, fov: S.fov, ignition: S.ignition, cockpit: S.cockpit, mirror: S.mirror, volume: S.volume }));
  game.saveSettings = store;

  const css = document.createElement('style');
  css.textContent = `
  #pause{position:fixed;inset:0;display:none;place-items:center;background:#05080cb8;color:#e8eef6;z-index:15;font:14px system-ui}
  #pause.open{display:grid}
  #pause .win{width:min(760px,92vw);height:min(500px,86vh);display:grid;grid-template-columns:190px 1fr;background:#0e141bf2;border:1px solid #ffffff1f;border-radius:12px;overflow:hidden;box-shadow:0 20px 60px #000c}
  #pause nav{background:#0a0f14;padding:22px 0;display:flex;flex-direction:column}
  #pause nav h2{margin:0 22px 18px;font-size:14px;letter-spacing:.35em;color:#ffb454}
  #pause nav button{background:none;border:0;color:#cfd8e3;text-align:left;padding:11px 22px;font-size:15px;cursor:pointer;border-left:3px solid transparent}
  #pause nav button:hover{background:#ffffff08}
  #pause nav button.on{color:#fff;border-left-color:#ffb454;background:#ffb45414}
  #pause section{display:none;padding:24px 28px;overflow:auto} #pause section.on{display:block}
  #pause h3{margin:0 0 14px;font-size:13px;letter-spacing:.25em;color:#ffb454}
  #pause .opt{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:9px 0;border-bottom:1px solid #ffffff10}
  #pause input[type=range]{accent-color:#ffb454;width:200px} #pause select{background:#1a222c;color:#e8eef6;border:1px solid #ffffff2a;border-radius:6px;padding:5px 8px}
  #pause .card{display:block;width:100%;text-align:left;background:#ffffff0a;border:1px solid transparent;color:inherit;border-radius:8px;padding:9px 12px;margin:6px 0;cursor:pointer}
  #pause .card b{display:block} #pause .card small{opacity:.65} #pause .card.on{border-color:#ffb454;background:#ffb4541a}
  #pause .chips{display:flex;gap:8px;margin:6px 0 14px} #pause .chips button{flex:1;padding:8px;border-radius:7px;border:1px solid #ffffff22;background:#ffffff0a;color:inherit;cursor:pointer}
  #pause .chips button.on{border-color:#ffb454;background:#ffb4541a}
  #pause .big{display:block;width:100%;padding:12px;margin:8px 0;border-radius:8px;border:0;font-size:15px;cursor:pointer;background:#e8eef6;color:#111}
  #pause .big.ghost{background:transparent;color:#e8eef6;border:1px solid #ffffff33} #pause .big.warn{background:transparent;color:#ff8a7a;border:1px solid #ff8a7a66}
  #pause table{width:100%;border-collapse:collapse} #pause td{padding:7px 4px;border-bottom:1px solid #ffffff10} #pause td:first-child{color:#ffb454;white-space:nowrap;width:130px}
  #pause .stat{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px} #pause .stat div{background:#ffffff0a;border-radius:8px;padding:10px} #pause .stat b{display:block;font-size:20px}`;
  document.head.appendChild(css);

  const el = document.createElement('div');
  el.id = 'pause';
  el.innerHTML = `<div class="win">
    <nav><h2>DURAKLATILDI</h2>${TABS.map(([id, n]) => `<button data-tab="${id}">${n}</button>`).join('')}</nav>
    <div class="body">
      <section data-sec="devam">
        <h3>SINIR BÖLGESİ</h3>
        <div class="stat"><div><small>Gün</small><b id="st-day">1</b></div><div><small>Saat</small><b id="st-hour">—</b></div><div><small>Sefer</small><b id="st-obj">—</b></div></div>
        <div class="stat"><div><small>Et / Post</small><b id="st-inv">0 / 0</b></div><div><small>Odun</small><b id="st-wood">0</b></div><div><small>Yoldaş</small><b id="st-comp">0</b></div></div>
        <button class="big" data-act="resume">Devam et</button>
        <button class="big ghost" data-act="look">Görünüm paneli (canlı önizleme)</button>
      </section>
      <section data-sec="gorunum">
        <h3>GÖRSEL ÜSLUP</h3>
        ${Object.entries(STYLES).map(([id, s]) => `<button class="card" data-style="${id}"><b>${s.name}</b><small>${s.desc}</small></button>`).join('')}
        <h3 style="margin-top:16px">ANİMASYON</h3>
        <div class="chips">${Object.entries(ANIMS).map(([f, n]) => `<button data-anim="${f}">${n}</button>`).join('')}</div>
        <div class="opt"><span>Çözünürlük <small id="resv"></small></span><input id="m-res" type="range" min="0.2" max="1" step="0.05"></div>
        <div class="opt"><span>Gölgeler</span><select id="m-q"><option value="high">Açık</option><option value="low">Kapalı (hızlı)</option></select></div>
        <div class="opt"><span>Görüş açısı (FOV) <small id="fovv"></small></span><input id="m-fov" type="range" min="50" max="85" step="1"></div>
      </section>
      <section data-sec="ses">
        <h3>SES</h3>
        <div class="opt"><span>Genel</span><input data-vol="master" type="range" min="0" max="1" step="0.05"></div>
        <div class="opt"><span>Müzik</span><input data-vol="music" type="range" min="0" max="1" step="0.05"></div>
        <div class="opt"><span>Motor ve araç</span><input data-vol="engine" type="range" min="0" max="1" step="0.05"></div>
        <div class="opt"><span>Ortam (rüzgâr, uzak sesler)</span><input data-vol="ambience" type="range" min="0" max="1" step="0.05"></div>
        <p style="opacity:.6;font-size:12px">M tuşu müziği anında açıp kapatır.</p>
      </section>
      <section data-sec="oynanis">
        <h3>OYNANIŞ</h3>
        <div class="opt"><span>Zombiler</span><select id="m-z"><option value="night">Geceleri</option><option value="always">Her zaman</option><option value="off">Kapalı</option></select></div>
        <div class="opt"><span>Gündüz zombileri</span><select id="m-zd"><option value="none">Yok</option><option value="few">Birkaç başıboş</option><option value="many">Çok</option></select></div>
        <div class="opt"><span>Şafakta kara gömülsünler</span><select id="m-dr"><option value="1">Evet</option><option value="0">Hayır, sabah da kalsınlar</option></select></div>
        <div class="opt"><span>Fare hassasiyeti <small id="sensv"></small></span><input id="m-sens" type="range" min="0.3" max="2.5" step="0.1"></div>
        <div class="opt"><span>Kontak</span><select id="m-ign"><option value="manual">Elle (T basılı tut)</option><option value="auto">Otomatik (gaza basınca)</option></select></div>
        <div class="opt"><span>Araç kamerası</span><select id="m-cab"><option value="0">Dışarıdan</option><option value="1">İçeriden</option></select></div>
        <div class="opt"><span>Canlı dikiz aynası</span><select id="m-mir"><option value="1">Açık</option><option value="0">Kapalı (hızlı)</option></select></div>
        <div class="opt"><span>Birinci şahıs görünüm</span><select id="m-fps"><option value="0">Kapalı</option><option value="1">Açık</option></select></div>
      </section>
      <section data-sec="kontroller"><h3>KONTROLLER</h3><table>${CONTROLS.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></section>
      <section data-sec="kayit">
        <h3>KAYIT</h3>
        <p style="opacity:.7">Oyun 15 saniyede bir kendiliğinden kaydedilir.</p>
        <button class="big" data-act="save">Şimdi kaydet</button>
        <button class="big warn" data-act="new">Yeni oyun (kaydı sil)</button>
      </section>
    </div></div>`;
  document.body.appendChild(el);
  const $ = q => el.querySelector(q);

  const showTab = id => {
    el.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === id));
    el.querySelectorAll('[data-sec]').forEach(s => s.classList.toggle('on', s.dataset.sec === id));
  };
  const sync = () => {
    const L = game.look;
    if (L) {
      el.querySelectorAll('[data-style]').forEach(b => b.classList.toggle('on', b.dataset.style === L.style));
      el.querySelectorAll('[data-anim]').forEach(b => b.classList.toggle('on', +b.dataset.anim === L.anim));
      const r = L.res ?? STYLES[L.style].res; $('#m-res').value = r; $('#resv').textContent = Math.round(r * 100) + '%';
    }
    $('#m-q').value = S.quality; $('#m-fov').value = S.fov; $('#fovv').textContent = S.fov + '°';
    $('#m-z').value = S.zombies; $('#m-zd').value = S.zombiesDay; $('#m-dr').value = S.dawnRetreat === false ? '0' : '1'; $('#m-sens').value = S.sens; $('#sensv').textContent = (+S.sens).toFixed(1) + '×';
    $('#m-ign').value = S.ignition; $('#m-cab').value = game.player?.cockpit ? '1' : '0'; $('#m-mir').value = S.mirror ? '1' : '0';
    $('#m-fps').value = game.player?.fps ? '1' : '0';
    el.querySelectorAll('[data-vol]').forEach(i => { i.value = S.volume[i.dataset.vol] ?? 1; });
    // status
    const w = game.weather || {};
    $('#st-day').textContent = 1 + Math.floor((game.time || 0) / 900);
    $('#st-hour').textContent = w.hour != null ? String(Math.floor(w.hour)).padStart(2, '0') + ':00' : '—';
    $('#st-obj').textContent = game.objective ? `${(game.objective.index ?? 0) + 1}/7` : '—';
    const inv = game.inventory || {};
    $('#st-inv').textContent = `${inv.meat || 0} / ${inv.hide || 0}`; $('#st-wood').textContent = inv.wood || 0;
    $('#st-comp').textContent = game.npcs?.companions?.length || 0;
  };
  const open = on => {
    if (!game.started) return;
    game.paused = on;
    el.classList.toggle('open', on);
    if (on) { document.exitPointerLock?.(); sync(); showTab('devam'); }
  };
  game.menu = { open: () => open(true), close: () => open(false) };

  el.addEventListener('click', e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.tab) showTab(t.dataset.tab);
    if (t.dataset.style && game.look) { game.look.style = t.dataset.style; game.look.res = null; game.look.apply(); sync(); }
    if (t.dataset.anim && game.look) { game.look.anim = +t.dataset.anim; game.look.apply(); sync(); }
    const act = t.dataset.act;
    if (act === 'resume') open(false);
    if (act === 'look') { open(false); game.openLook?.(); }
    if (act === 'save') { game.save?.(); game.survival?.toast?.('Kaydedildi'); }
    if (act === 'new') { game.started = false; localStorage.removeItem('sinir-bolgesi-save-v1'); location.reload(); }
  });
  $('#m-res').addEventListener('input', e => { if (game.look) { game.look.res = +e.target.value; game.look.apply(); sync(); } });
  $('#m-q').addEventListener('change', e => { S.quality = e.target.value; apply(game); store(); });
  $('#m-fov').addEventListener('input', e => { S.fov = +e.target.value; store(); sync(); });
  $('#m-z').addEventListener('change', e => { S.zombies = e.target.value; store(); });
  $('#m-zd').addEventListener('change', e => { S.zombiesDay = e.target.value; store(); });
  $('#m-dr').addEventListener('change', e => { S.dawnRetreat = e.target.value === '1'; store(); });
  $('#m-sens').addEventListener('input', e => { S.sens = +e.target.value; store(); sync(); });
  $('#m-ign').addEventListener('change', e => { S.ignition = e.target.value; store(); });
  $('#m-cab').addEventListener('change', e => { game.cabin?.set(game, e.target.value === '1'); });
  $('#m-mir').addEventListener('change', e => { S.mirror = e.target.value === '1'; store(); });
  $('#m-fps').addEventListener('change', e => { if (game.player) game.player.fps = e.target.value === '1'; });
  el.querySelectorAll('[data-vol]').forEach(i => i.addEventListener('input', () => { S.volume[i.dataset.vol] = +i.value; game.audioCtl?.set(i.dataset.vol, +i.value); store(); }));

  addEventListener('keydown', e => {
    if (!game.started) return;
    if (e.code === 'KeyP' || (e.code === 'Escape' && el.classList.contains('open'))) open(!el.classList.contains('open'));
    else if (e.code === 'Escape' && !document.pointerLockElement) open(true);
  });
  // Esc while the mouse is locked only releases the lock: treat that as "pause" when on foot
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && game.player?.onFoot && game.started && !game._unlockQuiet) open(true);
  });
  apply(game);
}

function apply(game) {
  const r = game.renderer;
  r.shadowMap.enabled = game.settings.quality === 'high';
  game.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
}

export function update(game) {
  // FOV setting is the base for the chase/third-person camera when nothing else drives it
  if (game.settings?.fov && game.camera.userData.baseFov !== game.settings.fov) game.camera.userData.baseFov = game.settings.fov;
}
