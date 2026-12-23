const MODE = process.env.MODE || 'fp';
await evalJs(`game.settings.zombies='off'; window.B=['player','weapons','camera','viewmodel','world']; key('KeyF'); await new Promise(r=>setTimeout(r,200)); window.P=game.player; P.onFoot=true; P.position.set(flat.x,game.world.heightAt(flat.x,flat.z),flat.z); step(20);
 window.chest=()=>{P.model.updateMatrixWorld(true);const q=P.rig.bones.chest.getWorldQuaternion(new T.Quaternion());const b=P.model.getWorldQuaternion(new T.Quaternion()).invert();return b.multiply(q)}; return 1`);
const GUNS = ['rifle', 'shotgun', 'pistol', 'crossbow'];
if (MODE === 'fp') for (const [i, g] of GUNS.entries()) {
  const r = await evalJs(`key('Digit${i + 1}'); P.fps=true; P.aiming=false; step(60,B); const V=game.viewmodel; const f0=V.camera.fov, s0=V.rig.root.scale.x; P.aiming=true; let worst=0; const pr=k=>{const R=V.rig;R.root.updateMatrixWorld(true);const v=R.root.localToWorld(R.spec[k].clone()).applyMatrix4(V.camera.matrixWorldInverse);return Math.atan2(Math.hypot(v.x,v.y),-v.z)*57.3}; step(80,B); V.camera.updateMatrixWorld(true);
    for(const pt of [0,.7,-.7]){P.pitch=pt;step(60,B);for(let k=0;k<30;k++){step(1,B);worst=Math.max(worst,pr('front'))}} P.pitch=0;step(60,B); const still=worst; P.ammo=5; game.events.emit('fired',{}); let kick=0; for(let k=0;k<12;k++){step(1,B);kick=Math.max(kick,pr('front'))} step(150,B); return {id:V.rig.id,ads:V.ads,still,kick,after:pr('front'),fov:V.camera.fov-f0,scale:V.rig.root.scale.x-s0,cam:game.camera.fov}`);
  check(g + ': arpacık nişanda ortada', r.id === g && r.ads === 1 && r.still < 0.35, `en çok ${r.still.toFixed(3)}° sapma`);
  check(g + ': nişan silahın biçimini bozmaz', r.fov === 0 && r.scale === 0, `silah merceği sabit, dünya ${r.cam.toFixed(0)}°`);
  check(g + ': teper ve aynı yere döner', r.kick > 0.3 && r.after < 0.35, `${r.kick.toFixed(1)}° → ${r.after.toFixed(3)}°`);
  await sleep(500); await shot('nisan_fp_' + g);
} else for (const [i, g] of GUNS.entries()) {
  if (process.env.PART && i % 2 !== +process.env.PART) continue;
  const r = await evalJs(`key('Digit${i + 1}'); P.fps=false; P.aiming=true; const res=[]; const run=(name,pitch,keys,shoot)=>{K.clear();for(const k of keys)K.add(k);P.pitch=pitch;step(90,B);const q0=chest();let w=0,j=0,last=q0;for(let i=0;i<150;i++){if(shoot&&i%40===0){P.ammo=5;game.events.emit('fired',{})}step(1,B);const q=chest();w=Math.max(w,q.angleTo(q0)*57.3);j=Math.max(j,q.angleTo(last)*57.3);last=q}res.push([name,w,j])};
    for(const p of [0,.5,-.5]) run('dur '+p,p,[]); run('yürü .5',.5,['KeyW']); run('yan -.5',-.5,['KeyA']); run('ateş .3',.3,[],true); K.clear(); return res`);
  const w = r.reduce((a, b) => (b[1] > a[1] ? b : a));
  check(g + ': üst gövde dönmüyor (6 durum, 2,5 sn)', w[1] < 25, `en çok ${w[1].toFixed(1)}° (${w[0]}) · dururken ${Math.max(...r.slice(0, 3).map(x => x[1])).toFixed(1)}°`);
  await sleep(500); await shot('nisan_3p_' + g);
}
done();
