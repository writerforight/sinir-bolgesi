import * as THREE from 'three';

const SNOW = '#f2f5f9';
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...extra });
let state;

export function init(game) {
  const camp = game.world?.camp;
  if (!camp?.position) return;
  const root = new THREE.Group();
  root.position.copy(camp.position);
  game.scene.add(root);
  state = { game, root, built: new Set(), falling: [], flames: [], lanterns: [] };
}

function mesh(geo, material, x, y, z, parent, cast = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}
function part(s, geo, material, x, y, z, radius = 0.8, rot = null) {
  const m = mesh(geo, material, x, y + 8, z, s.root);
  if (rot) m.rotation.set(...rot);
  s.falling.push({ mesh: m, y, vy: 0 });
  s.game.world.addCollider({ x: s.root.position.x + x, z: s.root.position.z + z, y: s.root.position.y + y, r: radius });
  return m;
}
function timber(s, x,y,z, length, radius, rotation = [0,0,Math.PI/2], color = '#65452e') {
  return part(s, new THREE.CylinderGeometry(radius*.9, radius, length, 6), mat(color), x,y,z, length*.55, rotation);
}
function buildOne(s) {
  const tentShape = new THREE.Shape([new THREE.Vector2(-1.05,0),new THREE.Vector2(1.05,0),new THREE.Vector2(0,1.55)]);
  const geo = new THREE.ExtrudeGeometry(tentShape,{depth:2.1,bevelEnabled:false}); geo.translate(0,0,-1.05);
  part(s,geo,mat('#6b3d3d'),-5,0,-2.5,1.7,[0,.35,0]);
  part(s,new THREE.BoxGeometry(2.2,.12,2.2),mat(SNOW),-5,1.53,-2.5,1.4);
  timber(s,3,1.25,-2.8,2.5,.09,[0,0,0]); timber(s,5,1.25,-2.8,2.5,.09,[0,0,0]); timber(s,4,2.4,-2.8,2.1,.07,[0,0,Math.PI/2]);
  for (let i=0;i<4;i++) part(s,new THREE.DodecahedronGeometry(.2,0),mat('#7c4435'),3.5+i*.32,1.55,-2.8,.22);
  return 'ikinci çadır ve kurutma askısı';
}
function buildTwo(s) {
  const wood=mat('#765033');
  for(let row=0;row<3;row++) for(let i=0;i<3-row;i++) timber(s,2.8+i*.48+row*.24,.18+row*.38,3,1.15,.12,[0,0,Math.PI/2], '#765033');
  for(const [x,z] of [[-1.6,2.4],[1.7,2.5],[0,3.8]]) timber(s,x,.18,z,1.5,.2);
  const flame=part(s,new THREE.ConeGeometry(.24,.85,5),mat('#ff7a22',{emissive:'#ff4b08',emissiveIntensity:1.6}),0,.42,3.1,.5);
  flame.userData.flame=true; s.flames.push(flame);
  return 'odun yığını, oturma kütükleri ve küçük ateş';
}
function buildThree(s) {
  const tower=new THREE.Group(); s.root.add(tower); tower.position.set(0,8,-9);
  const wood=mat('#705035');
  for(const x of [-.9,.9]) for(const z of [-.9,.9]) {
    const leg=mesh(new THREE.BoxGeometry(.2,4.2,.2),wood,x,2.1,z,tower); leg.rotation.z=x*.035;
  }
  mesh(new THREE.BoxGeometry(2.25,.2,2.25),wood,0,4.1,0,tower);
  mesh(new THREE.BoxGeometry(2.3,.12,2.3),mat(SNOW),0,4.23,0,tower);
  for(const y of [4.55,5.2]) for(const x of [-1,1]) mesh(new THREE.BoxGeometry(.1,.55,2.1),wood,x,y,0,tower);
  for(const y of [4.55,5.2]) for(const z of [-1,1]) mesh(new THREE.BoxGeometry(2.1,.55,.1),wood,0,y,z,tower);
  mesh(new THREE.ConeGeometry(1.8,.9,4),wood,0,5.75,0,tower).rotation.y=Math.PI/4;
  mesh(new THREE.BoxGeometry(.48,.5,.48),mat('#ffd36a',{emissive:'#ff9d24',emissiveIntensity:1.8}),0,5.05,0,tower);
  const light=new THREE.PointLight('#ffb34e',0,20,1.7); light.position.set(0,5.05,0); tower.add(light); s.lanterns.push(light);
  s.falling.push({mesh:tower,y:0,vy:0});
  s.game.world.addCollider({x:s.root.position.x,z:s.root.position.z-9,y:s.root.position.y+2.2,r:1.45});
  return 'gözetleme kulesi';
}

export function update(game, dt) {
  const s=state; if(!s) return;
  const friends=game.npcs?.companions?.length||0, wood=game.inventory?.wood||0;
  const stages=[{id:1,ok:friends>=1||wood>=8,build:buildOne},{id:2,ok:friends>=2||wood>=18,build:buildTwo},{id:3,ok:friends>=3||wood>=32,build:buildThree}];
  for(const stage of stages) if(stage.ok&&!s.built.has(stage.id)) {
    s.built.add(stage.id); const label=stage.build(s);
    game.survival?.toast?.(`Kamp büyüdü: ${label}`);
    game.events?.emit('impact',{strength:.12,pos:s.root.position.clone()});
  }
  for(const item of s.falling) { if(item.mesh.position.y>item.y){item.vy-=24*dt;item.mesh.position.y=Math.max(item.y,item.mesh.position.y+item.vy*dt);if(item.mesh.position.y===item.y)item.vy=0;} }
  for(const flame of s.flames) { flame.scale.setScalar(.9+Math.sin(game.time*7)*.08); flame.rotation.y+=dt*.7; }
  const night=game.sky?.night ?? (game.world?.sun?.position?.y<0);
  for(const light of s.lanterns) light.intensity=night?2.2:0;
}
