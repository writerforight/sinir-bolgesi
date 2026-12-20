import * as THREE from 'three';

// A compact expedition loop: visit the nearest outpost, collect its radio log,
// then make it back to the starting camp.
export function init(game) {
  const { world, scene } = game;
  const origin = new THREE.Vector3(0, world.heightAt(0, 0), 0);
  const cabins = [...(world.cabins || [])].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  const site = cabins.find(c => Math.hypot(c.x, c.z) > 30) || cabins[0] || { x: 90, z: -30, y: world.heightAt(90, -30) };
  const target = new THREE.Vector3(site.x, site.y, site.z);
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.13, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffb454' }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.35;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.75, 12, 8, 1, true), new THREE.MeshBasicMaterial({ color: '#ffb454', transparent: true, opacity: 0.32, depthWrite: false }));
  beam.position.y = 6;
  marker.add(ring, beam);
  marker.position.copy(target);
  scene.add(marker);

  const panel = document.createElement('div');
  panel.id = 'expedition';
  panel.innerHTML = '<strong>SEFER: ESKİ RÖLE</strong><span>En yakın terk edilmiş kulübede sinyal kaydını bul.</span><small>İşaretli noktaya sür ve E’ye bas.</small><b class="drive">0 <em>km/sa</em></b>';
  document.body.appendChild(panel);
  let phase = 'outbound', lastInteract = false, hintUntil = 0;
  game.objective = { phase, target, origin };
  game.events.on('impact', e => {
    if (e?.strength > 0.68) showHint('Sert darbe! Aracı kayalardan uzak tut.');
  });
  function showHint(text) {
    const small = panel.querySelector('small');
    if (small) small.textContent = text;
    hintUntil = game.time + 3;
  }
  function update(g, dt) {
    const v = g.vehicle;
    if (!v?.body) return;
    const p = v.body.position;
    const d = Math.hypot(p.x - target.x, p.z - target.z);
    const speed = Math.round(Math.abs(v.speed || 0) * 3.6);
    panel.querySelector('.drive').innerHTML = `${speed} <em>km/sa</em>`;
    const home = Math.hypot(p.x, p.z);
    const interact = g.input.down('KeyE');
    if (interact && !lastInteract) {
      if (phase === 'outbound' && d < 12) {
        phase = 'return';
        marker.visible = false;
        g.objective.phase = phase;
        showHint('Sinyal kaydı alındı. Kampa dön!');
        g.events.emit('objective', { phase, name: 'Eski röle', pos: target });
      } else if (phase === 'return' && home < 14) {
        phase = 'done';
        g.objective.phase = phase;
        showHint('Sefer tamamlandı. Yeni bölge haritada işaretlendi.');
        g.events.emit('objective', { phase, name: 'Eski röle', pos: origin });
      } else showHint('Etkileşim için hedefe biraz daha yaklaş.');
    }
    lastInteract = interact;
    marker.rotation.y += dt * 0.65;
    marker.position.y = target.y + Math.sin(g.time * 2) * 0.25;
    const small = panel.querySelector('small');
    if (game.time > hintUntil) {
      if (phase === 'outbound') panel.querySelector('span').textContent = `Röleye ${Math.round(d)} m · hedef işaretine yaklaş.`;
      else if (phase === 'return') panel.querySelector('span').textContent = `Kampa ${Math.round(home)} m · kaydı teslim et.`;
      else panel.querySelector('span').textContent = 'Keşif tamamlandı · bölgede serbestçe dolaşabilirsin.';
      if (small) small.textContent = phase === 'done' ? 'WASD ile sürüş · E ile etkileşim' : 'E: hedefi al / seferi tamamla';
    }
  }
  game._hudUpdate = update;
}

export function update(game, dt) { game._hudUpdate?.(game, dt); }
