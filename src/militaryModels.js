import * as THREE from 'three';

const MAT = {
  green: new THREE.MeshStandardMaterial({ color: 0x4a5a3c, roughness: 0.9, flatShading: true }),
  khaki: new THREE.MeshStandardMaterial({ color: 0x8a8460, roughness: 0.95, flatShading: true }),
  concrete: new THREE.MeshStandardMaterial({ color: 0x8d8f8c, roughness: 0.95, flatShading: true }),
  snow: new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.9, flatShading: true }),
  metal: new THREE.MeshStandardMaterial({ color: 0x596068, metalness: 0.45, roughness: 0.65, flatShading: true }),
  dark: new THREE.MeshStandardMaterial({ color: 0x292d2b, roughness: 0.9, flatShading: true }),
  glass: new THREE.MeshStandardMaterial({ color: 0x26343a, metalness: 0.25, roughness: 0.3, flatShading: true }),
  red: new THREE.MeshStandardMaterial({ color: 0xb3312b, roughness: 0.75, flatShading: true }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xe2c449, roughness: 0.8, flatShading: true }),
  lamp: new THREE.MeshStandardMaterial({ color: 0xffe6a3, emissive: 0xffca61, emissiveIntensity: 1.4, roughness: 0.45 }),
};

export function buildMilitary(kind) {
  const g = new THREE.Group();
  const box = (x,y,z,sx,sy,sz,m,parent=g,rz=0) => { const o=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),m); o.position.set(x,y,z); o.rotation.z=rz; parent.add(o); return o; };
  const cyl = (x,y,z,r,h,m,n=8,axis='y',parent=g) => { const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,n),m); o.position.set(x,y,z); if(axis==='x')o.rotation.z=Math.PI/2; if(axis==='z')o.rotation.x=Math.PI/2; parent.add(o); return o; };
  const line = (points,m=MAT.metal) => { const geo=new THREE.BufferGeometry().setFromPoints(points); const o=new THREE.Line(geo,new THREE.LineBasicMaterial({color:m.color})); g.add(o); return o; };
  if(kind==='barracks') {
    // Half cylinder shell and repeated raised ribs along its length.
    const shell=new THREE.Mesh(new THREE.CylinderGeometry(3,3,12,12,1,true,0,Math.PI),MAT.metal); shell.rotation.z=Math.PI/2; shell.position.y=3; g.add(shell);
    for(let x=-5.5;x<=5.51;x+=1.1){ const rib=new THREE.Mesh(new THREE.TorusGeometry(2.95,.055,4,12,Math.PI),MAT.dark); rib.rotation.y=Math.PI/2; rib.position.set(x,3,0); g.add(rib); }
    box(0,1.35,-3.02,2.1,2.7,.14,MAT.green); box(0,1.25,-3.11,1.25,2.5,.12,MAT.dark);
    box(0,5.92,0,11.8,.12,1.1,MAT.snow);
  } else if(kind==='watchtower') {
    for(const x of [-2,2]) for(const z of [-2,2]) { box(x,3.8,z,.2,7.6,.2,MAT.green); }
    for(const y of [1,3,5,7]) for(const z of [-2,2]) box(0,y,z,4,.12,.12,MAT.khaki);
    for(let i=0;i<9;i++) box(-2.2+i*.55,(i+1)*.42,2.25,.55,.09,.65,MAT.khaki);
    box(0,7.8,0,5,.25,5,MAT.green);
    for(const x of [-2.4,2.4]) box(x,8.35,0,.12,1,.12,MAT.metal);
    for(const z of [-2.4,2.4]) box(0,8.35,z,.12,1,.12,MAT.metal);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(3.6,2,4),MAT.green); roof.position.set(0,9.95,0); roof.rotation.y=Math.PI/4; g.add(roof);
    const searchlight=new THREE.Group(); searchlight.position.set(0,8.65,0); g.add(searchlight); box(0,0,-.55,.8,.42,1.2,MAT.metal,searchlight); box(0,0,-1.18,.55,.32,.1,MAT.lamp,searchlight);
    g.userData.searchlight=searchlight; g.userData.platformY=7.8;
  } else if(kind==='sandbags') {
    for(let row=0;row<3;row++) for(let i=0;i<6;i++) { const x=-1.25+i*.5, z=row===0?-.95:row===2?.95:-.95; const o=new THREE.Mesh(new THREE.CapsuleGeometry(.22,.42,3,6),MAT.khaki); o.rotation.z=Math.PI/2; o.position.set(x,.22+row*.36,z); g.add(o); }
    for(let row=0;row<3;row++) { const o=new THREE.Mesh(new THREE.CapsuleGeometry(.22,.42,3,6),MAT.khaki); o.rotation.z=Math.PI/2;o.rotation.y=Math.PI/2;o.position.set(-1.5,.22+row*.36,0);g.add(o); }
  } else if(kind==='fence') {
    for(const x of [-5,0,5]) box(x,1.5,0,.16,3,.16,MAT.green);
    const pts=[]; for(let y=.15;y<=2.9;y+=.28) for(let x=-5;x<5;x+=.5){pts.push(new THREE.Vector3(x,y,0),new THREE.Vector3(Math.min(x+.5,5),y,0));}
    for(let x=-5;x<=5;x+=.5) pts.push(new THREE.Vector3(x,.15,0),new THREE.Vector3(x,2.9,0));
    const geo=new THREE.BufferGeometry().setFromPoints(pts);g.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0x848b88})));
    for(let x=-5;x<5;x+=.2){ const a=x*Math.PI*2/.55; line([new THREE.Vector3(x,3.12+.18*Math.sin(a),0),new THREE.Vector3(x+.2,3.12+.18*Math.sin(a+.2*Math.PI*2/.55),0)]); }
  } else if(kind==='gate') {
    box(-1.7,.75,0,1.2,1.5,1.4,MAT.concrete);box(1.7,.75,0,1.2,1.5,1.4,MAT.concrete);
    const arm=new THREE.Group();arm.position.set(-1.05,1.35,0);g.add(arm);box(2.6, .13,0,5.2,.18,.2,MAT.red,arm);for(let x=-2.3;x<2.5;x+=.6)box(x,.105,-.01,.32,.035,.22,MAT.snow,arm);g.userData.arm=arm;
  } else if(kind==='floodlight') {
    box(0,3.2,0,.18,6.4,.18,MAT.metal);box(0,6.25,0,2.2,.12,.12,MAT.metal);
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(.8,.42,.3),MAT.lamp);lamp.position.set(-.55,6.15,0);g.add(lamp);
    const second=lamp.clone();second.position.x=.55;g.add(second);g.userData.lamp=lamp;
  } else if(kind==='tent') {
    const shape=new THREE.BufferGeometry();shape.setAttribute('position',new THREE.Float32BufferAttribute([-3,0,2.5, 0,3,2.5, 3,0,2.5, -3,0,-2.5, 0,3,-2.5, 3,0,-2.5, -3,0,2.5, -3,0,-2.5, 0,3,-2.5, 0,3,2.5, 0,3,-2.5, 3,0,-2.5],3));shape.setIndex([0,1,2,3,5,4,0,3,4,0,4,1,1,4,5,1,5,2]);shape.computeVertexNormals();g.add(new THREE.Mesh(shape,MAT.green));
    box(0,1,-2.54,1.5,2,.08,MAT.dark);box(0,1,-2.59,1.15,1.8,.05,MAT.khaki);
  } else if(kind==='jeep') {
    box(0,.72,0,2, .65,3.4,MAT.green);box(0,1.35,.15,1.8,.7,1.7,MAT.green);box(0,1.37,-.75,1.5,.5,.08,MAT.glass);
    for(const x of [-1.08,1.08])for(const z of [-1.15,1.15]){cyl(x,.48,z,.48,.28,MAT.dark,10,'x');}
    const spare=cyl(0,1.25,1.78,.42,.24,MAT.dark,10,'x'); spare.rotation.z=Math.PI/2;
    box(0,1.82,.15,1.9,.12,1.9,MAT.snow);
  } else if(kind==='sign') {
    box(-1.3,1.2,0,.16,2.4,.16,MAT.metal);box(1.3,1.2,0,.16,2.4,.16,MAT.metal);
    box(0,2.45,0,4.2,1.5,.14,MAT.yellow);
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=256;const c=canvas.getContext('2d');c.fillStyle='#e2c449';c.fillRect(0,0,768,256);c.strokeStyle='#171918';c.lineWidth=28;for(let x=-100;x<900;x+=95){c.beginPath();c.moveTo(x,256);c.lineTo(x+140,0);c.stroke();}c.fillStyle='#111';c.fillRect(55,57,658,142);c.fillStyle='#f1d34d';c.font='bold 34px sans-serif';c.textAlign='center';c.fillText('KARANTİNA BÖLGESİ',384,115);c.font='bold 30px sans-serif';c.fillText('GİRİŞ YASAK',384,157);
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;const face=new THREE.Mesh(new THREE.PlaneGeometry(3.9,1.3),new THREE.MeshBasicMaterial({map:tex}));face.position.set(0,2.45,-.08);g.add(face);
  } else if(kind==='crates') {
    const crate=(x,y,z,s=1)=>{box(x,y,z,1.35*s,.95*s,1.15*s,MAT.green);for(const xx of [x-.42*s,x,x+.42*s])box(xx,y,z-.59*s,.07*s,.94*s,.07*s,MAT.khaki);box(x,y+.49*s,z,.34*s,.06*s,.18*s,MAT.metal);};
    crate(-.72,.48,0);crate(.72,.48,0);crate(0,1.42,0,.9);crate(0,.48,-1.2,.8);
  } else throw new Error(`Unknown military kind: ${kind}`);
  return g;
}
