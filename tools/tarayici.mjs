// Headless browser check: node tools/tarayici.mjs <script.js> [out-dir]
// The script body runs in node with: evalJs(expr), shot(name), sleep(ms), logs (console errors and warnings).
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const code = readFileSync(process.argv[2], 'utf8'), out = process.argv[3] || '.';
const port = 9400 + Math.floor(Math.random() * 400), dir = mkdtempSync(join(tmpdir(), 'oyun-test-'));
const gl = process.env.GPU ? ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const ch = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, ...gl, `--window-size=${process.env.SIZE || '960,540'}`, '--mute-audio', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
// hard limit: a stuck page must not leave a browser behind
const LIMIT = +(process.env.LIMIT || 75) * 1000;
setTimeout(() => { console.error('FAIL time limit', LIMIT / 1000, 's', logs.slice(0, 5)); ch.kill('SIGKILL'); process.exit(2); }, LIMIT).unref();
const logs = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, code2 = 0;
for (let i = 0; i < 60 && !ws; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const p = l.find(t => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch { /* not up yet */ } await sleep(250); }
if (ws.readyState !== 1) await new Promise(r => { ws.onopen = r; });
let id = 0; const pend = new Map();
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) logs.push(d.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 600));
  if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 600));
};
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval'); return r.result?.result?.value; };
const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 75 }); writeFileSync(join(out, name + '.jpg'), Buffer.from(s.result.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8123/index.html?test=1' });
try {
  await evalJs(`for (let i = 0; i < 400 && !(window.game && game.modules.some(m => m.name === 'audio') && document.getElementById('go')); i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 1500));`);
  await new (Object.getPrototypeOf(async () => {}).constructor)('evalJs', 'shot', 'sleep', 'logs', code)(evalJs, shot, sleep, logs);
} catch (e) { console.error('FAIL', e.message); code2 = 1; }
ws.close(); ch.kill(); await sleep(500);
try { rmSync(dir, { recursive: true, force: true }); } catch { /* chrome still closing */ }
process.exit(code2);
