import * as THREE from 'three';

const COLORS = {
  green: 0x3e5a4a,
  blue: 0x5a6f86,
  cream: 0xc9bfa5,
  rust: 0x7a3b2c,
  bus: 0xc9a227,
  glass: 0x26313d,
  snow: 0xeef3f8,
  rubber: 0x252a2d,
  metal: 0x687078,
};

function material(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.88, flatShading: true, ...extra });
}

const bodyTextures = new Map();
const seeds = { sedan: 103, van: 207, snowcat: 311, bus: 419, wreck_sedan: 523, helicopter: 631 };
function bodyTexture(kind, color) {
  const key = `${kind}:${color}`;
  if (bodyTextures.has(key)) return bodyTextures.get(key);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = `#${Number(color).toString(16).padStart(6, '0')}`; ctx.fillRect(0, 0, 256, 256);
  let seed = seeds[kind] ?? 97;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const dirt = ctx.createLinearGradient(0, 170, 0, 256); dirt.addColorStop(0, 'rgba(57,48,42,0)'); dirt.addColorStop(1, 'rgba(57,48,42,.72)'); ctx.fillStyle = dirt; ctx.fillRect(0,170,256,86);
  const rustCount = kind === 'wreck_sedan' ? 95 : kind === 'sedan' ? 22 : 12;
  for (let i=0;i<rustCount;i++) { const x=rand()*256,y=rand()*256,r=2+rand()*(kind==='wreck_sedan'?14:5); const g=ctx.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,'rgba(151,70,34,.72)'); g.addColorStop(1,'rgba(151,70,34,0)'); ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill(); }
  ctx.strokeStyle='rgba(35,34,31,.62)';ctx.lineWidth=1; for(const x of [64,128,192]){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,256);ctx.stroke();}
  ctx.strokeStyle='rgba(230,225,211,.48)';for(let i=0;i<26;i++){let x=rand()*256,y=rand()*256;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+3+rand()*12,y-1-rand()*3);ctx.stroke();}
  const top=ctx.createLinearGradient(0,0,0,45);top.addColorStop(0,'rgba(255,255,255,.5)');top.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=top;ctx.fillRect(0,0,256,45);
  if(kind==='snowcat'){ctx.fillStyle='#e49a20';for(let x=0;x<256;x+=24){ctx.save();ctx.translate(x,230);ctx.rotate(-.65);ctx.fillRect(0,0,10,26);ctx.restore();}}
  if(kind==='helicopter'){for(let i=0;i<15;i++){ctx.fillStyle=`rgba(25,55,34,${.35+rand()*.35})`;ctx.beginPath();ctx.ellipse(rand()*256,rand()*256,8+rand()*18,5+rand()*10,rand()*3,0,Math.PI*2);ctx.fill();}ctx.fillStyle='#eee';ctx.fillRect(239,0,7,256);ctx.fillStyle='#b8322b';ctx.fillRect(246,0,10,256);ctx.fillStyle='#fff';ctx.font='bold 17px sans-serif';ctx.fillText('TC-RSC',12,48);}
  if(kind==='bus'){ctx.fillStyle='rgba(235,235,220,.76)';ctx.fillRect(0,54,256,90);ctx.fillStyle='#111';ctx.font='bold 18px sans-serif';ctx.fillText('OKUL TAŞITI',12,105);for(let x=12;x<245;x+=36){ctx.fillStyle='#26313d';ctx.fillRect(x,8,27,34);}}
  if(kind==='van'){ctx.fillStyle='rgba(45,76,88,.28)';ctx.fillRect(0,82,256,18);ctx.fillStyle='rgba(55,80,89,.5)';ctx.font='bold 15px sans-serif';ctx.fillText('KARAVAN',18,76);}
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;tex.repeat.set(1,1);bodyTextures.set(key,tex);return tex;
}

function buildVehicle(kind, opts = {}) {
  const group = new THREE.Group();
  const wheels = [];
  const lights = [];
  const bodyColor = opts.color ?? (kind === 'bus' ? COLORS.bus : kind === 'wreck_sedan' ? COLORS.rust : kind === 'van' ? COLORS.cream : kind === 'snowcat' ? COLORS.green : COLORS.blue);
  const bodyMat = material(bodyColor, { map: bodyTexture(kind, bodyColor) });
  const glassMat = material(COLORS.glass, { metalness: 0.3, roughness: 0.15 });
  const rubberMat = material(COLORS.rubber);
  const snowMat = material(COLORS.snow);
  const metalMat = material(COLORS.metal, { metalness: 0.28 });

  function box(x, y, z, sx, sy, sz, mat, parent = group, rot = null) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  }
  function wheel(x, y, z, radius = 0.38, width = 0.22) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 10), rubberMat);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    group.add(mesh);
    wheels.push(mesh);
    return mesh;
  }
  function lamp(x, y, z) {
    const m = material(0xffdf91, { emissive: 0xffc75e, emissiveIntensity: 0.65 });
    const l = box(x, y, z, 0.22, 0.14, 0.08, m);
    lights.push(m);
    return l;
  }
  function snow(x, y, z, sx, sy, sz) { return box(x, y, z, sx, sy, sz, snowMat); }

  if (kind === 'sedan' || kind === 'wreck_sedan') {
    const wreck = kind === 'wreck_sedan';
    box(0, 0.76, 0, 1.82, 0.82, 4.4, bodyMat);
    box(0, 1.43, 0.12, 1.55, 0.7, 2.15, bodyMat);
    if (!wreck) {
      box(0, 1.47, -1.02, 1.4, 0.52, 0.08, glassMat);
      box(0, 1.47, 1.18, 1.4, 0.52, 0.08, glassMat);
      box(-0.79, 1.47, 0.12, 0.06, 0.48, 1.75, glassMat);
      box(0.79, 1.47, 0.12, 0.06, 0.48, 1.75, glassMat);
    }
    for (const z of [-1.4, 1.4]) { wheel(-0.94, 0.39, z); wheel(0.94, 0.39, z); }
    lamp(-0.59, 0.91, -2.24); lamp(0.59, 0.91, -2.24);
    if (wreck) {
      group.rotation.z = -Math.PI / 2;
      group.position.y = 0.95;
      box(1.35, 1.25, 0.1, 0.12, 0.9, 1.25, bodyMat, group, [0, 0, -0.5]);
      box(-0.1, 1.92, 0.12, 1.5, 0.12, 1.3, snowMat);
      box(0.05, 0.9, -1.8, 1.7, 0.16, 0.8, snowMat);
    } else snow(0, 1.86, 0.05, 1.55, 0.08, 2.15);
  } else if (kind === 'van') {
    box(0, 1.45, 0, 2.05, 2.35, 5, bodyMat);
    box(0, 2.18, -1.95, 1.72, 0.72, 0.08, glassMat);
    box(-1.04, 1.9, -0.8, 0.06, 0.72, 1.0, glassMat);
    box(1.04, 1.9, -0.8, 0.06, 0.72, 1.0, glassMat);
    for (const z of [-1.65, 1.65]) { wheel(-1.08, 0.4, z, 0.4); wheel(1.08, 0.4, z, 0.4); }
    lamp(-0.72, 0.85, -2.54); lamp(0.72, 0.85, -2.54);
    snow(0, 2.65, 0, 1.9, 0.09, 4.65);
  } else if (kind === 'snowcat') {
    box(0, 0.82, 0, 2.55, 1.0, 4.5, rubberMat);
    box(0, 1.72, 0.45, 2.35, 1.65, 2.8, bodyMat);
    box(0, 1.95, -1.02, 2.1, 1.1, 0.08, glassMat);
    for (const x of [-1.33, 1.33]) {
      box(x, 0.72, 0, 0.24, 0.82, 4.65, rubberMat);
      for (const z of [-1.6, -0.55, 0.55, 1.6]) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.18, 10), metalMat);
        t.rotation.z = Math.PI / 2; t.position.set(x + (x < 0 ? 0.15 : -0.15), 0.72, z); group.add(t); wheels.push(t);
      }
    }
    snow(0, 2.6, 0.45, 2.25, 0.08, 2.65);
  } else if (kind === 'bus') {
    box(0, 2.15, 0, 2.55, 3.9, 10, bodyMat);
    box(0, 2.8, -4.95, 2.2, 1.35, 0.08, glassMat);
    for (const x of [-1.29, 1.29]) for (const z of [-3.6, -2.0, -0.4, 1.2, 2.8, 4.0]) box(x, 2.95, z, 0.06, 0.95, 1.15, glassMat);
    for (const z of [-3.5, 3.4]) { wheel(-1.35, 0.48, z, 0.48); wheel(1.35, 0.48, z, 0.48); }
    lamp(-0.9, 0.9, -5.04); lamp(0.9, 0.9, -5.04);
    snow(0, 4.16, 0, 2.4, 0.1, 9.7);
  } else if (kind === 'helicopter') {
    box(0, 2.0, 0, 2.25, 2.1, 4.6, bodyMat);
    box(0, 2.28, -2.25, 1.95, 1.35, 0.08, glassMat);
    box(0, 2.0, 3.65, 0.55, 0.5, 3.1, bodyMat);
    box(0, 2.0, 5.18, 0.22, 1.2, 0.55, bodyMat);
    for (const x of [-1.05, 1.05]) {
      const strut = box(x, 0.58, 0, 0.12, 1.0, 0.12, metalMat);
      box(x, 0.12, 0, 0.18, 0.12, 3.8, metalMat);
    }
    const rotor = new THREE.Group(); rotor.position.set(0, 3.25, 0); group.add(rotor);
    box(0, 0, 0, 0.3, 0.12, 10, metalMat, rotor);
    box(0, 0, 0, 10, 0.12, 0.3, metalMat, rotor);
    const tailRotor = new THREE.Group(); tailRotor.position.set(0, 2.0, 5.22); group.add(tailRotor);
    box(0, 0, 0, 0.12, 1.6, 0.12, metalMat, tailRotor);
    box(0, 0, 0, 1.4, 0.12, 0.12, metalMat, tailRotor);
    const searchlight = new THREE.Object3D(); searchlight.position.set(0, 0.85, -0.2); group.add(searchlight);
    group.userData.rotor = rotor; group.userData.tailRotor = tailRotor; group.userData.searchlight = searchlight;
  } else {
    throw new Error(`Unknown vehicle kind: ${kind}`);
  }
  group.userData.wheels = wheels;
  group.userData.lights = lights;
  return group;
}

export { buildVehicle };
