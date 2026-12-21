import * as THREE from 'three';

const palette = {
  snow: new THREE.Color('#eef3f8'),
  green: new THREE.Color('#24473a'),
  greenLight: new THREE.Color('#2f5a45'),
  bark: new THREE.Color('#4e3a2b'),
  birch: new THREE.Color('#e8e4dc'),
  dark: new THREE.Color('#292820'),
  dead: new THREE.Color('#62584c'),
};

function makeBuilder() {
  const positions = [];
  const colors = [];
  const colorAt = (color) => colors.push(color.r, color.g, color.b);
  function triangle(a, b, c, color) {
    positions.push(...a, ...b, ...c);
    colorAt(color); colorAt(color); colorAt(color);
  }
  function quad(a, b, c, d, color) {
    triangle(a, b, c, color); triangle(a, c, d, color);
  }
  function trunk(h, radius, color, sides = 7, taper = 0.22, marks = false) {
    const rings = 4;
    for (let j = 0; j < rings; j++) {
      const y0 = h * j / rings, y1 = h * (j + 1) / rings;
      const r0 = radius * (1 - taper * j / rings), r1 = radius * (1 - taper * (j + 1) / rings);
      for (let i = 0; i < sides; i++) {
        const a = i * Math.PI * 2 / sides, b = (i + 1) * Math.PI * 2 / sides;
        let c = color;
        if (marks && (j === 1 || j === 2) && i % 3 === 0) c = palette.dark;
        quad([Math.cos(a)*r0,y0,Math.sin(a)*r0],[Math.cos(a)*r1,y1,Math.sin(a)*r1],[Math.cos(b)*r1,y1,Math.sin(b)*r1],[Math.cos(b)*r0,y0,Math.sin(b)*r0],c);
      }
    }
  }
  function cone(x, y, z, radius, height, segments = 7, snow = 0.24, green = palette.green) {
    const rings = 3;
    for (let j = 0; j < rings; j++) {
      const y0 = y + height*j/rings, y1 = y + height*(j+1)/rings;
      const r0 = radius*(1-j/rings), r1 = radius*(1-(j+1)/rings);
      for (let i = 0; i < segments; i++) {
        const a=i*2*Math.PI/segments, b=(i+1)*2*Math.PI/segments;
        const col = j === rings-1 || ((i+j)%5===0) ? palette.snow : ((i%2)?palette.greenLight:green);
        quad([x+Math.cos(a)*r0,y0,z+Math.sin(a)*r0],[x+Math.cos(a)*r1,y1,z+Math.sin(a)*r1],[x+Math.cos(b)*r1,y1,z+Math.sin(b)*r1],[x+Math.cos(b)*r0,y0,z+Math.sin(b)*r0],col);
      }
      if (j === rings-1 && snow > 0) {
        const r = r0 + (radius-r0)*snow;
        for (let i=0;i<segments;i++) { const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments; triangle([x,y1+0.015,z],[x+Math.cos(a)*r,y1+0.015,z+Math.sin(a)*r],[x+Math.cos(b)*r,y1+0.015,z+Math.sin(b)*r],palette.snow); }
      }
    }
  }
  function branch(a,b,r,color) {
    const dx=b[0]-a[0], dz=b[2]-a[2], len=Math.hypot(dx,dz)||1, px=-dz/len*r, pz=dx/len*r;
    quad([a[0]+px,a[1],a[2]+pz],[b[0]+px*.35,b[1],b[2]+pz*.35],[b[0]-px*.35,b[1],b[2]-pz*.35],[a[0]-px,a[1],a[2]-pz],color);
  }
  function finish(height) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();
    return { geometry: g.toNonIndexed(), height };
  }
  return { trunk, cone, branch, finish };
}

export function buildTreeGeometries() {
  const out = {};
  {
    const b=makeBuilder(); b.trunk(6.5,.28,palette.bark);
    for(let i=0;i<5;i++){const y=1.05+i*1.08,r=1.55-i*.25;b.cone(0,y,0,r,2.25-i*.18,8,.35,i%2?palette.greenLight:palette.green);}
    out.spruce=b.finish(6.5);
  }
  {
    const b=makeBuilder(); b.trunk(13,.3,palette.bark,7,.28);
    for(let i=0;i<7;i++){const a=i*2.399,y=8.6+i*.57,r=.7+((i*7)%4)*.12;b.cone(Math.cos(a)*.12,y,Math.sin(a)*.12,r,1.8,7,.42);}
    out.pineTall=b.finish(13);
  }
  {
    const b=makeBuilder(); b.trunk(8,.19,palette.birch,8,.12,true);
    for(let i=0;i<8;i++){const a=i*2.4,y=4.4+i*.37,len=.8+(i%3)*.22; b.branch([0,y,0],[Math.cos(a)*len,y+len*.6,Math.sin(a)*len],.035,palette.dead); b.cone(Math.cos(a)*len,y+len*.6,Math.sin(a)*len,.11,.24,5,.65,palette.birch);}
    out.birch=b.finish(8);
  }
  {
    const b=makeBuilder(); b.trunk(7,.25,palette.dead,7,.38);
    b.branch([0,5.2,0],[.9,5.8,0],.09,palette.dead); b.branch([0,4.1,0],[-.85,4.5,.3],.08,palette.dead); b.branch([0,3.2,0],[.55,3.5,-.6],.07,palette.dead);
    out.deadPine=b.finish(7);
  }
  {
    const b=makeBuilder(); b.trunk(2.5,.13,palette.bark,6,.45);
    for(let i=0;i<3;i++) b.cone(0,.35+i*.55,0,.92-i*.23,1.1,8,.85,palette.greenLight);
    out.youngFir=b.finish(2.5);
  }
  {
    const b=makeBuilder(); b.cone(0,.08,0,.58,.9,9,.9,palette.green);
    for(let i=0;i<5;i++){const a=i*2.4;b.branch([0,.2,0],[Math.cos(a)*.58,.22,Math.sin(a)*.58],.06,palette.greenLight);}
    out.snowBush=b.finish(1);
  }
  return out;
}
