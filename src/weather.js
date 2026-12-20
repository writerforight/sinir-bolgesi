import * as THREE from 'three';

// A 15 minute day. Starting late in the afternoon makes one day/night transition
// visible in a short session while keeping changes slow enough not to distract.
const DAY_SECONDS = 1800;
const START_PHASE = 0.42;
const stormPulse = t => {
  const cycle = ((t % 210) + 210) % 210;
  if (cycle < 45 || cycle > 155) return 0;
  const inRamp = cycle < 70 ? (cycle - 45) / 25 : cycle > 130 ? (155 - cycle) / 25 : 1;
  const eased = THREE.MathUtils.smoothstep(inRamp, 0, 1);
  return eased * (0.78 + 0.22 * Math.sin(cycle * 0.09));
};

export function init(game) {
  const w = game.world;
  const dayColor = new THREE.Color('#a9c1d5');
  const duskColor = new THREE.Color('#bd8d6c');
  const nightColor = new THREE.Color('#17283a');
  const fogColor = new THREE.Color();
  const baseFog = new THREE.Color('#dfe6ee');
  const daylightFog = new THREE.Color('#ced9e4');
  const nightFog = new THREE.Color('#1b2b3c');
  game.weather = {
    ...(game.weather || {}),
    snow: 0.12,
    wind: new THREE.Vector3(1.2, 0, 0.7),
    daylight: 0.58,
    hour: 16,
    storm: 0,
    visibility: 1,
    timeOfDay: 0.67,
    sunDir: new THREE.Vector3(-0.88, 0.48, 0.16),
  };
  const windowMaterials = [];
  for (const cab of w.cabins || []) cab.obj.traverse(o => {
    if (o.isMesh && o.material?.emissive) windowMaterials.push(o.material);
  });
  game.events.on('weather', data => {
    if (data?.storm) game.events.emit('hint', { text: 'Kar fırtınası yaklaşıyor; görüş ve yol tutuşu düşecek.' });
  });
  game.world.weatherState = { stormPulse };
  game._weather = { dayColor, duskColor, nightColor, fogColor, baseFog, daylightFog, nightFog, windowMaterials, previousNight: false, previousStorm: 0, skyColor: new THREE.Color() };
  game.events.emit('weather', { initialized: true });
  game._weatherNightChanged = false;
}

export function update(game, dt) {
  const w = game.world, state = game._weather, weather = game.weather;
  if (!w?.sun || !state) return;
  const phase = ((START_PHASE + game.time / DAY_SECONDS) % 1 + 1) % 1;
  const sunAngle = phase * Math.PI * 2;
  const elevation = Math.sin(sunAngle);
  const daylight = THREE.MathUtils.smoothstep(elevation, -0.18, 0.24);
  const dusk = 1 - THREE.MathUtils.smoothstep(Math.abs(elevation), 0.05, 0.42);
  weather.daylight = daylight;
  weather.hour = (phase * 24 + 6) % 24;
  weather.timeOfDay = (phase + 0.25) % 1;
  weather.sunDir.set(Math.cos(sunAngle), Math.max(0.08, elevation), Math.sin(sunAngle) * 0.35).normalize();

  const pulse = stormPulse(game.time);
  weather.storm = pulse;
  weather.snow = 0.14 + pulse * 0.78;
  const windPower = 1.2 + pulse * 5.2;
  weather.wind.set(Math.cos(game.time * 0.013) * windPower, 0, Math.sin(game.time * 0.013) * windPower);
  weather.visibility = 1 - pulse * 0.48;
  weather.rutGrip = 1 - pulse * 0.24;
  if ((pulse > 0.62) !== (state.previousStorm > 0.62)) game.events.emit('weather', { storm: pulse > 0.62, intensity: pulse });
  state.previousStorm = pulse;

  w.sun.intensity = 0.08 + daylight * 1.95;
  w.hemi.intensity = 0.14 + daylight * 1.04;
  const tint = state.nightColor.clone().lerp(state.duskColor, dusk * (1 - daylight)).lerp(state.dayColor, daylight);
  if (game.scene.background?.isColor) game.scene.background.copy(tint);
  state.skyColor.copy(state.nightColor).lerp(new THREE.Color('#ffe0bd'), dusk * (1 - daylight)).lerp(new THREE.Color('#ffffff'), daylight);
  if (w.sky?.material?.color) w.sky.material.color.copy(state.skyColor);
  state.fogColor.copy(state.nightFog).lerp(state.baseFog, daylight).lerp(state.daylightFog, dusk * 0.24);
  const density = pulse;
  if (game.scene.fog) {
    game.scene.fog.color.copy(state.fogColor);
    game.scene.fog.near = 60 - density * 28;
    game.scene.fog.far = 420 - density * 245;
  }
  for (const mat of state.windowMaterials) mat.emissiveIntensity = 0.25 + (1 - daylight) * 2.4;
  const night = daylight < 0.23;
  if (night !== state.previousNight) {
    state.previousNight = night;
    game._weatherNightChanged = night;
    game.events.emit('night', { active: night, hour: weather.hour });
  }
}
