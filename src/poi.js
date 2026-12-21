import * as THREE from 'three';

const mat = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.92 });
export function init(game) {
  const { scene, world } = game;
  const wood = mat('#51483f'), darkWood = mat('#393b3b'), roof = mat('#b9c3cb'), metal = mat('#465057'), faded = mat('#596269'), snow = mat('#d5dce2'), glass = mat('#29363a'), sand = mat('#817664'), black = new THREE.MeshBasicMaterial({ color: '#17191b' });
  const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 7), sphere = new THREE.SphereGeometry(0.5, 7, 5);
  const pois = world.pois = [];
  const near = (x,z) => (world.camp?.position && Math.hypot(x-world.camp.position.x,z-world.camp.position.z)<40) || (world.cabins||[]).some(c=>Math.hypot(x-c.x,z-c.z)<40);
  const used=[];
  const pts=world.road.points;
  function place(n) {
    for(let i=8;i<pts.length-8;i+=5) for(const side of [-1,1]) {
      const a=pts[i], b=pts[(i+1)%pts.length], dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz)||1;
      const x=a.x+side*(-dz/l)*11.5,z=a.z+side*(dx/l)*11.5,y=world.heightAt(x,z);
      if(near(x,z)||Math.abs(world.heightAt(x+2,z)-world.heightAt(x-2,z))>2||used.some(q=>Math.hypot(x-q.x,z-q.z)<48)) continue;
      used.push({x,z}); return {x,z,y,yaw:Math.atan2(dx,dz)};
    }
    const a=pts[(n*31)%pts.length]; return {x:a.x+12,y:world.heightAt(a.x+12,a.z),z:a.z,yaw:0};
  }
  function site(label,n) { const q=place(n), g=new THREE.Group(); g.position.set(q.x,q.y,q.z); g.rotation.y=q.yaw; g.userData.static=true; scene.add(g); pois.push({x:q.x,z:q.z,label});
    const add=(geo,m,x,y,z,sx=1,sy=1,sz=1,coll=true)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=true;o.receiveShadow=true;g.add(o);if(coll)world.addCollider({x:q.x+x,z:q.z+z,y:q.y+y,r:Math.max(sx,sz)*0.55});return o;};
    return {q,add}; }
  // Gas station
  {const {add}=site('benzin istasyonu',0);pois[0].fuel=true;
   for(const x of [-4,4]) add(box,metal,x,2.4,0,.18,4.8,.18);
   add(box,roof,0,4.85,0,9,.35,5.5); add(box,snow,0,5.06,0,8.8,.12,5.4);
   add(box,wood,0,1.3,7,6,2.6,4); add(box,glass,-1,1.5,4.94,1.7,1.2,.08); add(box,glass,1,1.5,4.94,1.7,1.2,.08); add(box,faded,0,3,4.9,3.8,.35,.2); add(box,roof,0,3.2,7,6.2,.25,4.2);
   for(const x of [-2,2]) {add(box,faded,x,.8,-1,.85,1.6,.65);add(box,metal,x,1.7,-1,.4,.25,.5);add(box,glass,x,1.35,-.65,.3,.2,.04);}
   add(cyl,mat('#673d2e'),5,.45,3,.6,.9,.6).rotation.z=1.1; }
  // remaining sites below
  {const {add}=site('bekçi kulübesi',1); for(const x of [-1.6,1.6])for(const z of [-1.5,1.5])add(box,darkWood,x,2,z,.2,4,.2);add(box,wood,0,4,0,4,2.2,3.5);add(box,roof,0,5.3,0,4.6,.5,4);add(box,snow,0,5.58,0,4.5,.1,3.9);for(let i=0;i<5;i++)add(box,wood,-2.8+i*.55,1+i*.55,2,.55,.12,.8);add(cyl,metal,1.5,7,0,.06,3,.06); }
  {const {add}=site('helikopter enkazı',2);add(box,faded,0,.8,0,3.8,1.4,2.2);add(box,wood,-2,.7,1,1.5,.7,1.4);add(box,metal,2,.6,-1,1.8,.5,.7);add(box,metal,0,.45,3,4,.18,.35);add(box,faded,-2,.12,2,3,.16,.35);add(sphere,black,0,.035,0,4.5,.08,3.5,false); }
  {const {add}=site('terk köy',3);for(const [x,z,w,h] of [[-5,-2,4,3],[3,-3,3,2.5],[-4,4,3,2],[4,4,4,3]]){add(box,wood,x,h/2,z,w,h,w*.8);add(box,roof,x,h+.25,z,w+0.5,.45,w);add(box,snow,x,h+.5,z,w,.12,w*.9);}add(cyl,metal,0,1,1,.65,2,.65);for(let i=0;i<7;i++)add(box,wood,-7+i*2,.55,7,.12,1.1,.12); }
  {const {add}=site('kontrol noktası',4);add(box,mat('#8d3129'),0,.7,0,5,.25,.45);add(box,sand,-3,.5,1,1.5,.8,.7);add(box,sand,3,.5,1,1.5,.8,.7);add(box,wood,0,1.1,4,3,2.2,2.5);add(box,roof,0,2.3,4,3.4,.3,2.8);add(box,faded,0,2.2,2.5,1.5,1.2,.12);add(box,wood,2.6,2.8,1,.12,3,.12);add(box,mat('#d2c7a4'),2.6,3.7,1,.9,.9,.12);}
}
export function update(game, dt) {}
