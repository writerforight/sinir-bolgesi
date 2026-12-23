// Ignition, engine speed and gearbox. stepEngine() is plain maths (tested in tools/arac-test.mjs);
// init/update connect it to the game. Runs right after vehicle.js.
// Hold T: turn the key and crank. T while running: switch off. L: lights. H: horn.
export const IDLE = 780, REDLINE = 5200, CRANK_RPM = 175;
export const RATIOS = [21, 12.5, 8.3, 5.9, 4.4], REVERSE = 19;     // total ratio, engine to wheel
const WHEEL_R = 0.42, SHIFT_TIME = 0.36;

export function makeEngine() {
  return {
    on: false, key: 0,                 // key: 0 off · 1 contact · 2 start
    cranking: false, crank: 0, hold: 0, latch: false, accT: 0,
    rpm: 0, gear: 0, shift: 0, shiftTo: 0, cool: 0, neutralT: 0,
    load: 0, power: 0, temp: 0, rough: 0, limiter: 0, dry: 0, clock: 0,
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// i: { key, auto, throttle, speed, slip, grounded, fuel, health, cold }  → list of event names
export function stepEngine(e, i, dt) {
  const ev = [];
  const thr = Math.abs(i.throttle);
  e.clock += dt;
  e.rough = clamp((50 - i.health) / 50, 0, 1) * 0.8;

  // ---- key ----
  if (!i.key && !(i.auto && thr > 0.3)) e.latch = false;
  const turning = !e.latch && (i.key || (i.auto && thr > 0.3 && !e.on));
  if (e.on) {
    if (i.key && !e.latch) { e.latch = true; stop(e, ev, 'off'); e.key = 0; }
  } else if (turning) {
    if (e.hold === 0) { if (e.key === 0) ev.push('key'); e.key = 1; }
    e.hold += dt; e.accT = 0;
    if (e.hold > 0.28) {
      if (!e.cranking) { e.cranking = true; e.crank = 0; e.key = 2; ev.push('crank'); }
      if (i.fuel > 0) e.crank += dt;
      const need = 0.55 + (1 - e.temp) * (0.35 + 0.75 * (i.cold || 0)) + (i.health < 30 ? 1.1 : 0);
      if (e.crank >= need) {
        e.on = true; e.cranking = false; e.hold = 0; e.key = 1; e.latch = true; e.dry = 0;
        e.flare = 1; ev.push('catch');
      } else if (e.hold > 4 && !e.warned) { e.warned = true; ev.push(i.fuel > 0 ? 'nocatch' : 'nofuel'); }
    }
  } else {
    if (e.cranking) { e.cranking = false; ev.push(e.hold < 4 ? 'short' : 'release'); }
    if (e.key === 2) e.key = 1;
    e.hold = 0; e.warned = false;
    if (e.key === 1 && (e.accT += dt) > 8) { e.key = 0; ev.push('key'); }     // forgotten contact goes off
  }

  // ---- out of fuel: cough, then die ----
  if (e.on && i.fuel <= 0) { e.dry += dt; e.rough = 1; if (e.dry > 1.6) stop(e, ev, 'stall'); }

  // ---- gearbox ----
  const v = Math.abs(i.speed);
  e.cool = Math.max(0, e.cool - dt);
  if (e.shift > 0) {
    const before = e.shift;
    e.shift = Math.max(0, e.shift - dt);
    if (before > SHIFT_TIME / 2 && e.shift <= SHIFT_TIME / 2) e.gear = e.shiftTo;
    if (e.shift === 0) e.cool = 0.45;
  } else if (e.on) {
    let to = e.gear;
    if (i.throttle < -0.1 && i.speed < 1) to = -1;
    else if (i.throttle > 0.1 && e.gear <= 0 && i.speed > -1) to = 1;
    else if (v < 0.5 && thr < 0.05) { e.neutralT += dt; if (e.neutralT > 0.6) to = 0; }
    else {
      e.neutralT = 0;
      if (e.gear > 0 && i.grounded && e.cool === 0) {
        const r = wheelRpm(v, e.gear);
        if (e.gear < RATIOS.length && r > lerp(2300, 3500, thr)) to = e.gear + 1;
        else if (e.gear > 1 && r < lerp(1150, 1500, thr)) to = e.gear - 1;
      }
    }
    if (to !== e.gear) { e.shiftTo = to; e.shift = SHIFT_TIME; ev.push('shift'); }
  }

  // ---- engine speed ----
  e.limiter = Math.max(0, e.limiter - dt);
  if (e.on) {
    let target, rate;
    const wobble = Math.sin(e.clock * 5.1) * 9 + Math.sin(e.clock * 12.7) * 6 + e.rough * Math.sin(e.clock * 23) * 90;
    const idle = IDLE + (1 - e.temp) * 170 + wobble;                          // fast idle while cold
    if (e.shift > 0) { target = Math.max(idle, e.shiftTo ? wheelRpm(v, e.shiftTo) : idle); rate = 7; }
    else if (e.gear !== 0 && i.grounded) { target = Math.max(wheelRpm(v, e.gear), idle + thr * 1100) + i.slip * thr * 1300; rate = 9; }
    else { target = idle + thr * 4600; rate = thr > 0.1 ? 4 : 2.4; }
    if (e.flare > 0) { target = Math.max(target, 1550); e.flare -= dt * 2.6; rate = 9; }
    if (e.dry > 0) target *= 0.75;
    e.rpm += (target - e.rpm) * Math.min(1, dt * rate);
    if (e.rpm > REDLINE) { e.rpm = REDLINE - 120; e.limiter = 0.07; }
  } else if (e.cranking) e.rpm += (CRANK_RPM * (i.cold ? 1 - 0.18 * i.cold * (1 - e.temp) : 1) - e.rpm) * Math.min(1, dt * 9);
  else e.rpm = Math.max(0, e.rpm - (e.rpm * 2.4 + 140) * dt);

  const cut = e.shift > 0 ? 0.2 : e.limiter > 0 ? 0 : 1;
  e.power = e.on ? cut * (1 - 0.25 * e.rough) : 0;
  e.load += ((e.on ? thr * cut : 0) - e.load) * Math.min(1, dt * 12);
  e.temp = clamp(e.temp + (e.on ? 0.009 + 0.012 * e.load : -0.002) * dt, 0, 1);
  return ev;
}

export function wheelRpm(v, gear) { return v / WHEEL_R * (gear < 0 ? REVERSE : RATIOS[gear - 1] || 0) * 9.549; }

function stop(e, ev, why) {
  e.on = false; e.gear = 0; e.shift = 0; e.hold = 0; e.crank = 0; e.accT = 0; e.dry = 0; e.flare = 0;
  ev.push(why);
}

// ---------------- game side ----------------
const TOAST = {
  short: 'Motor almadı — T’yi basılı tut', nocatch: 'Motor zor alıyor, bırakma…', nofuel: 'Marş dönüyor ama depoda yakıt yok',
  stall: 'Motor stop etti — T ile yeniden çalıştır',
};

export function init(game) {
  const v = game.vehicle, e = v.engine = makeEngine();
  v.drivePower = 0; v.lightMode = 'auto'; v.horn = false;
  const ui = document.createElement('div');
  ui.id = 'engine-ui';
  ui.innerHTML = '<b>P</b><i><u></u></i><span></span>';
  document.body.appendChild(ui);
  const css = document.createElement('style');
  css.textContent = `#engine-ui{position:fixed;left:18px;bottom:22px;display:none;grid-template-columns:auto 150px;align-items:center;gap:4px 12px;color:#fff;font:13px system-ui;text-shadow:0 1px 3px #000c;pointer-events:none}
  #engine-ui b{font-size:30px;line-height:1;min-width:24px;text-align:center;font-variant-numeric:tabular-nums}
  #engine-ui i{display:block;height:7px;border-radius:4px;background:#0006;overflow:hidden}#engine-ui u{display:block;height:100%;width:0;background:#f1f4f8}
  #engine-ui.red u{background:#ff5a36}#engine-ui span{grid-column:1/3;color:#ffd89a}body:not(.coarse) #engine-ui.cockpit b,body:not(.coarse) #engine-ui.cockpit i{display:none}`;
  document.head.appendChild(css);
  e.ui = { root: ui, gear: ui.querySelector('b'), bar: ui.querySelector('u'), text: ui.querySelector('span'), last: '' };
  game.events.on('impact', d => {
    if (e.on && !d?.foot && d?.strength > 0.8) { const ev = []; stop(e, ev, 'stall'); e.key = 1; ev.forEach(n => emit(game, n)); }
  });
  addEventListener('keydown', k => {
    if (k.code !== 'KeyL' || k.repeat || !game.started || game.paused || game.player?.onFoot) return;
    v.lightMode = { auto: 'on', on: 'off', off: 'auto' }[v.lightMode];
    game.events.emit('engine', { state: 'switch' });
    game.survival?.toast?.({ auto: 'Farlar: otomatik', on: 'Farlar: açık', off: 'Farlar: kapalı' }[v.lightMode]);
  });
}

function emit(game, name) {
  game.events.emit('engine', { state: name });
  if (TOAST[name]) game.survival?.toast?.(TOAST[name]);
}

export function update(game, dt) {
  const v = game.vehicle, e = v?.engine;
  if (!e || !game.started) return;
  const seated = !game.player?.onFoot, s = game.survival;
  const slip = v.wheels.reduce((a, w) => a + (w.onGround ? w.slip : 0), 0) / 4;
  const events = stepEngine(e, {
    key: seated && game.input.down('KeyT'), auto: seated && game.settings?.ignition === 'auto',
    throttle: v.throttle, speed: v.speed * 38 / (v.spec?.vmax || 38), slip, grounded: v.wheels.some(w => w.onGround),
    fuel: s?.fuel ?? 50, health: s?.health ?? 100, cold: 1 - (game.weather?.daylight ?? 1) * 0.6,
  }, dt);
  for (const n of events) emit(game, n);
  if (events.includes('catch') || e.cranking && Math.random() < dt * 6) {      // grey puff from the tailpipe
    const ex = v.body.userData.exhaust;
    if (ex) game._particleEmit?.(ex.clone().applyMatrix4(v.body.matrixWorld), e.on ? 14 : 2, [0.3, 0.32, 0.35], 0.35, 2);
  }
  v.drivePower = e.power;
  v.rpm = clamp((e.rpm - IDLE) / (REDLINE - IDLE), 0, 1);
  v.horn = seated && game.input.down('KeyH') && !game.paused;

  // ---- small readout ----
  const ui = e.ui;
  ui.root.style.display = seated ? 'grid' : 'none';
  const g = !e.on ? 'P' : e.gear === 0 ? 'N' : e.gear < 0 ? 'R' : String(e.gear);
  const text = e.on ? '' : e.cranking ? 'Marş basıyor…' : 'Kontak: T’yi basılı tut';
  const state = g + text + !!game.player?.cockpit + (e.rpm > 4600);
  if (state !== ui.last) {
    ui.last = state; ui.gear.textContent = g; ui.text.textContent = text;
    ui.root.className = (game.player?.cockpit ? 'cockpit ' : '') + (e.rpm > 4600 ? 'red' : '');
  }
  ui.bar.style.width = (e.rpm / REDLINE * 100).toFixed(0) + '%';
}
