// Character LOD: far characters (beyond the fog) are hidden, and only near ones cast shadows.
// Each skinned character costs ~14k triangles and two draw calls (four with shadows).
const FAR = 200, SHADOW = 35;
const tick = (obj, d, alive = true) => {
  if (!obj) return;
  obj.visible = alive && d < FAR;
  const cast = d < SHADOW;
  if (obj.userData._cast !== cast) { obj.userData._cast = cast; obj.traverse(o => { if (o.isSkinnedMesh) o.castShadow = cast; }); }
};
export function update(game) {
  const c = game.camera.position;
  for (const s of game.military?.soldiers || []) tick(s.root, s.root.position.distanceTo(c));
  for (const n of game.npcs?.list || []) if (!n.riding) tick(n.obj, n.obj.position.distanceTo(c));
  for (const z of game.zombies?.list || []) if (z.state !== 'dormant') tick(z.g, z.pos.distanceTo(c));
}
