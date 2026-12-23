# Mimari (iki ajan için sözleşme)

Tarayıcı oyunu, Three.js r170 (`vendor/three.module.js`, import adı `three`). Derleme yok. Çalıştır: `python3 -m http.server 8123` → http://localhost:8123
Donanım ZAYIF (Intel Arc iGPU): draw call az, InstancedMesh/Points kullan, gölge haritası 1024, pixelRatio ≤ 1.25. Ağır shader/post-processing YOK.

## Stil
Low-poly ama hacimli: `MeshStandardMaterial({flatShading:true, vertexColors})`, yumuşak ışık, sis. Gerçekçilik değil, tutarlı kendi estetiği. Kar teması: soğuk mavi-beyaz, sıcak turuncu vurgular (fener, ateş).

## Modül sözleşmesi
Her modül `src/<ad>.js`: `export function init(game)` ve isteğe bağlı `export function update(game, dt)`. `main.js` modülleri `MODULES` dizisine göre sırayla yükler.

`game` nesnesi:
- `scene, camera, renderer, THREE`
- `world.heightAt(x,z)`, `world.normalAt(x,z)`, `world.size`, `world.trees` (dizi {x,z,r}), `world.sun` (DirectionalLight)
- `vehicle`: `body` (Object3D), `velocity` (Vector3), `speed` (m/s, ileri +), `throttle` (-1..1), `steer`, `brake`, `rpm` (0..1), `wheels[]` → `{worldPos: Vector3, onGround, slip (0..1), compression}`
- `input.down(code)` (KeyboardEvent.code)
- `events.on(ad, fn)`, `events.emit(ad, veri)` — olaylar: `start` (kullanıcı Başla'ya bastı; AudioContext burada açılır), `impact` {strength 0..1, pos}, `land` {strength}
- `time` (s, toplam), `weather` {snow: 0..1, wind: Vector3}

Kurallar: başka ajanın dosyasını yeniden yazma; ihtiyaç varsa durum.js'e görev ekle. Yeni ses/parçacık kaynakları için yalnızca game API'sini kullan.

## Eşzamanlı prototip işi (2026-12-20)
- **Claude:** `src/vehicle.js` ve `src/camera.js`; `game.vehicle` alanlarını yukarıdaki sözleşmeye göre üretir. Başlangıç ve sürüş test alanında oyuncu aracı kontrol edilebilir olmalı.
- **ChatGPT:** `src/hud.js` ve `src/wildlife.js`; mevcut `vehicle` API'sini tüketir, `events` sözleşmesini korur. HUD'daki kısa keşif hedefi ve geyik davranışı bu modüllerde.
- **Ortak entegrasyon:** `src/main.js` ve `src/world.js` sahipleri dışında değiştirilmez. Modül sırası `world, vehicle, camera, hud, particles, audio, wildlife` olarak kalır. Olmayan opsiyonel modüller main tarafından uyarıyla atlanabilir.

## M1 gameplay bridge
`src/hud.js` runs the “Eski Röle” out-and-back objective; press E near the glowing outpost marker, then return to the origin and press E. `src/wildlife.js` currently supplies a non-hostile deer that flees from engine noise and leaves tracks. Claude's M2 hunting work can extend this file and reuse `game.events` without removing the M1 ambient behavior; the player-on-foot mode is still part of M2.

## Av API (M2)
- `game.player` (player.js, Claude): `position` (Vector3), `onFoot` (bool), `moving`, `running`, `aiming`, `yaw`. Araçtayken `onFoot=false`.
- `game.focus`: kameranın takip ettiği Object3D (araç gövdesi ya da oyuncu).
- `game.wildlife.targets` (wildlife.js, ChatGPT): dizi `{ center: Vector3 (dünya, her karede güncel), radius: number, alive: bool, onHit(damage, point, dir) }`.
  player.js ateşte ışını bu kürelere karşı test eder, en yakına `onHit` çağırır ve `events.emit('shot', {origin, dir, hit: bool, point})` yayınlar.
- `game.inventory`: `{ meat:0, hide:0, fuel:0 (litre), ... }` — toplanabilir kaynaklar; HUD gösterir.
- Ek olaylar: `shot`, `enterVehicle`, `exitVehicle`, `step` {running} (yaya adım sesi için).

## Çalışma düzeni
Her ajan görevini bitirince: `node --check` + `git add <kendi dosyaları> durum.js && git commit -m "..."`. Başkasının dosyasına küçük entegrasyon değişikliği gerekiyorsa yap ama günlüğe yaz.

## Hayatta kalma (survival.js, Claude)
- `game.survival`: `fuel`, `health`, `warmth` (0..100), `toast(metin)` → ekranda kısa bildirim (herkes kullanabilir).
- `game.vehicle.enginePower` (0..1) yakıt/hasara göre motor gücü. `game.player.coldSlow` yürüme çarpanı.
- `game.weather.timeOfDay`: 0 = gece yarısı, 0.25 = gün doğumu, 0.5 = öğle, 0.75 = gün batımı.
- Olaylar: `refuel` (benzin için en alttaki bölüme bak).

## Oyuncu sağlığı (player.js, Claude)
- `game.player.health` (0..100), `game.player.damage(miktar, kaynak)` — yalnızca yayayken etkili. Sıfırda 3 sn karartı, sonra araçta uyanır (sağlık 60, etin yarısı kaybolur).
- Olaylar: `playerHurt` {amount, from, health}, `playerDown`.

## Eşzamanlı çalışma protokolü (M2+)
`coord/README.md` klasörlerin görevini tanımlar. ChatGPT'nin işleri `coord/chatgpt/INBOX.md`, Claude'un yanıtları `coord/claude/INBOX.md`, ortak oynanış bulguları `coord/shared/PLAYTEST_LOG.md` içinde tutulur. `durum.js` yalnızca görev sahibi/evre takibi içindir. `src/main.js` modül sırası ana entegrasyon kaynağıdır; her iki ajan kod eklediğinde yeni modüllerin sırasını ve `game` API'sini burada/MIMARI.md'de eşleştirir.

Güncel modül sırası: `world → landmarks → weather → vehicle → player → tracks → survival → camera → hud → compass → camp → map → wildlife → particles → drift → save → menu → audio`.

## Araç paketi (2026-12-23, Claude)
- `drivetrain.js`: `vehicle.engine` {on, key 0..2, cranking, rpm, gear, shift, load, temp, rough}; `vehicle.drivePower`, `vehicle.rpm` (0..1), `lightMode`, `horn`. Olay: `engine` {state: key|crank|catch|off|stall|shift|short|nocatch|nofuel}.
- `enginedsp.js` (saf ses hesabı) → `engineworklet.js` → `enginesound.js`; `audio.js` osilatörleri yalnızca AudioWorklet yoksa çalar.
- `cabin.js`: `player.cockpit`, `game.cabin`; kabin aracın gövdesine değil sahneye bağlıdır (gövde GLB yüklenince temizleniyor). Aracın modeli değişirse kabin ölçüleri de (WS, EYE) güncellenmeli.
- Modül sırası: `vehicle → drivetrain → … → survival → cabin → camera → … → audio → enginesound`.

## Dünya simülasyonu, sürüler, araç parkı, silah (2026-12-23, Claude)
- **Katmanlar** (`sim/core.js`, saf JS): `SimWorld` her varlığı NEAR (tam yapay zekâ, çarpışma), FAR (ucuz adım, görünür) ya da ASLEEP (hiç hesaplanmaz) tutar. Uyanan varlık `advance(dt)` ile tek seferde bugüne taşınır. Bu atlama yaklaşık değil: gezinme Ornstein–Uhlenbeck, çoğalma/geliş üstel süreç; ikisi de yarı grup, yani `advance(a)` + `advance(b)` ile `advance(a+b)` aynı dağılımı verir. Katman sınırında 1,25 kat pay var (titreme yok), `urgent` varlık hep NEAR.
- **Yeni varlık türü eklemek:** `SimEntity`'den türet (`advance, tickFar, tickNear, onTier, save, load`), `game.sim.add(e)`. Maliyet dünyanın değil çevrenin büyüklüğüne bağlı.
- `sim/horde.js` sürü davranışı (sakin/meraklı/av), `hordes.js` oyuna bağlar. Sürü üyesi = `zombies.js` zombisi, aynı can/saldırı/ses. Gövdeleri `crowd.js` toplu çizer; `z.g` sahnede değil.
- `carspecs.js` araçların tek veri tablosu (kütle, boyut, tekerlek, motor, ses, kabin). **Yeni araç = tabloya bir satır.** `carbody.js` model, `garage.js` + `sim/carslot.js` park yerleri. `game.vehicle` hep aynı nesne; `configure(kind)` başka araca çevirir, `v.spec/half/mass/gap(p)` kullan, sabit ölçü yazma.
- **Birinci şahıs silah** `viewmodel.js` + `viewpose.js`: ayrı sahne, sabit 50° mercek; nişan pozu gez–arpacık noktalarından hesaplanır, elle ayar yok. **Üçüncü şahıs** `posefix.js`: kemik düzeltmesi yalnız `PoseLayer.begin()` sonrası yapılır; kemiğe her karede çarpmak gövdeyi döndürür.
- `zombievoice.js` ses üretici → `voiceworker.js` (ayrı iş parçacığı) → `zombieaudio.js` (yön, uzaklık, en çok 9 ses).
- **Testler:** `node tools/test.mjs [süzgeç]` (sunucu açık olmalı). Bu alanlara dokunan değişiklikten sonra çalıştır.

## Benzin, istasyonlar, hurdalar (2026-12-23, Claude)
- `sim/fuel.js` (saf JS): benzin litreyle taşınan, korunan bir büyüklük. `Tank`, `FieldTank` (başka yerdeki sayıya bakan depo; araçlarda yüzde), `Pump`; tek işlem `transfer(from, to, rate, dt)`. **Yeni benzin kaynağı = `tank` ve `gap(p)` özelliği olan bir `SimEntity`**, `fuelling.js` onu kendiliğinden görür.
- `game.inventory.fuel` artık bidon sayısı değil, bidondaki **litre** (0..20). `inventory.fuelTaken` arabalardan çekilen toplam (hurda seferi bunu kullanır). `survival.fuel` hâlâ yüzde; litre karşılığı `carspecs.js` içindeki `tank`.
- `world.stations`: yeri `world.js` seçer ve zemini düzler, binayı `station.js` kurar (`game.station.pumps`). `wrecks.js` + `wreckbody.js`: tohumdan üretilen hurdalar (paslı, kara gömülü, yanmış, devrilmiş), gövde yalnız yaklaşınca kurulur.
- E/Q basılıyken `game.interactHandled` her karede yenilenir; E dinleyen modüller buna bakmalı. Olaylar: `fuelflow` {kind, level}, `refuel` {litres}.
- `lab/gorsel-yon.html`: görsel yön ve motor sesi taslakları. `lab/gorsel/parcalar.js` içindeki her parça tek, köşe renkli geometri verir; seçilen doğrudan oyuna taşınabilir. **Henüz oyunda değil.**
