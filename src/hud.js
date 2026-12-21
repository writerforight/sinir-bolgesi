import * as THREE from 'three';

// A five-step field journal teaches driving, salvage, hunting, ice and night travel.
const NAMES = ['Eski Röle', 'Hurda Araç', 'Av Kulesi', 'Buz Gölü', 'Gece Kulübesi', 'Kayıp Kurtarılan', 'Uzun Gece', 'Dinleme', 'Karantinanın Ardı', 'Işığın Altında'];
const clampIndex = i => Math.max(0, Math.min(NAMES.length, Number.isInteger(i) ? i : 0));

export function init(game) {
  const { world, scene } = game;
  const origin = new THREE.Vector3(0, world.heightAt(0, 0), 0);
  const cabins = [...(world.cabins || [])];
  const nearest = cabins.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).find(c => Math.hypot(c.x, c.z) > 30) || cabins[0];
  const remote = cabins.slice().sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z))[0] || nearest;
  const target = new THREE.Vector3();
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.13, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffb454' }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.35;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.75, 12, 8, 1, true), new THREE.MeshBasicMaterial({ color: '#ffb454', transparent: true, opacity: 0.32, depthWrite: false }));
  beam.position.y = 6; marker.add(ring, beam); scene.add(marker);

  const panel = document.createElement('div');
  panel.id = 'expedition';
  panel.innerHTML = '<strong>SEFER 1/10 · ESKİ RÖLE</strong><span>İşaretli telsiz direğine git ve sinyal kaydını al.</span><small>Direğe yaklaş ve E’ye bas.</small><b class="drive">0 <em>km/sa</em></b><small class="meta"></small>';
  document.body.appendChild(panel);

  let phase = 'outbound', index = 0, lastInteract = false, hintUntil = 0;
  let meatAtStart = game.inventory?.meat || 0;
  let fuelAtStart = game.inventory?.fuel || 0;
  let companionsAtStart = game.npcs?.companions?.length || 0;
  let nightStarted = false, nightFailed = false;
  const getCamp = () => game.world.camp?.position || origin;
  function missionTarget(i) {
    if (i === 0) return world.landmarks?.mast || nearest;
    if (i === 1) return world.landmarks?.wreck || nearest;
    if (i === 2) return world.landmarks?.stand || nearest;
    if (i === 3 && world.lake) { const x = world.lake.x - world.lake.r - 12, z = world.lake.z; return { x, z, y: world.heightAt(x, z) }; }
    if (i === 4) return remote;
    if (i === 5) return (game.npcs?.list || []).find(n => n.role === 'stranded')?.position || origin;
    if (i === 6) return getCamp();
    if (i === 7) return origin;
    if (i === 8) return (world.pois || []).find(p => p.label === 'KARANTİNA ÜSSÜ')?.position || (world.pois || []).find(p => p.label === 'KARANTİNA ÜSSÜ') || origin;
    if (i === 9 && world.lake) return { x: world.lake.x, z: world.lake.z, y: world.heightAt(world.lake.x, world.lake.z) };
    return origin;
  }
  function syncObjective() {
    index = clampIndex(index);
    phase = index >= NAMES.length ? 'done' : phase;
    const t = missionTarget(index);
    if (t) target.set(t.x, t.level ?? t.y ?? world.heightAt(t.x, t.z), t.z);
    marker.visible = index < NAMES.length && phase === 'outbound';
    marker.position.set(target.x, target.y, target.z);
    if (game.objective) Object.assign(game.objective, { phase, index, target, origin: getCamp(), meatAtStart, fuelAtStart, companionsAtStart, nightStarted, nightFailed });
    const name = index < NAMES.length ? NAMES[index] : 'Serbest Keşif';
    panel.querySelector('strong').textContent = `SEFER ${Math.min(index + 1, NAMES.length)}/${NAMES.length} · ${name.toLocaleUpperCase('tr-TR')}`;
  }
  game.objective = { phase, index, target, origin, marker, meatAtStart };
  syncObjective();
  game.events.on('restoreObjective', e => {
    index = clampIndex(e?.index); phase = e?.phase || 'outbound';
    meatAtStart = Number.isFinite(e?.meatAtStart) ? e.meatAtStart : (game.inventory?.meat || 0);
    fuelAtStart = Number.isFinite(e?.fuelAtStart) ? e.fuelAtStart : (game.inventory?.fuel || 0);
    companionsAtStart = Number.isFinite(e?.companionsAtStart) ? e.companionsAtStart : (game.npcs?.companions?.length || 0);
    nightStarted = Boolean(e?.nightStarted); nightFailed = Boolean(e?.nightFailed);
    syncObjective();
    showHint(phase === 'done' ? 'Sefer zinciri tamam. Serbest keşfe devam et.' : phase === 'return' ? 'Hedef bulundu. Kampa dön.' : 'Görevine devam et.');
  });
  game.events.on('harvest', e => showHint('Av tamamlandı: +' + e.meat + ' et, +' + e.hide + ' post.'));
  game.events.on('impact', e => { if (e?.strength > 0.68) showHint('Sert darbe! Aracı kayalardan uzak tut.'); });
  game.events.on('playerHurt', e => showHint('Yaralandın · sağlık ' + Math.round(e.health) + '/100'));
  game.events.on('playerDown', () => { if (index === 6 && nightStarted) nightFailed = true; });

  function showHint(text) {
    const small = panel.querySelector('small');
    if (small) small.textContent = text;
    hintUntil = game.time + 3;
  }
  function targetHint(g, distance) {
    if (index === 0) return 'Telsiz direğine yaklaş ve E ile kaydı al.';
    if (index === 1) return 'Hurda aracın yanına git; arama için E’ye bas.';
    if (index === 2) return (g.inventory?.meat || 0) <= meatAtStart ? 'Kule çevresindeki geyiklerden birini avla; karkasa E ile yaklaş.' : 'Et bulundu. Kulede E ile avı kaydet.';
    if (index === 3) return 'Buzun üstünden karşı kıyıya geç ve E’ye bas.';
    if (index === 4) return (g.weather?.daylight ?? 1) > 0.23 ? 'Gece olunca uzak kulübeye git; hava kararırken kampta bekle.' : 'Gece kulübesine ulaş ve E ile işareti bırak.';
    if (index === 5) return 'Mahsur kalanı bul, yanına git ve E ile kurtar.';
    if (index === 6) return 'Geceyi kampın yakınında atlat. Ateş zombileri uzak tut.';
    if (index === 7) return 'Vadideki kayıtları bul (E ile oku, J günlük). 5 kayıt.';
    if (index === 8) return 'Üsse fark edilmeden gir; gizli brifingi bul. Gece projektörlerden uzak dur.';
    if (index === 9) return 'Gölün ortasına git ve telsiz kaydını bul.';
    return 'Sefer zinciri tamamlandı.';
  }
  function reward(g, completedIndex) {
    if (g.player) g.player.reserve = Math.min(60, (g.player.reserve || 0) + 2);
    if (g.survival) g.survival.fuel = Math.min(100, g.survival.fuel + 12);
    const items = ['harita notu', 'yakıt ve mermi', 'av kaydı', 'buz geçiş notu', 'kurt bölgesi haritası', 'kurtarılan yol arkadaşı', 'mermi ikmali'];
    if (completedIndex === 6) for (const weapon of Object.values(g.weapons?.state || {})) weapon.reserve = (weapon.reserve || 0) + 15;
    g.events.emit('objective', { phase: 'reward', index: completedIndex, name: NAMES[completedIndex], reward: items[completedIndex] });
    g.survival?.toast?.(`Sefer ödülü: ${items[completedIndex]} · +12 yakıt · +2 mermi`);
  }
  function update(g, dt) {
    const v = g.vehicle;
    if (!v?.body) return;
    if (index === 5 && phase === 'outbound' && (g.npcs?.companions?.length || 0) > companionsAtStart) { phase = 'return'; syncObjective(); showHint('Kayıp bulundu. Kampa dön!'); g.events.emit('objective', { phase, index, name: NAMES[index], pos: target }); }
    if (index === 6 && phase === 'outbound') { const daylight = g.weather?.daylight ?? 1; if (daylight < 0.3) nightStarted = true; if (daylight > 0.6 && nightStarted) { if (!nightFailed) { phase = 'return'; syncObjective(); showHint('Geceyi atlattın. Kampa dön!'); g.events.emit('objective', { phase, index, name: NAMES[index], pos: target }); } else { nightStarted = false; nightFailed = false; showHint('Bayıldın. Yeni bir geceyi dene.'); } } }
    if (index >= 7 && index <= 9 && phase === 'outbound') {
      const lore = g.lore || {};
      const found = [...(lore.found || [])];          // lore.found is a Set of 0-based record ids
      const complete = index === 7 ? (lore.count || 0) >= 5 : index === 8 ? found.includes(7) : found.includes(9);   // record 8 = briefing, record 10 = the radio
      if (complete) {
        const finished = index; index++; phase = index >= NAMES.length ? 'done' : 'outbound'; syncObjective();
        showHint(phase === 'done' ? 'Sefer zinciri tamamlandı.' : `Yeni hedef: ${NAMES[index]}.`);
        g.events.emit('objective', { phase, index, name: NAMES[index] || 'Serbest Keşif', pos: target });
        if (phase === 'done') {
          const finale = document.createElement('div');
          finale.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;opacity:0;display:grid;place-items:center;color:#111;font:600 24px sans-serif;text-align:center;transition:opacity 4s ease;';
          finale.textContent = 'Sınır Bölgesi’nde sabah oldu. Dinlemeyi bıraktılar. Şimdilik.'; document.body.appendChild(finale); requestAnimationFrame(() => { finale.style.opacity = '1'; });
          g.events.emit('finale'); setTimeout(() => { finale.style.opacity = '0'; setTimeout(() => finale.remove(), 4000); }, 4000);
        }
      }
    }
    const camp = getCamp();
    g.objective.origin = camp;
    const p = g.player?.onFoot ? g.player.position : v.body.position;
    const d = Math.hypot(p.x - target.x, p.z - target.z);
    const home = Math.hypot(p.x - camp.x, p.z - camp.z);
    const onFoot = Boolean(g.player?.onFoot);
    const speed = onFoot ? (g.player.moving ? (g.player.running ? 23 : 12) : 0) : Math.round(Math.abs(v.speed || 0) * 3.6);
    panel.querySelector('.drive').innerHTML = `${speed} <em>${onFoot ? 'YAYA' : 'km/sa'}</em>`;
    const carcass = (g.wildlife?.animals || []).some(a => a.state === 'dead' && !a.harvested && a.position.distanceTo(p) < 3.5);
    const fuelCan = (g.survival?.cans || []).some(c => !c.taken && c.mesh.position.distanceTo(p) < 2.8);
    const canRefuel = onFoot && (g.inventory?.fuel || 0) > 0 && p.distanceTo(v.body.position) < 3.5 && (g.survival?.fuel ?? 100) < 99;
    const interact = g.input.down('KeyE');
    const eFree = g.interactHandled !== g.time && g.time - (g.interactHandled ?? -Infinity) > 0.08;
    if (interact && !lastInteract && eFree && !carcass && !fuelCan && !canRefuel && phase !== 'done') {
      if (phase === 'outbound' && d < 12) {
        if (index === 1 && (!onFoot || (g.inventory?.fuel || 0) <= fuelAtStart)) showHint(!onFoot ? 'Araçtan F ile in ve hurda çevresinde yakıt bidonu ara.' : 'Yakıt bidonunu E ile al; sonra hurdayı incele.');
        else if (index === 2 && (g.inventory?.meat || 0) <= meatAtStart) showHint(targetHint(g, d));
        else if (index === 4 && (g.weather?.daylight ?? 1) > 0.23) showHint(targetHint(g, d));
        else {
          g.interactHandled = g.time; phase = 'return'; syncObjective();
          showHint('Hedef kaydedildi. Kampa dön!');
          g.events.emit('objective', { phase, index, name: NAMES[index], pos: target });
        }
      } else if (phase === 'return' && home < 14) {
        g.interactHandled = g.time;
        const finished = index;
        reward(g, finished);
        index++; phase = index >= NAMES.length ? 'done' : 'outbound';
        meatAtStart = g.inventory?.meat || 0;
        fuelAtStart = g.inventory?.fuel || 0;
        companionsAtStart = g.npcs?.companions?.length || 0;
        nightStarted = false; nightFailed = false;
        syncObjective();
        showHint(phase === 'done' ? 'Sefer zinciri tamam! Serbest keşfe devam et.' : `Ödül alındı. Yeni hedef: ${NAMES[index]}.`);
        g.events.emit('objective', { phase, index, name: NAMES[index] || 'Serbest Keşif', pos: target });
      } else if (d < 40) showHint(targetHint(g, d));
    }
    lastInteract = interact;
    marker.rotation.y += dt * 0.65;
    marker.position.y = target.y + Math.sin(g.time * 2) * 0.25;
    if (game.time > hintUntil) {
      const description = phase === 'return' ? `Kampa ${Math.round(home)} m · kaydı teslim et.` : phase === 'done' ? 'Sefer zinciri tamamlandı · bölgede serbest keşfet.' : `${Math.round(d)} m · ${targetHint(g, d)}`;
      panel.querySelector('span').textContent = description;
      panel.querySelector('small').textContent = carcass ? 'E: karkası topla' : fuelCan ? 'E: yakıt bidonunu al' : canRefuel ? 'E: depoyu +35 doldur' : (phase === 'return' ? 'E: sefer ödülünü al' : phase === 'done' ? 'F: araçtan in · TAB: harita' : 'E: hedefi kaydet');
      const weather = g.weather || {};
      const hour = Number.isFinite(weather.hour) ? String(Math.floor(weather.hour)).padStart(2, '0') + ':00' : '';
      panel.querySelector('.meta').textContent = hour + ' · ' + (weather.storm > .6 ? 'KAR FIRTINASI' : weather.snow > .65 ? 'YOĞUN KAR' : 'KARLI') + ' · ET ' + (g.inventory?.meat || 0) + ' · POST ' + (g.inventory?.hide || 0);
    }
  }
  game._hudUpdate = update;
}

export function update(game, dt) { game._hudUpdate?.(game, dt); }
