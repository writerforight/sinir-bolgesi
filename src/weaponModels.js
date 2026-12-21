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
    box('stock',[.09,.1,.75],[0,0,.03],wood);
    box('rail',[.06,.045,.58],[0,.065,-.035],steel);
    box('bow center',[.1,.1,.12],[0,.03,-.36],dark);
    box('bow limb left',[.045,.055,.34],[-.32,.035,-.36],wood,[0,0,-.12]);
    box('bow limb right',[.045,.055,.34],[.32,.035,-.36],wood,[0,0,.12]);
    // Taut bowstring as a light, thin line across the forward limbs.
    const stringGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.34,.04,-.48),new THREE.Vector3(0,.04,-.2),new THREE.Vector3(.34,.04,-.48)]);
    const string = new THREE.Line(stringGeo,new THREE.LineBasicMaterial({color: '#aaa'})); string.name='bowstring'; group.add(string);
    bolt=cylinder('bolt shaft',.008,.008,.62,[0,.095,-.16],wood,6);
    const tip=new THREE.Mesh(new THREE.ConeGeometry(.018,.055,5),steel); tip.name='bolt tip'; tip.rotation.x=-Math.PI/2; tip.position.set(0,.095,-.5); group.add(tip);
    muzzle.position.set(0,.04,-.52); group.userData.bolt=bolt;
  } else {
    box('haft',[.065,.065,.7],[0,0,.05],wood);
    box('axe head',[.1,.2,.17],[0,.025,-.34],steel);
    box('bright cutting edge',[.025,.18,.15],[-.062,.025,-.34],material('#c5cbd0',.35,.3));
    muzzle.position.set(0,.025,-.38);
  }
  if (id === 'rifle') {
    group.userData.sightHeight = .0975;
    group.userData.scope = true;
  } else if (id === 'shotgun' || id === 'pistol' || id === 'crossbow') {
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
