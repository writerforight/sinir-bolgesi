import * as THREE from 'three';

// A small readable hunting sandbox. Deer flee from vehicle/footstep noise;
// wolves become bolder at night. Hit spheres are exposed to player.js.
const rand = (() => { let s = 271828; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();
const _v = new THREE.Vector3();

export function init(game) {
  const { world, scene } = game;
  const mat = {
    deer: new THREE.MeshStandardMaterial({ color: '#936041', roughness: 0.95, flatShading: true }),
    deerDark: new THREE.MeshStandardMaterial({ color: '#4d382b', roughness: 1, flatShading: true }),
    cream: new THREE.MeshStandardMaterial({ color: '#eee1c9', roughness: 1, flatShading: true }),
    wolf: new THREE.MeshStandardMaterial({ color: '#424d58', roughness: 1, flatShading: true }),
    wolfDark: new THREE.MeshStandardMaterial({ color: '#232a31', roughness: 1, flatShading: true }),
  };
  const animals = [];
  const deerSpawns = [[54, -34], [62, -29], [48, -42], [67, -39]];
  const stand = world.landmarks?.stand;
  if (stand) deerSpawns.push([stand.x + 23, stand.z - 13], [stand.x + 28, stand.z + 7], [stand.x + 17, stand.z + 18]);
  deerSpawns.forEach((p, i) => animals.push(makeAnimal(game, 'deer', p[0], p[1], i === 0, mat)));
  animals.push(makeAnimal(game, 'wolf', -108, 94, false, mat), makeAnimal(game, 'wolf', -116, 100, false, mat));
  const targets = animals.map(a => a.target);
  game.wildlife = { animals, targets, carcasses: [], notice: '' };

  const note = document.createElement('div');
  note.id = 'wildlife-note'; document.body.appendChild(note);
  let hintUntil = 0, lastE = false;
  const say = (text, duration = 3.2) => { game.wildlife.notice = text; hintUntil = game.time + duration; };
  game.events.on('shot', e => {
    const origin = e?.origin || e?.point;
    if (!origin) return;
    for (const a of animals) {
      if (a.state === 'dead') continue;
      const d = a.position.distanceTo(origin);
      if (a.kind === 'deer' && d < 60) {
        a.state = 'flee'; a.fleeTimer = 8; a.dir.set(a.position.x - origin.x, 0, a.position.z - origin.z).normalize();
      } else if (a.kind === 'wolf' && d < 70) {
        a.state = 'retreat'; a.fleeTimer = 4; a.dir.set(a.position.x - origin.x, 0, a.position.z - origin.z).normalize();
      }
    }
    if (e.hit) {
      const dead = animals.find(a => a.state === 'dead' && !a.harvested && a.position.distanceTo(e.point) < 6);
      if (dead) say('Av tamamlandı. Karkasa yaklaş ve E ile topla.');
    } else say('Silah sesi yayıldı; yakındaki hayvanlar ürktü.');
  });
  game.events.on('wildlife', e => {
    if (e.kind === 'deer' && e.state === 'flee') say('Geyikler motor/koşu sesinden ürktü. Yavaş yaklaş.');
    if (e.kind === 'wolf' && e.state === 'stalk') say('Kurtlar yakında. Silahı hazırla veya araca dön.');
  });

  function update(g, dt) {
    const player = g.player;
    const onFoot = Boolean(player?.onFoot);
    const p = onFoot ? player.position : g.vehicle?.body.position;
    if (!p) return;
    const speed = onFoot ? (player.running ? 6.4 : player.moving ? 3.2 : 0) : Math.abs(g.vehicle?.speed || 0);
    const noisy = speed > (onFoot ? 2.4 : 3.0);
    const daylight = g.weather?.daylight ?? 0.6;

    for (const a of animals) {
      const previousPosition = a.position.clone();
      const d = Math.hypot(p.x - a.position.x, p.z - a.position.z);
      if (a.kind === 'deer' && a.state !== 'dead') {
        if (d < (onFoot ? (player.running ? 28 : 19) : 28) && noisy && (a.state === 'idle' || a.state === 'alert')) {
          a.state = 'flee'; a.fleeTimer = 8;
          a.dir.set(a.position.x - p.x, 0, a.position.z - p.z).normalize();
          for (const herdMate of animals) if (herdMate.kind === 'deer' && herdMate !== a && herdMate.state === 'idle' && herdMate.position.distanceTo(a.position) < 24) {
            herdMate.state = 'flee'; herdMate.fleeTimer = 7; herdMate.dir.copy(a.dir).applyAxisAngle(_v.set(0, 1, 0), (rand() - .5) * .8);
          }
          g.events.emit('wildlife', { kind: 'deer', state: 'flee', distance: d });
        }
        if (d < 40 && !noisy && a.state === 'idle') a.state = 'alert';
        if (d > 52 && a.state === 'alert') a.state = 'idle';
        if ((a.state === 'flee' || a.state === 'wounded') && a.fleeTimer > 0) {
          a.fleeTimer -= dt;
          const runSpeed = a.state === 'wounded' ? 4.5 : 8;
          a.position.addScaledVector(a.dir, dt * runSpeed);
          a.position.y = world.heightAt(a.position.x, a.position.z);
          faceDirection(a.group, a.dir);
          if (a.fleeTimer <= 0) a.state = a.health < 2 ? 'wounded' : 'idle';
        }
      } else if (a.kind === 'wolf' && a.state !== 'dead') {
        if (daylight < 0.25 && d < 62 && a.state === 'idle') {
          a.state = 'stalk';
          g.events.emit('wildlife', { kind: 'wolf', state: 'stalk', distance: d });
        } else if (daylight > 0.42 && a.state === 'stalk') a.state = 'idle';
        if (a.state === 'stalk' && d < 42) {
          const toward = _v.set(p.x - a.position.x, 0, p.z - a.position.z).normalize();
          if (d > 2.5) a.position.addScaledVector(toward, dt * (onFoot ? 3.8 : 1.8));
          let bit = false;
          if (onFoot && d < 2.7 && a.attackCooldown <= 0) {
            a.attackCooldown = 2.6; bit = true;
            a.lungeT = 0.18;
            player.damage?.(15, 'wolf');
            g.events.emit('wildlife', { kind: 'wolf', state: 'bite', distance: d });
            g.survival?.toast?.('Kurt ısırdı — kampa kaç!');
          }
          a.attackCooldown = Math.max(0, a.attackCooldown - dt);
          if (bit) { a.state = 'retreat'; a.fleeTimer = 2.5; a.dir.copy(toward).negate(); }
          a.position.y = world.heightAt(a.position.x, a.position.z);
          faceDirection(a.group, toward);
        } else if (a.state === 'retreat' && a.fleeTimer > 0) {
          a.fleeTimer -= dt; a.position.addScaledVector(a.dir, dt * 6);
          if (a.fleeTimer <= 0) a.state = 'stalk';
        }
      }
      if (a.state !== 'dead') {
        a.group.position.copy(a.position);
        a.trackAcc = (a.trackAcc || 0) + dt;
        if (a.trackAcc > 2.3 && (a.state !== 'idle' || d < 35)) {
          const yaw = Math.atan2(-a.dir.z, a.dir.x);
          g.tracks?.add?.(a.position.x, a.position.z, yaw, a.kind === 'deer' ? 'hoof' : 'paw');
          a.trackAcc = 0;
        }
        const fleeing = a.state === 'flee' || a.state === 'wounded' || a.state === 'retreat';
        const poseDt = g.anim?.gate ? g.anim.gate(a, dt) : dt;
        if (poseDt > 0) {
          const baseY = a.kind === 'deer' ? 1.05 : 0.72;
          const speedNow = a.position.distanceTo(previousPosition) / Math.max(dt, 0.0001);
          const strideLength = a.kind === 'deer' ? 1.1 : 0.9;
          a.stepPhase += speedNow / strideLength * poseDt * Math.PI * 2;
          const running = speedNow > 4;
          if (speedNow > 0.08) a.idleSettle = 0;
          else if (a.idleSettle < 3) a.idleSettle++;
          for (let i = 0; i < a.legs.length; i++) {
            const leg = a.legs[i];
            const front = leg.position.x > 0;
            const left = leg.position.z < 0;
            const phase = running ? (front ? 0 : Math.PI) : ((front === left) ? 0 : Math.PI);
            const amplitude = speedNow > 0.08 ? (running ? 0.72 : 0.42) : 0;
            const swing = amplitude * Math.sin(a.stepPhase + phase + a.legOffsets[i]);
            const targetSwing = speedNow > 0.08 || a.idleSettle >= 3 ? swing : leg.rotation.z * (1 - 1 / (4 - a.idleSettle));
            leg.rotation.z += (targetSwing - leg.rotation.z) * Math.min(1, poseDt * 5);
          }
          if (a.lungeT > 0) a.lungeT = Math.max(0, a.lungeT - poseDt);
          const bounce = running ? Math.abs(Math.sin(a.stepPhase * 2)) * 0.13 : (fleeing ? Math.abs(Math.sin(a.stepPhase * 2)) * 0.04 : 0);
          a.body.position.y = baseY + bounce + Math.sin(g.time * 1.5 + a.position.x) * 0.012;
          a.body.rotation.z = (running ? Math.sin(a.stepPhase) * 0.07 : 0) + (a.lungeT > 0 ? -a.lungeT : 0);
        }
        if (poseDt > 0 && a.headGroup) {
          if (a.kind === 'deer' && a.state === 'idle') {
            a.grazeTimer -= dt;
            if (a.grazeTimer <= 0) { a.grazing = !a.grazing; a.grazeTimer = a.grazing ? 2 + rand() * 3 : 1.5 + rand() * 3.5; }
            a.headGroup.rotation.z += ((a.grazing ? 0.55 : Math.sin(g.time * 0.8 + a.position.z) * 0.06) - a.headGroup.rotation.z) * Math.min(1, dt * 2);
            a.headGroup.rotation.y = Math.sin(g.time * 0.65 + a.position.x) * (a.grazing ? 0.015 : 0.12);
          } else {
            const low = a.kind === 'wolf' && a.state === 'stalk';
            a.headGroup.rotation.z = fleeing ? Math.sin(a.stepPhase) * 0.06 : (a.state === 'alert' ? -0.08 : low ? 0.3 : Math.sin(g.time * 1.1 + a.position.z) * 0.025);
            a.headGroup.rotation.y = 0;
            a.body.position.y -= low ? 0.12 : 0;
            a.body.rotation.z -= low ? 0.08 : 0;
          }
        }
      }
      if (a.state === 'dead' && a.deathT !== null) {
        const deathDt = g.anim?.gate ? g.anim.gate(a, dt) : dt;
        if (deathDt <= 0) { a.target.center.set(a.position.x, a.position.y + (a.kind === 'deer' ? 1.15 : 0.78), a.position.z); continue; }
        a.deathT = Math.min(0.6, a.deathT + deathDt);
        const t = a.deathT / 0.6, eased = 1 - Math.pow(1 - t, 3);
        a.group.rotation.z = eased * Math.PI / 2;
        for (const leg of a.legs) leg.rotation.z += ((leg.userData.phase % (Math.PI * 2) < Math.PI ? 0.2 : -0.2) - leg.rotation.z) * Math.min(1, dt * 5);
        if (a.deathT >= 0.6) a.deathT = null;
      }
      a.target.center.set(a.position.x, a.position.y + (a.kind === 'deer' ? 1.15 : 0.78), a.position.z);
    }

    // Harvest one carcass at a time; tap E rather than holding it.
    const eDown = g.input.down('KeyE');
    const eFree = g.time - (g.interactHandled ?? -Infinity) > 0.08;
    if (onFoot && eDown && !lastE && eFree) {
      const carcass = animals.filter(a => a.state === 'dead' && !a.harvested)
        .sort((a, b) => a.position.distanceToSquared(p) - b.position.distanceToSquared(p))[0];
      if (carcass && carcass.position.distanceTo(p) < 3.5) {
        carcass.harvested = true;
        g.interactHandled = g.time;
        carcass.group.visible = false;
        const meat = carcass.kind === 'deer' ? 3 : 2;
        g.inventory.meat = (g.inventory.meat || 0) + meat;
        g.inventory.hide = (g.inventory.hide || 0) + 1;
        say(`${carcass.kind === 'deer' ? 'Geyik' : 'Kurt'} toplandı: +${meat} et, +1 post.`);
        g.survival?.toast?.(`${meat} et, 1 post toplandı`);
        g.events.emit('harvest', { kind: carcass.kind, meat, hide: 1, pos: carcass.position.clone() });
      }
    }
    lastE = eDown;

    const nearest = animals.filter(a => a.state !== 'dead').sort((a, b) => a.position.distanceToSquared(p) - b.position.distanceToSquared(p))[0];
    const nd = nearest?.position.distanceTo(p) ?? Infinity;
    note.textContent = game.time < hintUntil ? game.wildlife.notice : (nd < 30 ? `${nearest.kind === 'deer' ? 'Geyik' : 'Kurt'} · ${Math.round(nd)} m` : '');
    note.style.opacity = nd < 55 || game.time < hintUntil ? '1' : '0';
  }
  game._wildlifeUpdate = update;
}

function makeAnimal(game, kind, x, z, leader, materials) {
  const { world, scene, THREE } = game;
  const group = new THREE.Group();
  const deer = kind === 'deer';
  const coat = deer ? materials.deer : materials.wolf;
  const dark = deer ? materials.deerDark : materials.wolfDark;
  const length = deer ? 1.5 : 1.2;
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.58, 1), coat);
  body.scale.set(length, deer ? 0.82 : 0.72, 0.7); body.position.y = deer ? 1.05 : 0.72;
  body.castShadow = true;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(deer ? 0.16 : 0.18, deer ? 0.28 : 0.23, deer ? 0.7 : 0.45, 6), coat);
  const headGroup = new THREE.Group();
  headGroup.position.set(deer ? 0.46 : 0.36, deer ? 1.22 : 0.85, 0);
  neck.position.set(0, deer ? 0.02 : 0.03, 0); neck.rotation.z = -0.5;
  headGroup.add(neck);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(deer ? 0.29 : 0.24, 1), coat);
  head.position.set(deer ? 0.19 : 0.18, deer ? 0.26 : 0.13, 0);
  head.scale.set(0.8, 0.85, 0.76);
  headGroup.add(head);
  group.add(body, headGroup);
  if (deer) { const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.32, 5), materials.cream); tail.position.set(-0.74, 1.08, 0); tail.rotation.z = Math.PI / 2; group.add(tail); }
  const muzzle = new THREE.Mesh(new THREE.ConeGeometry(deer ? 0.12 : 0.15, 0.35, 5), dark);
  muzzle.position.set(deer ? 0.42 : 0.38, deer ? 0.19 : 0.08, 0); muzzle.rotation.z = -Math.PI / 2; headGroup.add(muzzle);
  if (deer && leader) {
    const antlerMat = new THREE.MeshStandardMaterial({ color: '#ad987c', flatShading: true });
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.75, 5), antlerMat);
      beam.position.set(0.45, 1.83, side * 0.22); beam.rotation.z = -0.5; group.add(beam);
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.38, 5), antlerMat);
      tine.position.set(0.3, 2.08, side * 0.28); tine.rotation.z = 0.1; group.add(tine);
    }
  }
  const legs = [];
  for (const lx of [-0.42, 0.43]) for (const lz of [-0.26, 0.26]) {
    const leg = new THREE.Group();
    leg.position.set(lx, deer ? 0.74 : 0.54, lz);
    leg.userData.phase = (lx > 0 ? 0 : Math.PI) + (lz > 0 ? Math.PI : 0);
    const lengthLeg = deer ? 0.72 : 0.5;
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, lengthLeg, 6), dark);
    upper.position.y = -lengthLeg * 0.5;
    leg.add(upper);
    if (deer) {
      const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.13), dark);
      hoof.position.set(0.02, -lengthLeg + 0.02, 0); leg.add(hoof);
    }
    group.add(leg); legs.push(leg);
  }
  for (const child of group.children) { child.castShadow = true; child.receiveShadow = true; }
  const position = new THREE.Vector3(x, world.heightAt(x, z), z);
  group.position.copy(position); scene.add(group);
  const a = { kind, leader, group, body, headGroup, position, legOffsets: legs.map(() => (rand() - 0.5) * 0.16), idleSettle: 3, state: 'idle', health: deer ? 2 : 3, fleeTimer: 0, grazeTimer: 1 + rand() * 3, grazing: false, lungeT: 0, deathT: null, stepPhase: 0, attackCooldown: 1.5 + rand() * 2, harvested: false, dir: new THREE.Vector3(1, 0, 0), legs, target: null };
  const center = new THREE.Vector3(x, position.y + (deer ? 1.15 : 0.78), z);
  a.target = {
    center, radius: deer ? 0.88 : 0.68, kind, animal: a, alive: true,
    onHit(damage, point, direction) {
      if (a.state === 'dead') return;
      a.health -= damage;
      if (a.health <= 0) {
        a.state = 'dead'; a.deathT = 0; a.target.alive = false; a.group.position.y = world.heightAt(a.position.x, a.position.z) + 0.25;
        game.events.emit('wildlife', { kind, state: 'dead', pos: point.clone() });
      } else {
        a.state = 'wounded'; a.fleeTimer = 7;
        a.dir.copy(direction).negate(); a.dir.y = 0; a.dir.normalize();
        game.events.emit('wildlife', { kind, state: 'wounded', health: a.health, pos: point.clone() });
      }
    },
  };
  return a;
}

function faceDirection(group, dir) {
  // Deer and wolves are authored looking along local +X.
  group.rotation.y = Math.atan2(-dir.z, dir.x);
}

export function update(game, dt) { game._wildlifeUpdate?.(game, dt); }
