// Runs every test: node tools/test.mjs [filter]. Pure maths in parallel, browser tests two at a time (weak GPU).
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const here = new URL('.', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'oyun-testler-')), out = process.env.OUT || dir, only = process.argv[2] || '';
const pure = ['sim-test', 'silah-test', 'zombi-ses-test', 'motor-ses-test', 'arac-test', 'yakit-test'].map(n => ({ name: n, args: ['--experimental-default-type=module', here + n + '.mjs'] }));
const web = [['suru', {}], ['arac', { KINDS: 'pickup,mini,sedan' }], ['arac', { KINDS: 'suv,van,ambulance' }], ['arac', { KINDS: 'truck,delivery,firetruck' }], ['nisan', { MODE: 'fp' }], ['nisan', { MODE: '3p', PART: '0' }], ['nisan', { MODE: '3p', PART: '1' }], ['ses', {}], ['yakit', {}]].map(([f, env], i) => {
  const js = join(dir, i + '-' + f + '.js'); writeFileSync(js, readFileSync(here + 'tarayici/ortak.js', 'utf8') + readFileSync(here + 'tarayici/' + f + '.js', 'utf8'));
  return { name: f + ' ' + Object.values(env).join(' '), args: [here + 'tarayici.mjs', js, out], env };
});
let bad = 0;
const run = t => new Promise(res => { const c = spawn('node', t.args, { env: { ...process.env, ...t.env } }); let s = ''; c.stdout.on('data', d => { s += d; }); c.stderr.on('data', d => { s += d; }); c.on('close', code => { if (code) bad++; console.log(`\n== ${t.name}: ${code ? 'BAŞARISIZ' : 'geçti'}\n${s.trim().split('\n').slice(-25).join('\n')}`); res(); }); });
const pool = async (list, n) => { const q = list.filter(t => t.name.includes(only)); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await run(q.shift()); })); };
const timed = web.filter(t => t.name.startsWith('suru'));      // measures frame cost: needs the machine to itself
await pool(pure, 4); await pool(web.filter(t => !timed.includes(t)), +(process.env.JOBS || 3)); await pool(timed, 1);
rmSync(dir, { recursive: true, force: true });
console.log(bad ? `\n${bad} test grubu başarısız` : '\nHepsi geçti'); process.exit(bad ? 1 : 0);
