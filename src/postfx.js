import * as THREE from 'three';

// Look & feel: the scene renders into a deliberately small target, then one full-screen shader
// applies a style. Pick it live in the "Görünüm" panel (title screen button, pause menu, or K).
export const STYLES = {
  orijinal: { name: 'Orijinal',            desc: 'Temiz, aydınlık, tam çözünürlük.',                                   res: 1.0 },
  belgesel: { name: 'Soğuk belgesel',      desc: 'Solgun mavi-gri, film greni, sisli ufuk. Bulunmuş bir kamera kaydı.', res: 0.6 },
  ps1:      { name: 'Retro PS1 korku',     desc: 'İri pikseller, renk bantlı dithering, tekinsiz.',                     res: 0.3 },
  murekkep: { name: 'Mürekkep · tek renk', desc: 'Siyah-beyaz kontur, kâğıt tonu; sadece kırmızı kalır.',               res: 0.55 },
  gece:     { name: 'Gece mavisi',         desc: 'Her şey laciverte boğulur, sadece sıcak ışıklar parlar.',              res: 0.5 },
};
const IDS = Object.keys(STYLES);
export const ANIMS = { 0: 'Akıcı · doğal', 12: '12 fps · adımlı', 8: '8 fps · ürkütücü' };
const KEY = 'sinir-bolgesi-look';

const frag = /* glsl */`
uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime; uniform int uStyle;
varying vec2 vUv;
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime*7.0) * 43758.5453); }
float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
float bayer(vec2 p){ // 4x4 ordered dither
  int x = int(mod(p.x,4.0)), y = int(mod(p.y,4.0)); int i = x + y*4;
  int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return float(m[i])/16.0 - 0.5; }
void main(){
  vec2 uv = vUv; vec3 c = texture2D(tDiffuse, uv).rgb;
  float vig = smoothstep(0.95, 0.25, length(uv - 0.5));
  if (uStyle == 1) {            // cold documentary
    vec3 ca = vec3(texture2D(tDiffuse, uv + vec2(0.0012,0)).r, c.g, texture2D(tDiffuse, uv - vec2(0.0012,0)).b);
    float l = luma(ca);
    c = mix(vec3(l), ca, 0.45);
    c = c * vec3(0.9, 0.98, 1.06) * 0.95 + vec3(0.055, 0.065, 0.08);   // lifted blacks: dark, never pitch black
    c += (rnd(uv * uRes) - 0.5) * 0.09;
    c *= mix(0.65, 1.0, vig);
  } else if (uStyle == 2) {     // PS1 horror
    c = pow(c, vec3(1.15)) * 0.9;
    c += bayer(uv * uRes) * (1.0/12.0);
    c = floor(c * 12.0 + 0.5) / 12.0;
    c *= mix(0.6, 1.0, vig);
  } else if (uStyle == 3) {     // ink, one accent colour
    vec2 px = 1.0 / uRes;
    float tl=luma(texture2D(tDiffuse,uv+px*vec2(-1,1)).rgb), t=luma(texture2D(tDiffuse,uv+px*vec2(0,1)).rgb), tr=luma(texture2D(tDiffuse,uv+px*vec2(1,1)).rgb);
    float l=luma(texture2D(tDiffuse,uv+px*vec2(-1,0)).rgb), r=luma(texture2D(tDiffuse,uv+px*vec2(1,0)).rgb);
    float bl=luma(texture2D(tDiffuse,uv+px*vec2(-1,-1)).rgb), b=luma(texture2D(tDiffuse,uv+px*vec2(0,-1)).rgb), br=luma(texture2D(tDiffuse,uv+px*vec2(1,-1)).rgb);
    float gx = -tl-2.0*l-bl+tr+2.0*r+br, gy = -tl-2.0*t-tr+bl+2.0*b+br;
    float edge = smoothstep(0.18, 0.5, length(vec2(gx,gy)));
    float L = luma(c);
    float tone = floor(L * 4.0 + bayer(uv*uRes)*0.6 + 0.5) / 4.0;
    vec3 paper = mix(vec3(0.08,0.07,0.07), vec3(0.93,0.9,0.84), tone);
    float red = smoothstep(0.18, 0.35, c.r - max(c.g, c.b));   // keep strong reds
    c = mix(paper, vec3(0.75,0.08,0.06) * (0.6 + L), red);
    c = mix(c, vec3(0.05), edge * 0.9);
    c *= mix(0.75, 1.0, vig);
  } else if (uStyle == 4) {     // night blue + warm practicals
    float L = luma(c);
    float warm = smoothstep(0.05, 0.25, c.r - c.b) * smoothstep(0.25, 0.6, L);
    vec3 cold = vec3(0.10, 0.16, 0.30) * (0.35 + L * 1.4);
    c = mix(cold, c * vec3(1.25, 1.0, 0.75), warm);
    c += (rnd(uv * uRes) - 0.5) * 0.05;
    c *= mix(0.35, 1.0, vig);
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export function init(game) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
  const look = game.look = { style: saved.style || 'belgesel', anim: saved.anim ?? 12, res: saved.res ?? null };
  const r = game.renderer;
  const rt = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uStyle: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: frag, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene2 = new THREE.Scene(); scene2.add(quad);
  const cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function resize() {
    const scale = look.res ?? STYLES[look.style].res;
    const w = Math.max(160, Math.round(innerWidth * scale)), h = Math.max(90, Math.round(innerHeight * scale));
    rt.setSize(w, h); mat.uniforms.uRes.value.set(w, h);
  }
  look.apply = () => {
    mat.uniforms.uStyle.value = IDS.indexOf(look.style);
    resize();
    if (game.anim) game.anim.fps = look.anim;
    localStorage.setItem(KEY, JSON.stringify({ style: look.style, anim: look.anim, res: look.res }));
    panelSync();
  };
  addEventListener('resize', resize);

  // the main loop calls game.render() when present
  game.render = () => {
    mat.uniforms.uTime.value = performance.now() / 1000;
    if (look.style === 'orijinal' && (look.res ?? 1) >= 0.99) { r.setRenderTarget(null); r.render(game.scene, game.camera); game.viewmodel?.render(r); return; }
    r.setRenderTarget(rt); r.render(game.scene, game.camera); game.viewmodel?.render(r);
    r.setRenderTarget(null); r.render(scene2, cam2);
  };

  // --- "Görünüm" panel: live preview, the game keeps running behind it ---
  const css = document.createElement('style');
  css.textContent = `
  #look{position:fixed;right:20px;top:50%;transform:translateY(-50%);width:330px;background:#0d1218e6;color:#e8eef6;border:1px solid #ffffff22;border-radius:10px;padding:16px 18px;font:13px system-ui;z-index:20;display:none}
  #look.open{display:block} #look h3{margin:0 0 10px;letter-spacing:.25em;font-size:13px;color:#ffb454}
  #look .st{display:block;width:100%;text-align:left;background:#ffffff0d;border:1px solid transparent;color:inherit;border-radius:7px;padding:8px 10px;margin:5px 0;cursor:pointer}
  #look .st b{display:block;font-size:14px} #look .st small{opacity:.65}
  #look .st.on{border-color:#ffb454;background:#ffb4541a}
  #look .row{display:flex;gap:6px;margin:6px 0 12px} #look .row button{flex:1;padding:7px 4px;border-radius:6px;border:1px solid #ffffff22;background:#ffffff0d;color:inherit;cursor:pointer;font-size:12px}
  #look .row button.on{border-color:#ffb454;background:#ffb4541a}
  #look label{display:flex;justify-content:space-between;align-items:center;margin-top:6px} #look input{accent-color:#ffb454;width:150px}
  #look .close{margin-top:12px;width:100%;padding:8px;border:0;border-radius:6px;background:#e8eef6;cursor:pointer}
  #look-btn{margin-top:4px}`;
  document.head.appendChild(css);
  const el = document.createElement('div');
  el.id = 'look';
  el.innerHTML = `<h3>GÖRÜNÜM</h3>
    ${IDS.map(id => `<button class="st" data-s="${id}"><b>${STYLES[id].name}</b><small>${STYLES[id].desc}</small></button>`).join('')}
    <h3 style="margin-top:14px">ANİMASYON</h3>
    <div class="row">${Object.entries(ANIMS).map(([f, n]) => `<button data-a="${f}">${n}</button>`).join('')}</div>
    <label>Çözünürlük <span id="resv"></span></label>
    <input id="res" type="range" min="0.2" max="1" step="0.05">
    <button class="close">Tamam (K)</button>`;
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    const s = e.target.closest('[data-s]'), a = e.target.closest('[data-a]');
    if (s) { look.style = s.dataset.s; look.res = null; look.apply(); }
    if (a) { look.anim = +a.dataset.a; look.apply(); }
    if (e.target.classList.contains('close')) el.classList.remove('open');
  });
  el.querySelector('#res').addEventListener('input', e => { look.res = +e.target.value; look.apply(); });
  function panelSync() {
    el.querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === look.style));
    el.querySelectorAll('[data-a]').forEach(b => b.classList.toggle('on', +b.dataset.a === look.anim));
    const v = look.res ?? STYLES[look.style].res;
    el.querySelector('#res').value = v; el.querySelector('#resv').textContent = Math.round(v * 100) + '%';
  }
  game.openLook = () => { el.classList.add('open'); quietUnlock(window.game); };
  addEventListener('keydown', e => { if (e.code === 'KeyK') el.classList.toggle('open'); });
  // title screen button
  const go = document.getElementById('go');
  if (go) {
    const b = document.createElement('button');
    b.id = 'look-btn'; b.textContent = 'Görünüm seç'; b.className = 'secondary';
    go.parentElement.insertBefore(b, go.parentElement.querySelector('.keys'));
    b.addEventListener('click', () => { el.classList.add('open'); });
  }
  look.apply();
}

function quietUnlock(game) {   // release the mouse without opening the pause menu
  if (game) { game._unlockQuiet = true; setTimeout(() => { game._unlockQuiet = false; }, 300); }
  document.exitPointerLock?.();
}
