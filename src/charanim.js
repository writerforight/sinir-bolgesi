import * as THREE from 'three';
import { GLTFLoader } from './loaders/GLTFLoader.js';
import { clone as skClone, retargetClip } from './loaders/utils/SkeletonUtils.js';

// Rigged, motion-captured-style characters from Quaternius' Universal Animation Library (CC0).
// One mannequin + ~90 clips. Characters are dressed by recolouring the skin per bone region and
// by attaching props (hat, backpack, weapon) to bones. An Animator blends a full-body locomotion
// layer with an upper-body layer (weapon pose, shoot, reload), so you can aim while walking.
const UPPER = /^DEF-(spine002|spine003|neck|head|shoulder|upper_arm|forearm|hand|f_|thumb)/;
let libPromise = null;

export function loadLibrary() {
  if (libPromise) return libPromise;
  const L = new GLTFLoader();
  libPromise = Promise.all([L.loadAsync('./assets/anim/ual1.glb'), L.loadAsync('./assets/anim/ual2.glb')]).then(([a, b]) => {
    const clips = {};
    for (const c of a.animations) clips[c.name] = c;
    // UAL2 is rigged on an Unreal-style skeleton: retarget the clips we use onto the UAL1 rig
    const tgt = a.scene.getObjectByProperty('isSkinnedMesh', true), src = b.scene.getObjectByProperty('isSkinnedMesh', true);
    const names = { 'DEF-hips': 'pelvis', 'DEF-spine001': 'spine_01', 'DEF-spine002': 'spine_02', 'DEF-spine003': 'spine_03', 'DEF-neck': 'neck_01', 'DEF-head': 'Head' };
    for (const S of ['L', 'R']) {
      const l = S.toLowerCase();
      Object.assign(names, { ['DEF-shoulder' + S]: 'clavicle_' + l, ['DEF-upper_arm' + S]: 'upperarm_' + l, ['DEF-forearm' + S]: 'lowerarm_' + l, ['DEF-hand' + S]: 'hand_' + l,
        ['DEF-thigh' + S]: 'thigh_' + l, ['DEF-shin' + S]: 'calf_' + l, ['DEF-foot' + S]: 'foot_' + l, ['DEF-toe' + S]: 'ball_' + l });
    }
    const WANT = ['Zombie_Walk_Fwd_Loop', 'Zombie_Idle_Loop', 'Zombie_Scratch', 'Idle_FoldArms_Loop', 'Idle_Rail_Call', 'LayToIdle', 'Hit_Knockback', 'Idle_Lantern_Loop', 'TreeChopping_Loop', 'Walk_Carry_Loop'];
    for (const c of b.animations) {
      if (!WANT.includes(c.name)) continue;
      try {
        const r = retargetClip(tgt, src, c, { names, hip: 'pelvis', fps: 30 });
        r.tracks = r.tracks.filter(t => !/\[root\]/.test(t.name));
        for (const t of r.tracks) t.name = t.name.replace(/^\.bones\[([^\]]+)\]/, '$1');   // bind by node name like the UAL1 clips
        r.name = c.name;
        clips[c.name] = r;
      } catch (e) { console.warn('retarget failed', c.name, e.message); }
    }
    // split every clip once into upper / lower body versions
    const split = {};
    const part = (clip, upper) => {
      const key = clip.name + (upper ? ':U' : ':L');
      if (!split[key]) {
        const tracks = clip.tracks.filter(t => UPPER.test(t.name.split('.')[0]) === upper && !/^root\./.test(t.name));
        split[key] = new THREE.AnimationClip(key, clip.duration, tracks);
      }
      return split[key];
    };
    return { scene: a.scene, clips, part };
  });
  return libPromise;
}

// Palette by body region: { top, pants, boots, skin, hands, accent }
export function makeCharacter(lib, palette, opts = {}) {
  const root = skClone(lib.scene);
  root.rotation.y = Math.PI;                       // the rig faces +Z; the game faces -Z
  const region = name => {
    if (/head|neck/.test(name)) return /neck/.test(name) ? 'accent' : 'skin';
    if (/hand|f_|thumb/.test(name)) return 'hands';
    if (/foot|toe/.test(name)) return 'boots';
    if (/thigh|shin|hips/.test(name)) return 'pants';
    return 'top';
  };
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const g = o.geometry = o.geometry.clone();
    const j = g.attributes.skinIndex, w = g.attributes.skinWeight, n = g.attributes.position.count;
    const col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      // dominant bone decides the clothing colour
      let best = 0, bi = 0;
      for (let k = 0; k < 4; k++) { const wk = w.getComponent(i, k); if (wk > best) { best = wk; bi = j.getComponent(i, k); } }
      c.set(palette[region(o.skeleton.bones[bi].name)] || palette.top);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    o.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, flatShading: !!opts.flat });
  });
  const bone = name => root.getObjectByName(name);
  const bones = {
    head: bone('DEF-head'), neck: bone('DEF-neck'), chest: bone('DEF-spine003'), spine: bone('DEF-spine002'),
    hips: bone('DEF-hips'), handR: bone('DEF-handR'), handL: bone('DEF-handL'),
  };
  return { root, bones, animator: new Animator(root, lib) };
}

export class Animator {
  constructor(root, lib) {
    this.lib = lib;
    this.mixer = new THREE.AnimationMixer(root);
    this.base = null; this.upper = null; this.oneShot = null;
    this.baseName = ''; this.upperName = '';
  }
  // full-body / lower-body locomotion clip
  setBase(name, { fade = 0.22, speed = 1, upperFromBase = true } = {}) {
    if (this.baseName === name + upperFromBase) { if (this.base) this.base.timeScale = speed; return; }
    const clip = this.lib.clips[name];
    if (!clip) return;
    const use = upperFromBase ? clip : this.lib.part(clip, false);
    const a = this.mixer.clipAction(use);
    a.reset().setEffectiveWeight(1).play();
    a.timeScale = speed;
    if (/Start|Land|Death|Hit|Interact|Roll|PickUp/.test(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    if (this.base && this.base !== a) this.base.crossFadeTo(a, fade, false);
    this.base = a; this.baseName = name + upperFromBase;
  }
  // upper-body layer (weapon pose); null clears it
  setUpper(name, fade = 0.18) {
    if (this.upperName === (name || '')) return;
    const prev = this.upper;
    if (name && this.lib.clips[name]) {
      const a = this.mixer.clipAction(this.lib.part(this.lib.clips[name], true));
      a.reset().setEffectiveWeight(1).play();
      if (prev) prev.crossFadeTo(a, fade, false); else a.fadeIn(fade);
      this.upper = a;
    } else { prev?.fadeOut(fade); this.upper = null; }
    this.upperName = name || '';
  }
  // one-shot on the upper body (shoot, reload, chop): plays over the weapon pose, then hands back
  play(name, { speed = 1, upper = true, fade = 0.08 } = {}) {
    const clip = this.lib.clips[name];
    if (!clip) return 0;
    const a = this.mixer.clipAction(upper ? this.lib.part(clip, true) : clip);
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = false; a.timeScale = speed;
    a.setEffectiveWeight(1).fadeIn(fade).play();
    this.oneShot?.fadeOut(fade);
    this.oneShot = a;
    const dur = clip.duration / speed;
    clearTimeout(this._t);
    this._t = setTimeout(() => { if (this.oneShot === a) { a.fadeOut(0.15); this.oneShot = null; } }, Math.max(50, dur * 1000 - 150));
    return dur;
  }
  update(dt) { this.mixer.update(dt); }
}

// --- simple props shared by player and NPCs ---
export function addProps(character, kind = 'hunter') {
  const { bones } = character;
  const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
  if (kind === 'hunter' || kind === 'survivor') {
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(kind === 'hunter' ? '#2f5a8a' : '#5a4a3a'));
    hat.scale.set(1.05, 0.9, 1.1); hat.position.set(0, 0.17, -0.01); bones.head.add(hat);
    const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), M('#e9e2d4')); pom.position.set(0, 0.29, -0.01); bones.head.add(pom);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.17), M('#5b6b4a'));
    pack.position.set(0, 0.05, -0.15); bones.chest.add(pack);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 8), M('#8a6a44')); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.26, -0.16); bones.chest.add(roll);
    for (const m of [hat, pom, pack, roll]) m.castShadow = true;
  }
}

export const PALETTES = {
  hunter:   { top: '#d96a2b', pants: '#3b4250', boots: '#2b2420', skin: '#e0b08c', hands: '#3a3f46', accent: '#e9e2d4' },
  survivor: [{ top: '#3d6b4a', pants: '#33302c', boots: '#241f1b', skin: '#d9a984', hands: '#2c2f33', accent: '#7a6a55' },
             { top: '#2f4a6b', pants: '#3a3128', boots: '#241f1b', skin: '#b98563', hands: '#2c2f33', accent: '#c9bfa5' },
             { top: '#b8892f', pants: '#2f3338', boots: '#241f1b', skin: '#e3bb98', hands: '#2c2f33', accent: '#5a4a3a' }],
  zombie:   [{ top: '#4b3f3a', pants: '#2f3338', boots: '#1f2124', skin: '#8a9a7c', hands: '#7f8f70', accent: '#3a332e' },
             { top: '#3c4a57', pants: '#3a3128', boots: '#1f2124', skin: '#97a08a', hands: '#8a9478', accent: '#2e3338' },
             { top: '#5a4a3a', pants: '#33302c', boots: '#1f2124', skin: '#7f8f78', hands: '#76846c', accent: '#40362d' }],
  frozen:   { top: '#7fb2d0', pants: '#6a9ab8', boots: '#4d7590', skin: '#a8d8f0', hands: '#9fcce4', accent: '#bfe6ff' },
};
