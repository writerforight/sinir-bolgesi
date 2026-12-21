// Animation style: poses update at a chosen rate (stop-motion "on twos") while positions stay smooth.
// game.anim.gate(obj, dt) → dt to animate with now, or 0 to hold the current pose this frame.
// fps 0 = fluid. Set from the "Görünüm" panel (postfx.js).
export function init(game) {
  const acc = new WeakMap();
  game.anim = {
    fps: 12,
    gate(obj, dt) {
      const f = game.anim.fps;
      if (!f) return dt;
      const a = (acc.get(obj) ?? Math.random() / f) + dt;   // random start so not everyone steps together
      if (a >= 1 / f) { acc.set(obj, 0); return a; }
      acc.set(obj, a); return 0;
    },
  };
}
