import * as THREE from 'three';

const records = [
['Röle kulübesi — Teknisyen günlüğü, gün 1','Manyetometre 40 kat sapıyor. Işık ağaçların hemen üstünde. Kayıt cihazı boşluğu kaydediyor ama kaydı dinlediğimde bir nefes var.'],
['Benzin istasyonu — Kasiyer notu','Kamyon şoförleri gece durmuyor artık. Biri dedi ki yolda yürüyenler başlarını hep kuzeye çeviriyor. Hepsi. Aynı anda.'],
['Bekçi kulübesi — Orman bekçisi raporu','Geyikler ışık çıkınca otlamayı bırakıp gökyüzüne bakıyor. Kurtlar ulumuyor. Sessizlik bir ses gibi.'],
['Helikopter enkazı — Kara kutu dökümü','...görüş sıfır değil, görüş fazla. Her yer aydınlık ama gölge yok. Pilot: ‘yukarısı aşağıda’ diyor... (kayıt kesik)'],
['Terk köy — Bir çocuğun defteri','Annem uyumuyor. Gece camın önünde duruyor ve ışığa şarkı söylüyor ama ağzı açılmıyor.'],
['Kontrol noktası — Askeri emir','Ateş açın, ama kulak tıkacı takın. Tekrar ediyorum: çığlık atanları dinlemeyin. Dinleyen personel derhal çitin dışına alınacak.'],
['Göl kıyısı kulübe — Leyla Arda, ses kaydı','Buz neden çatlamıyor biliyor musun? Altında bir şey onu tutuyor. Gölün yüzeyi ışığın aynası. Aralık yukarıda değil — aşağıda da var.'],
['Karantina üssü — Gizli brifing','Kod adı DİNLEYİCİ. Hedef: aralığın frekansı. Projektörler iletişim için. Cevap aldık.'],
['Gözetleme kulesi — Nöbetçi karalaması','Üçüncü gece. Aralık açıldı. Sayıyorum ama sayılar geri gidiyor.'],
['Kardeşinin telsizi','Işık aşağı iniyor. Gelme. ...Ama geldiysen, ateşi söndürme. Ateş bizim sesimiz. Onunki değil.'],
];
let objects=[], panel, journal, humTimer=0, typeTimer=0, typing=false, active=null;
const style = `#lore-read,#lore-journal{position:fixed;inset:0;z-index:90;display:none;align-items:center;justify-content:center;background:#020609c9;color:#cbd9d4;font:16px Georgia,serif}#lore-paper{width:min(620px,82vw);padding:36px 42px;background:radial-gradient(ellipse,#182324,#090e10 75%);border:1px solid #71898266;box-shadow:0 0 45px #75ffcf18;white-space:pre-wrap;line-height:1.75}#lore-paper h2{color:#a7d8c8;font-size:19px;font-weight:normal}#lore-close{opacity:.65;font:12px sans-serif;margin-top:24px}#lore-journal{align-items:flex-start;padding:8vh 8vw;box-sizing:border-box}#lore-journal #lore-paper{max-height:80vh;overflow:auto}#lore-list button{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #ffffff18;color:#b9d1c9;padding:10px;cursor:pointer;font:14px Georgia}#lore-text{margin-top:20px;min-height:80px}`;
function position(game, id){const w=game.world, poi=w.pois||[], cabins=w.cabins||[]; let q;
 if(id===0){const c=cabins.filter(a=>Math.hypot(a.x,a.z)>30).sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))[0];q=c||cabins[0];}
 else if(id===6){q=cabins.slice().sort((a,b)=>Math.hypot(a.x-w.lake.x,a.z-w.lake.z)-Math.hypot(b.x-w.lake.x,b.z-w.lake.z))[0];}
 else if(id===9) return new THREE.Vector3(w.lake.x,w.heightAt(w.lake.x,w.lake.z)+.6,w.lake.z);
 else {const names=['','benzin istasyonu','bekçi kulübesi','helikopter enkazı','terk köy','kontrol noktası','','KARANTİNA ÜSSÜ','gözetleme kulesi'];q=poi.find(x=>x.label===names[id]);}
 const angle=id*2.4, x=(q?.x||0)+Math.cos(angle)*4,z=(q?.z||0)+Math.sin(angle)*4;return new THREE.Vector3(x,game.world.heightAt(x,z)+.35,z);}
export function init(game){
 const st=document.createElement('style');st.textContent=style;document.head.appendChild(st);
 panel=document.createElement('div');panel.id='lore-read';panel.innerHTML='<div id="lore-paper"><h2></h2><div id="lore-body"></div><div id="lore-close">E / Esc kapat</div></div>';document.body.appendChild(panel);
 journal=document.createElement('div');journal.id='lore-journal';journal.innerHTML='<div id="lore-paper"><h2>Günlük</h2><div id="lore-list"></div><div id="lore-text"></div><div id="lore-close">J / Esc kapat</div></div>';document.body.appendChild(journal);
 let found=new Set();try{if(!location.search.includes('test'))found=new Set(JSON.parse(localStorage.getItem('sinir-bolgesi-lore')||'[]'));}catch{}
 game.lore={found,count:found.size,total:10};
 objects=records.map((r,i)=>{const g=new THREE.Group(), paper=new THREE.Mesh(new THREE.BoxGeometry(.48,.025,.34),new THREE.MeshStandardMaterial({color:'#8a978b',emissive:'#243b35',emissiveIntensity:.18,flatShading:true}));g.add(paper);const dot=new THREE.Mesh(new THREE.OctahedronGeometry(.1,0),new THREE.MeshStandardMaterial({color:'#7dffd0',emissive:'#7dffd0',emissiveIntensity:.7,flatShading:true}));dot.position.y=.22;g.add(dot);g.position.copy(position(game,i));game.scene.add(g);return {g,dot,i};});
 game.compass?.markers.push({color:'#7dffd0',label:'KAYIT',get:()=>{const p=game.player?.position;if(!p)return null;let b=null,d=120;for(const o of objects)if(!game.lore.found.has(o.i)&&(o.i!==9||(game.weather?.daylight??1)<0.3)){const n=p.distanceTo(o.g.position);if(n<d){d=n;b=o.g.position;}}return b;}});
 document.addEventListener('keydown',e=>{if(e.code==='Escape'&&(panel.style.display==='flex'||journal.style.display==='flex')){panel.style.display=journal.style.display='none';return;}if(e.code==='KeyJ'&&!e.repeat){journal.style.display=journal.style.display==='flex'?'none':'flex';renderJournal(game);}if(e.code==='KeyE'&&!e.repeat&&game.player?.onFoot){if(game.interactHandled===game.time)return;let best=null,d=2.5;for(const o of objects)if(!game.lore.found.has(o.i)&&(o.i!==9||(game.weather?.daylight??1)<0.3)){const n=game.player.position.distanceTo(o.g.position);if(n<d){d=n;best=o;}}if(best){game.interactHandled=game.time;read(game,best.i);}}});
}
function renderJournal(game){const list=journal.querySelector('#lore-list');list.innerHTML='';records.forEach((r,i)=>{const b=document.createElement('button');b.textContent=game.lore.found.has(i)?r[0]:'— ? —';b.onclick=()=>journal.querySelector('#lore-text').textContent=game.lore.found.has(i)?r[1]:'— ? —';list.appendChild(b);});}
function read(game,i){active=i;game.lore.found.add(i);game.lore.count=game.lore.found.size;try{if(!location.search.includes('test'))localStorage.setItem('sinir-bolgesi-lore',JSON.stringify([...game.lore.found]));}catch{}objects[i].g.traverse(o=>{if(o.material){o.material= o.material.clone();o.material.transparent=true;o.material.opacity=.35;}});panel.querySelector('h2').textContent=records[i][0];panel.querySelector('#lore-body').textContent='';panel.style.display='flex';typing=true;typeTimer=0;game.events.emit('lore',{id:i,count:game.lore.count});}
export function update(game,dt){for(const o of objects){o.g.rotation.y+=dt*.22;o.dot.rotation.y+=dt*.5;o.dot.position.y=.22+Math.sin((game.time||0)+o.i)*.035;if(o.i===9)o.g.visible=(game.weather?.daylight??1)<.3&&!!game.aurora?.visible;}
 if(typing&&active!==null){typeTimer+=dt;if(typeTimer>.025){const body=panel.querySelector('#lore-body');body.textContent=records[active][1].slice(0,body.textContent.length+1);if(body.textContent.length>=records[active][1].length)typing=false;typeTimer=0;}}
 const p=game.player?.onFoot?game.player.position:null;if((game.weather?.daylight??1)<.3&&p){let d=15;for(const o of objects)d=Math.min(d,p.distanceTo(o.g.position));humTimer-=dt;if(d<15&&humTimer<=0){game.events.emit('loreHum',{dist:d});humTimer=2;}}}
