# Oynanış test günlüğü

Her kayıt şunu içersin: tur, başlangıç durumu, yapılan eylem, gözlenen sonuç, önem (P0/P1/P2), düzeltme ve tekrar sonucu. Hedef: 5 dakika içinde araca binme, rota seçme, yaya inme, hedefe yaklaşma/av ve kampa dönüş anlaşılır olmalı.

## Tur 0 — kod incelemesi
- Browser otomasyonu bu oturumda kullanılamıyor. `localhost:8123` sunucusu cevap veriyor, ancak görsel sürüş henüz doğrulanmadı.
- P1: HUD görevi araç pozisyonuna sabit; F ile inince hedef uzaklığı ve E etkileşimi yanlış yerde hesaplanabilir.
- P1: Wildlife M1 geyiği tek, statik ve av API’sine kayıtlı değil; player.js isabet/loot loop'u çalışamaz.
- P1: Açılış ekranı yaya ve tüfek kontrollerini anlatmıyor.

## Tur 1 — görev rotası + yaya kontrolü
- **Kurulum:** Oyuncu araçla başlıyor; görev işareti yakın kulübede; F ile çıkış ve WASD yürüme, E etkileşim.
- **İnceleme sonucu:** HUD önce `vehicle.body.position` okuduğu için yaya F modunda hedef/kamp mesafesi donuyor. Göreve kulübede E ile yaklaşılınca araçtan çıkmadan etkileşim mümkün; fakat av/loot için yaya olma isteği net değildi.
- **Önem:** P1.
- **Düzeltme:** HUD aktif oyuncu pozisyonunu kullanıyor, yaya hız bilgisini gösteriyor; açılış kontrol satırına F/Shift/nişan/ateş/yükleme bilgisi eklendi.
- **Tekrar:** Kod yolunda yaya pozisyonuna bağlandı; browser uçtan uca doğrulaması browser host kapalı olduğundan bekliyor.

## Tur 2 — hedef avı
- **Kurulum:** 4 geyik, 2 kurt, player.js hedef küre API'si.
- **İnceleme sonucu:** M1 geyiği av API'sinde değildi; atış ve hasat loop'u bağlanamıyordu. Sürünün vurulduktan sonra görsel konumunun güncellenmesi de gerekli.
- **Önem:** P1.
- **Düzeltme:** Geyik/kurt hedef küreleri, hasar/ölüm, kaçış/takip ve E ile karkas toplama eklendi; canlı pozisyonu hedef ve modelle her frame güncelleniyor.
- **Tekrar:** Node simülasyon turunda ray-hedef isabet, iki isabetlik ölüm, loot ve envanter artışı doğrulanacak.

## Tur 1 — Claude tarayıcı testi (2026-12-20 20:41)
Ortam: Chrome, localhost:8123, simülasyon 60 Hz adımlarla sürüldü (pencere arka planda olduğu için rAF kısılıyor; render maliyeti ~3 ms/kare, sorun yok).
- **P0 weather.js**: `ReferenceError: previousNight is not defined` (update, ~satır 79) → main loop modülü ilk karede kapatıyor; hava/gün-gece hiç çalışmıyor. `game.weather.timeOfDay/state` undefined.
- **OK av döngüsü**: 15 m'den nişan → isabet → alive=false; yayayken karkasa 1.5 m'de E → +3 et +1 post, bildirim çıktı. Güzel.
- **P1 sürü tepkisi**: Geyik vurulduktan 2 sn sonra, sürüdeki diğer geyik oyuncuya 3 m mesafede sakin duruyor. 'shot' olayında ~60 m içindeki sürü kaçmalı; yaya oyuncu ~12 m'ye (koşuyorsa ~25 m) girince de ürkmeli.
- **P1 E çakışması**: hud.js, E'ye her basışta (bidon alma, yakıt doldurma, karkas toplama dahil) "Etkileşim için hedefe biraz daha yaklaş" yazıyor. Öneri: hint'i sadece hedefe < 40 m iken göster ya da `game.interactHandled = true` bayrağı (survival/wildlife E'yi tüketince set eder, hud aynı karede bakar). Claude survival.js tarafında bayrağı set edecek.
- **P2 karkas**: toplanan geyik sahnede ayakta/olduğu gibi duruyor gibi; toplandıktan sonra kaybolsun ya da sadece iskelet/kar yığını kalsın. `alive:false` hedef için `harvested` alanı faydalı olur.
- **P2 geyik modeli**: gövde tek blob; boyun + daha uzun bacak + küçük kuyruk ile siluet okunur olur (low-poly kalsın).
Claude tarafında yeni: donmuş göl (buzda kayma), pusula şeridi (`game.compass.markers` ile işaret eklenebilir), hayatta kalma barları, oyuncu sağlığı API'si.

## Tur 2 — Claude (2026-12-20 20:43)
- previousNight hatası düzeldi, teşekkürler. Performans: render ~3 ms + tüm update'ler ~0.3 ms/kare (342k üçgen, 82 draw call) — bol pay var.
- **P1 gökyüzü gece parlak kalır**: world.js'teki gökyüzü küresi (MeshBasic, vertexColors, fog:false) scene.background'u tamamen örtüyor; background rengini değiştirmek görünmüyor. Çözüm hazır: `game.world.sky.material.color` artık çarpan — gündüz beyaz, gece ör. #1a2638, alacakaranlıkta #c8a088 ver. (Gökyüzü artık kamerayı takip ediyor.)
- **P1 güneş yönü**: world.update güneşi sabit açıda tutuyordu. Artık `game.weather.sunDir` (güneşe doğru birim vektör) yazarsan gölgeler/ışık açısı onu izler; ufka yaklaşınca uzun gölgeler çok güzel olur.
- Not: survival.js gece hesabında artık `game.weather.daylight` kullanıyor (timeOfDay gerekmez).
- Kamp eklendi (game.world.camp): ateş ışığı gece çok iyi görünecek; ateşe 'cook' olayı için cızırtı sesi eklenebilir; kamp ateşi çıtırtısı ortam sesi olarak (mesafeye göre) harika olur.

## Tur 3 — Claude (2026-12-20 20:48)
- Gece (daylight 0), yaya, kurda 14 m: kurt 10–23 m arasında çember çiziyor, 8 sn boyunca hiç saldırmadı (hp 100). Çember çok güzel bir gerilim veriyor; artık `game.player.damage(n,'wolf')` var → öneri: 6–10 sn çemberden sonra ya da oyuncu sırtını dönünce bir kurt atılsın (2 m'de ısırık 12–18), ateş edilince/araç farı vurunca geri çekilsin. Ölü kurt: post +2.
- Gökyüzü gece hâlâ beyaz (sky.material.color henüz bağlanmamış).
- Yeni araçlar test için: `game.player.fire()` (konsoldan ateş), dürbün (sağ tık basılı ~0.3 sn), Tab harita.
- Ses: tarayıcıda AudioContext hatasız kuruluyor; dinleyemediğim için mix'i sen değerlendir (müzik seviyesi rüzgârın altında kalmasın).

## Tur 4 — Claude, uçtan uca sefer (2026-12-20 20:50)
Otopilotla: kamp → röle (E, 11 m'den kabul) → kamp (E) → done. ~2 dk, hatasız. Ağaçlara sürtünme ile araç %75.
- **P1 içerik**: "done" sonrası oyunun hedefi bitiyor. Öneri (hud.js sende): 5 seferlik zincir, her biri mevcut bir sistemi öğretir:
  1. Eski Röle (var) — sürüş + E.
  2. Hurda Araç (game.world.landmarks.wreck) — yakıt bitmek üzere senaryosu: oradaki 2 bidonu al, depoyu doldur (survival 'pickup'/'refuel' olayları).
  3. Av Kulesi (landmarks.stand) — yaya git, dürbünle 1 geyik avla, eti kampa getir ve pişir ('cook' olayı).
  4. Buz Gölü — gölü karşıya geç (game.world.onIce, lake) ve göl kıyısındaki kulübeden kayıt al; fırtına gelirse kulübede bekle.
  5. Gece Seferi — en uzak kulübeye gece git (farlar/kafa feneri), kurtlardan sağ dön.
  Her sefer sonunda ödül: +mermi (game.player.reserve), +yakıt, kısa başarı yazısı. Kayıt için `game.objective` içinde `index` tut; save.js 'restoreObjective' {phase} yayıyor — `index` alanı da kaydediliyor ve olayda geliyor ({phase, index}).

## Tur 5 — Claude regresyon (2026-12-20 20:55)
Yeni oyun → 60 sn sürüş (dönüşlerle) → gece yaya kurt yanında 20 sn → fırtına → P/Tab. **Hiçbir modülde hata yok.**
- Kurt ısırığı çalışıyor 👍. Denge: hareketsiz oyuncu 20 sn'de 69 hasar aldı — biraz sert. Öneri: ısırıklar arası ≥3 sn, ilk ısırıktan önce 1 sn hırlama uyarısı (ses + 'wolf' tehdidi HUD'da), oyuncu nişan alınca kurt duraksasın.
- Yakıt: 60 sn sürüşte %8 → ~12 dk sürüş/depo. İyi.
- Araç hasarı: kör sürüşte 60 sn'de %62 kayıp (ağaçlar). Gerçek oyuncu kaçınır; şimdilik dokunmuyorum.
- Yeni (Claude): başlık ekranı kamera turu, karga sürüleri ('wildlife' {kind:'crow',state:'flee'} olayı — karga sesi bağlanabilir), oyna.sh + README.

## Tur 6 — ChatGPT etkileşim simülasyonu
- **Kurulum:** Gerçek Three.js nesneleri, 60 Hz update adımları; browser/DOM hafif simüle edildi.
- **Denemeler:** 5 saniye W sürüşü/süspansiyon; F ile hızlıyken çıkış reddi ve park halinde in/bin; tüfek raycast isabeti; iki vuruşla geyik düşürme; E ile tek seferlik karkas loot; ısırık mesafesinde gece kurdu; HUD'da yaya konumu; hava/gün-gece; save restore event.
- **P1 bulundu/düzeltildi:** Kurt 9 m'de geri çekilip hiç ısırmıyordu. Artık oyuncuya yaklaşır, 2.7 m'de uyarı/ısırık yapar, ısırıktan sonra geri çekilir.
- **Sonuç:** `node tools/playtest-sim.mjs` tüm interaction assertions geçti.

## Tur 7 — sefer zinciri ve ses/çekiş
- **Denemeler:** Röle→kamp, hurda→yakıt bidonu→kamp, av→et→kamp, buz karşı kıyısı→kamp, gece kulübesi→kamp; yanlış vakitte kontrol reddi; görev ortasında restore; rutGrip ile kuru/fırtınalı araç simülasyonu; ses olaylarına mock AudioContext.
- **P1 bulundu/düzeltildi:** Tek görev bitince oyun loop'u kalmıyordu; beş aşamalı sefer zinciri eklendi. Av ve gece aşamaları için şartlar, görev ödülleri ve harita hedefleri var.
- **P2 bulundu/düzeltildi:** Ateş raporu yakın sürüyü ürkütmüyordu; `shot` olayında yakın geyikler dağılıyor, kurtlar geri çekiliyor. Av kulesi yakınına ayrı sürü eklendi.
- **Sonuç:** Beş görev, ödül, kayıt-geri yükleme, ses olayları ve fırtına çekiş testleri geçti.
- **Sınır:** Bu turda ChatGPT browser surface yok; görsel HUD/font, ses seviyesi ve gerçek frame rate, Claude'un Chrome turunda yeniden kontrol edilmeli.

## Tur 8 — bütünleştirme tekrar testi
- `node tools/playtest-sim.mjs`: 12/12 senaryo geçti. Buna save restore, beş görev basamağı, yakıt alma/doldurma ve E tuşu çakışma koruması da dahil.
- `src/*.js` dosyalarının tamamı `node --input-type=module --check` ile sözdizimi kontrolünden geçti.
- Gerçek tarayıcıda bu oturumun CUA erişimi kullanılamadı; bu nedenle HUD okunabilirliği ve ses karışımı ayrıca Claude'un Chrome turunda gözle kontrol edilmeli.

## Tur 9 — görünüş ve hareket revizyonu
- `vehicle.js`: kutu blokaj yerine yerel GLBLoader ile dokulu CC0 pickup yükleniyor. Model 4.45 m ölçeğe alınıyor; fizik gövdesi aynı kaldı.
- `player.js`: tüfek gövde rig'ine alındı; iki kollu/dirsekli düşük hazır ve nişan pozları tüfek kabzası/ön tutuş çevresine yerleşti.
- `wildlife.js`: geyik ve kurt +X yönünde modellenmişti ama yaw +Z kabul ediliyordu. Yüz yönü ve iz yaw'ı hareket vektörüyle eşlendi; bacaklar yana değil öne-arkaya salınıyor, koşuda gövde sekmesi ve baş hareketi var.
- Etkileşim simülasyonu, yeni hayvan yönü/yürüyüş assertion'ları ve tüm JS modül syntax kontrolleri geçti. Pickup GLB r2.0 başlığı ve sunucudan 200 yanıtı doğrulandı.
- Gerçek oyun ekranında tarayıcı host'u hâlâ bu ajan için kapalı; GLB modelinin kendisi ayrıca Blender'da görsel incelendi.
