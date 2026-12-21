const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (from, to, amount) => from + (to - from) * amount;

export function init(game) {
  const canvas = game.renderer.domElement;
  const vignette = document.createElement('div');
  Object.assign(vignette.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '2',
    background: 'radial-gradient(ellipse at center, transparent 48%, rgba(0, 0, 0, 0.18) 100%)',
  });
  document.body.appendChild(vignette);

  game.grade = {
    canvas,
    vignette,
    values: { sepia: 0, saturation: 1, brightness: 1, contrast: 1, hue: 0 },
    applied: null,
    vignetteAlpha: 0.18,
  };
}

export function update(game, dt) {
  const grade = game.grade;
  if (!grade) return;

  const weather = game.weather || {};
  const daylight = clamp(Number.isFinite(weather.daylight) ? weather.daylight : 0.5, 0, 1);
  const storm = clamp(Number.isFinite(weather.storm) ? weather.storm : 0, 0, 1);
  const golden = daylight >= 0.2 && daylight <= 0.7
    ? clamp(1 - Math.abs(daylight - 0.45) / 0.25, 0, 1)
    : 0;
  const night = 1 - clamp((daylight - 0.05) / 0.25, 0, 1);
  const day = clamp((daylight - 0.2) / 0.5, 0, 1);

  const target = {
    sepia: 0.12 * golden,
    saturation: 1 + 0.05 * day - 0.15 * night,
    brightness: 1 + 0.03 * golden - 0.05 * night + 0.05 * storm,
    contrast: 1 + 0.04 * day + 0.08 * night - 0.05 * storm,
    hue: -8 * night,
  };
  const alpha = 1 - Math.exp(-Math.max(0, dt) * 3);
  for (const key of Object.keys(target)) {
    grade.values[key] = lerp(grade.values[key], target[key], alpha);
  }
  grade.vignetteAlpha = lerp(grade.vignetteAlpha, lerp(0.45, 0.18, daylight), alpha);
  grade.vignette.style.background = `radial-gradient(ellipse at center, transparent 48%, rgba(0, 0, 0, ${grade.vignetteAlpha.toFixed(3)}) 100%)`;

  if (game.settings?.quality === 'low') {
    if (grade.applied !== 'none') {
      grade.canvas.style.filter = 'none';
      grade.applied = 'none';
    }
    return;
  }

  const v = grade.values;
  const next = `sepia(${v.sepia.toFixed(3)}) saturate(${v.saturation.toFixed(3)}) brightness(${v.brightness.toFixed(3)}) contrast(${v.contrast.toFixed(3)}) hue-rotate(${v.hue.toFixed(2)}deg)`;
  if (grade.applied === null || Math.abs(v.sepia - (grade.last?.sepia ?? -1)) > 0.01 ||
      Math.abs(v.saturation - (grade.last?.saturation ?? -1)) > 0.01 ||
      Math.abs(v.brightness - (grade.last?.brightness ?? -1)) > 0.01 ||
      Math.abs(v.contrast - (grade.last?.contrast ?? -1)) > 0.01 ||
      Math.abs(v.hue - (grade.last?.hue ?? -1)) > 0.01) {
    grade.canvas.style.filter = next;
    grade.applied = next;
    grade.last = { ...v };
  }
}
