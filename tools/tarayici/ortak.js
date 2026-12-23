// shared by the browser tests (prepended by tools/test.mjs)
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'HATA ') + name + (info !== '' ? '  [' + info + ']' : '')); };
await evalJs(`document.getElementById('go').click(); await new Promise(r=>setTimeout(r,1200)); game.paused=true; window.K=new Set(); game.input.down=c=>K.has(c); window.T=game.THREE;
window.step=(n,only,dt=1/60)=>{for(let i=0;i<n;i++){game.time+=dt;for(const {name,mod} of game.modules) if(mod.update&&(!only||only.includes(name))) mod.update(game,dt)}};
window.key=c=>dispatchEvent(new KeyboardEvent('keydown',{code:c})); window.flat=game.world.road.points[60]; return 1`);
const done = () => { const bad = logs.filter(l => /error|skipped|unavailable/i.test(l)); check('konsolda hata yok', !bad.length, bad.slice(0, 3).join(' | ')); if (failed) throw new Error(failed + ' test başarısız'); };
