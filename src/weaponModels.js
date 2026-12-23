import * as THREE from 'three';

export const WEAPON_IDS = ['rifle', 'shotgun', 'pistol', 'crossbow', 'axe'];

const WOOD = '#6b4528';
const STEEL = '#33363b';
const DARK = '#222';
const GLOVE = '#323a43';
const SIGHT_ORANGE = '#ff7a2a';

export function buildWeaponModel(id, firstPerson) {
  if (!WEAPON_IDS.includes(id)) throw new Error(`Unknown weapon: ${id}`);
  const group = new THREE.Group();
  const material = (color, metalness = 0, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, metalness, roughness, flatShading: true });
  const wood = material(WOOD), steel = material(STEEL, 0.6, 0.35), dark = material(DARK), gloveMat = material(GLOVE);
  const box = (name, size, pos, mat, rot) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.name = name; mesh.position.set(...pos); if (rot) mesh.rotation.set(...rot); group.add(mesh); return mesh;
  };
  const cylinder = (name, radiusTop, radiusBottom, length, pos, mat, radial = 8, axis = 'z') => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, length, radial), mat);
    mesh.name = name; mesh.position.set(...pos); mesh.rotation.x = axis === 'z' ? Math.PI / 2 : 0; group.add(mesh); return mesh;
  };
  const muzzle = new THREE.Object3D(); muzzle.name = 'muzzle'; group.add(muzzle);
  let pump = null, bolt = null;
  if (id === 'rifle') {
    box('stock', [.105,.13,.43], [0,-.015,.3], wood);
    box('receiver', [.115,.13,.24], [0,.025,-.03], steel);
    cylinder('barrel', .027,.027,.58,[0,.045,-.43],steel);
    box('sight', [.025,.035,.035],[0,.08,-.64],dark); box('trigger', [.018,.065,.09],[0,-.07,.04],steel);
    muzzle.position.set(0,.045,-.72);
  } else if (id === 'shotgun') {
    box('stock',[.12,.14,.32],[0,-.015,.3],wood);
    box('receiver',[.13,.14,.2],[0,.02,-.04],steel);
    cylinder('thick barrel',.035,.035,.48,[0,.045,-.38],steel);
    pump=box('wood pump',[.105,.09,.2],[0,-.035,-.34],wood);
    cylinder('under tube',.023,.023,.39,[0,-.045,-.4],dark);
    box('trigger', [.018,.06,.085],[0,-.07,.055],steel); muzzle.position.set(0,.045,-.63);
  } else if (id === 'pistol') {
    box('grip',[.09,.22,.11],[0,-.115,.035],[wood,dark][0]);
    box('slide',[.105,.085,.23],[0,.045,-.075],steel);
    box('trigger guard',[.07,.012,.075],[0,-.045,-.025],dark);
    cylinder('pistol barrel',.014,.014,.2,[0,.045,-.1],dark); muzzle.position.set(0,.045,-.2);
  } else if (id === 'crossbow') {
    const composite = material('#20252b', .3, .5), cord = material('#c9c3b2');
    // stock: butt, slim wrist with a pistol grip, long fore-end with the bolt groove on top
    box('butt', [.042,.105,.1], [0,-.02,.35], wood); box('cheek', [.036,.05,.16], [0,.02,.25], wood);
    box('wrist', [.034,.045,.12], [0,.012,.14], wood); box('grip', [.032,.1,.04], [0,-.06,.135], wood, [.35,0,0]);
    box('fore-end', [.046,.042,.36], [0,.012,-.1], wood); box('groove l', [.008,.012,.4], [-.013,.039,-.1], steel); box('groove r', [.008,.012,.4], [.013,.039,-.1], steel);
    box('lock', [.05,.04,.06], [0,.02,.09], steel); box('trigger', [.008,.032,.01], [0,-.018,.095], steel);
    box('guard', [.012,.004,.06], [0,-.036,.095], steel);
    // bow: riser and two swept, tapering limbs, string drawn back to the lock
    box('riser', [.07,.04,.05], [0,.02,-.3], composite);
    for (const side of [-1, 1]) {
      const tips = [[.035,-.31],[.13,-.325],[.215,-.29],[.27,-.225]];
      for (let i = 0; i < 3; i++) {
        const [x0,z0] = tips[i], [x1,z1] = tips[i+1], len = Math.hypot(x1-x0, z1-z0);
        box('limb', [len+.008, .034-i*.007, .013-i*.002], [side*(x0+x1)/2, .024, (z0+z1)/2], composite, [0, side*Math.atan2(-(z1-z0), x1-x0), 0]);
      }
      const len = Math.hypot(.27, .285), str = cylinder('string', .0016, .0016, len, [side*.135, .034, -.0825], cord, 5);
      str.rotation.set(Math.PI/2, 0, side*Math.atan2(.27, .285), 'YXZ'); str.rotation.set(0,0,0); str.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), new THREE.Vector3(side*.27, 0, -.285).normalize());
    }
    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(.03,.004,6,16), steel); stirrup.rotation.x = Math.PI/2; stirrup.position.set(0,.01,-.355); group.add(stirrup);
    // the bolt lies in the groove and disappears after the shot
    bolt = new THREE.Group(); group.add(bolt);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.0042,.0042,.4,6), wood); shaft.rotation.x = Math.PI/2; shaft.position.set(0,.045,-.14); bolt.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.009,.032,5), steel); tip.rotation.x = -Math.PI/2; tip.position.set(0,.045,-.355); bolt.add(tip);
    for (const r of [0, 2.1, 4.2]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.001,.016,.045), material(SIGHT_ORANGE)); f.position.set(Math.sin(r)*.009,.045+Math.cos(r)*.009,.03); f.rotation.z = -r; bolt.add(f); }
    // sights: rear ring on a post, front post
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.0085,.0015,8,22), steel); ring.position.set(0,.105,.1); group.add(ring);
    box('rear post', [.004,.057,.006], [0,.068,.1], steel); box('front post', [.0026,.068,.005], [0,.071,-.3], steel);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(.002,8,6), new THREE.MeshBasicMaterial({ color: SIGHT_ORANGE })); bead.position.set(0,.103,-.3); group.add(bead);
    muzzle.position.set(0,.045,-.38); group.userData.bolt = bolt;
    group.userData.box = { zmin: -.36, zmax: .4, ymin: -.1, ymax: .08 };
  } else {
    // felling axe: swept haft, wedge-shaped head with a bright ground edge
    const spots = [[.33,-.004],[.2,.004],[.02,.002],[-.18,-.003],[-.4,0]];
    for (let i = 0; i < 4; i++) {
      const [z0,y0] = spots[i], [z1,y1] = spots[i+1], len = Math.hypot(z1-z0, y1-y0);
      box('haft', [.024,.034,len+.006], [0,(y0+y1)/2,(z0+z1)/2], wood, [Math.atan2(y1-y0, z0-z1),0,0]);
    }
    box('knob', [.028,.05,.03], [0,-.012,.335], wood);
    for (const z of [.14,.17,.2,.23,.26]) box('wrap', [.029,.039,.014], [0,.001,z], dark);
    const wedge = (w0, w1, h0, h1, y0, y1, mat) => {     // tapering block from y0 (thick) to y1 (thin, taller)
      const g = new THREE.BoxGeometry(1,1,1), a = g.attributes.position;
      for (let i = 0; i < a.count; i++) { const low = a.getY(i) < 0; a.setXYZ(i, a.getX(i)*(low?w1:w0), low?y1:y0, -.352 + a.getZ(i)*(low?h1:h0)); }
      g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); group.add(m);
    };
    wedge(.034,.034,.06,.062,.045,-.024,steel); wedge(.034,.014,.062,.12,-.024,-.1,steel); wedge(.014,.0015,.12,.135,-.1,-.122,material('#d6dce1',.6,.25));
    muzzle.position.set(0,-.1,-.352);
  }
  if (id === 'rifle') {
    group.userData.sightHeight = .0975;
    group.userData.scope = true;
  } else if (id === 'shotgun' || id === 'pistol') {
    const sightZ = id === 'shotgun' ? -.57 : id === 'pistol' ? -.155 : -.27;
    const sightTop = id === 'pistol' ? .0875 : id === 'crossbow' ? .0925 : .0925;
    const sightWidth = id === 'pistol' ? .065 : .075;
    // Rear notch: two slim posts leave a clear U-shaped gap in the middle.
    const postHeight = .03, postWidth = .012;
    for (const x of [-sightWidth / 2 + postWidth / 2, sightWidth / 2 - postWidth / 2]) {
      box('rear sight post', [postWidth, postHeight, .018], [x, sightTop - postHeight / 2, sightZ], steel);
    }
    const frontZ = id === 'shotgun' ? -.59 : id === 'pistol' ? -.17 : -.32;
    box('front sight', [.012, .03, .018], [0, sightTop - .015, frontZ], steel);
    const orange = new THREE.MeshStandardMaterial({ color: SIGHT_ORANGE, emissive: SIGHT_ORANGE, emissiveIntensity: .35, roughness: .55 });
    box('front sight dot', [.012, .006, .018], [0, sightTop - .003, frontZ], orange);
    group.userData.sightHeight = sightTop;
    group.userData.sightZ = sightZ;
  }
  group.userData.muzzle=muzzle;
  if (pump) group.userData.pump=pump;
  const hand = (name,pos) => {
    const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(.045,1),gloveMat); mesh.name=name; mesh.position.set(...pos); group.add(mesh); return mesh;
  };
  if (firstPerson) {
    group.traverse(o=>{ if(o.isMesh){o.castShadow=false; o.renderOrder=10;} });
    hand('right glove',[.09,-.08,.12]);
    hand('left glove',id==='axe'?[-.035,-.02,.27]:id==='pistol'?[-.07,-.04,.08]:[.075,-.015,-.34]);
  } else group.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  return group;
}
