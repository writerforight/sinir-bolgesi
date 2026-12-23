import * as THREE from 'three';

// Modules load in this order. Each exports init(game) and optionally update(game, dt).
// A module that fails to load is skipped, so one broken file does not stop the game.
const MODULES = ['animstyle', 'world', 'landmarks', 'poi', 'station', 'weather', 'aurora', 'skyfx', 'vehicle', 'drivetrain', 'player', 'weapons', 'tracks', 'survival', 'fuelling', 'cabin', 'camera', 'viewmodel', 'hud', 'compass', 'camp', 'npcs', 'trader', 'campgrow', 'map', 'wildlife', 'zombies', 'military', 'lore', 'birds', 'particles', 'snowfall', 'treefx', 'lightshafts', 'weaponbar', 'vehicledamage', 'frostfx', 'drift', 'hordes', 'garage', 'wrecks', 'save', 'menu', 'traffic', 'postfx', 'samples', 'lodcull', 'audio', 'zombieaudio', 'enginesound'];

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 900);

function makeEvents() {
  const map = new Map();
  return {
    on(name, fn) { (map.get(name) || map.set(name, []).get(name)).push(fn); },
    emit(name, data) { for (const fn of map.get(name) || []) { try { fn(data); } catch (e) { console.error(name, e); } } },
  };
}

const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const game = {
  THREE, scene, camera, renderer,
  events: makeEvents(),
  input: { down: code => keys.has(code) },
  time: 0,
  started: false,
  weather: { snow: 0.6, wind: new THREE.Vector3(2.5, 0, 1.0) },
  modules: [],
};
window.game = game; // for debugging in the console

addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

for (const name of MODULES) {
  try {
    const mod = await import(`./${name}.js?v=${Date.now()}`); // cache-bust during development
    if (mod.init) await mod.init(game);
    game.modules.push({ name, mod });
  } catch (e) {
    console.warn(`module ${name} skipped:`, e.message);
  }
}

// static batching: merge every group flagged userData.static into one mesh per material
const { bake } = await import('./bake.js');
for (const o of [...scene.children]) if (o.userData.static) bake(o);

const go = document.getElementById('go');
go.disabled = false; if (go.textContent === 'Yükleniyor…') go.textContent = 'Başla';   // save.js may have named it "Devam et"
go.addEventListener('click', () => {
  document.getElementById('start').style.display = 'none';
  game.started = true;
  game.events.emit('start');
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  if (!game.paused) game.time += dt;
  for (const { name, mod } of game.modules) {
    if (!mod.update || (game.paused && name !== 'menu' && name !== 'audio' && name !== 'enginesound')) continue;   // music keeps playing in the pause menu
    try { mod.update(game, dt); } catch (e) { console.error(name, e); mod.update = null; }
  }
  // a render error must never freeze the game: log it once, fall back to a plain render
  try { if (game.render) game.render(); else renderer.render(scene, camera); }
  catch (e) {
    if (!game._renderErr) { game._renderErr = true; console.error('render error (falling back):', e); }
    try { renderer.setRenderTarget(null); renderer.render(scene, camera); } catch { /* next frame */ }
  }
});

// GPU reset (driver timeout, out of memory): save, tell the player, reload cleanly
renderer.domElement.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  try { game.save?.(); } catch { /* ignore */ }
  const m = document.createElement('div');
  m.textContent = 'Grafik sürücüsü sıfırlandı — oyun kaydedildi, yeniden yükleniyor…';
  m.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#05080ce6;color:#e8eef6;font:16px system-ui;z-index:99';
  document.body.appendChild(m);
  setTimeout(() => location.reload(), 2500);
});
