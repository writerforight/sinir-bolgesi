# Açık Dünya Sandbox Oyunu — Taslak v0.2

Kaynak: ChatGPT ile yapılan karar oturumu (2026-12-20). Kararlar kullanıcıya aittir; ajanlar yalnızca "öneri" ekler.

## Kararlaştırıldı
- **Tür:** Açık dünya keşif + hayatta kalma sandbox'ı. 1 (araba) ve 2 (av/silah) merkezde; 3 (swarm/karınca stratejisi) sonra, grafiksiz harita tabanlı ayrı mod.
- **Dünya:** Vahşi sınır bölgesi — orman, dağ geçidi, açık arazi, terk edilmiş yerleşimler tek haritada.
- **Tehditler:** Karışım — doğa/arazi, yaban hayatı, insan grupları. Zombi = sonradan takılabilen katman.
- **Zorluk:** Oyuncu dünya ayarlarından seçer.
- **Görsel:** Özgün, tutarlı stil (Hytale yönü ama daha az çocuksu). Sade insansı yüzler; araç fiziği (tekerlek dönüşü, süspansiyon, zemin teması) belirgin.

## Ana döngü
Hedef seç → araçla çık → keşfet → kaynak/bilgi bul → tehlikeye karar ver → güvenli noktaya dön ya da devam et → sonraki sefere hazırlan.

## Esnek katmanlar (modüler, sonradan değiştirilebilir)
- **Araç:** hasar, yakıt, arazi, parça geliştirme
- **Kaynaklar:** araç/ekipman/barınak; detay seviyesi zorluğa bağlı
- **Tehditler:** hayvan/insan/zombi aynı "karşılaşma" sistemine bağlanır
- **Hedef:** başlangıç hedefi + serbest oyun

## Açık konular
- İklim, harita ölçeği, bölgelerin bağlantısı
- Motor/teknoloji (donanım: Intel Arc iGPU, 14 GB RAM → hafif kalmalı)
- İlk oynanabilir prototipin kapsamı

## Öneriler — dünya ve ilk prototip

### Dünya düzeni
- **İklim önerisi:** Ilıman karasal, dört mevsimi olan bir sınır bölgesi. İlk sürümde mevsimleri simüle etmek yerine tek bir geç yaz/sonbahar dönemi kullanmak; yağmur ve sis gibi kısa hava olaylarıyla atmosfer vermek kapsamı düşük tutar.
- **Harita ölçeği önerisi:** İlk prototipte yaklaşık 2 × 2 km'lik kompakt bir oyun alanı. Bu, araçla birkaç dakikada bir hedefe ulaşmayı ve sürüş hissini sık sık sınamayı sağlar. Sonraki aşamada bölgeler ayrı yüklenen daha büyük bir dünyaya genişletilebilir.
- **Bölge bağlantısı önerisi:** Tek, kesintisiz bir prototip haritasında orman, açık arazi ve küçük bir terk edilmiş yerleşim; dağ geçidini şimdilik harita sınırındaki kapalı rota olarak göster. Bölgeler ana yol ve iki alternatif toprak patikayla bağlanır. Her bağlantı farklı zemin ve risk sunar; oyuncu kısa/güvenli yol ile uzun/ödüllü yol arasında seçim yapar.
- **Başlangıç noktası önerisi:** Harita kenarında küçük bir güvenli kamp; yakıt/onarım ve görev panosu burada bulunur. İlk keşif hedefi yakındaki terk edilmiş bir kontrol noktasına yerleştirilir.

### İlk oynanabilir prototip kapsamı
- **Amaç:** Oyuncunun araca binip kısa bir keşif gezisine çıkmasını, bir kaynak/işaret bulmasını ve kampa dönmesini uçtan uca oynatmak.
- **Harita:** Yukarıdaki 2 × 2 km önerisinin küçültülmüş test alanı; kamp, bir ana yol, bir toprak patika, orman ve terk edilmiş kontrol noktası. Önce kilometre ölçeği yerine 5–10 dakikalık gidiş-dönüş süresi hedeflensin.
- **Araç:** Tek araç; temel gaz/fren/direksiyon, kamera, tekerlek ve süspansiyon tepkisi, yakıt göstergesi ve basit hasar. Parça envanteri ve ayrıntılı tamir sistemi bu dilime alınmasın.
- **Etkileşim ve hedef:** Kamp panosundan tek hedef al; kontrol noktasında bir erzak kasasını bul/işaretle; oyuncu isterse kampa dönsün. Basit HUD'da hedef yönü, yakıt ve araç durumu gösterilsin.
- **Tehdit:** Bir yaban hayvanı türü (öneri: geyik) yalnızca karşılaşma/kaçınma davranışıyla yer alsın. Saldırı, silah ve insan düşmanları sonraki dilime bırakılsın.
- **Başarı ölçütü:** Oyuncu hedefi alabilmeli, aracı sürebilmeli, en az iki zemin türünün farkını hissedebilmeli, hedefi bulup güvenli noktaya dönebilmeli. Bu dilimin amacı içerik miktarını değil, sürüş ve keşif döngüsünü doğrulamak.
- **Teknik sınır önerisi:** Düşük donanım hedefi için test alanı küçük, eşzamanlı etkin nesne sayısı sınırlı ve görsel ayrıntı kademeli olsun. Motor seçimi kesinleşene kadar bu, motor bağımsız kapsam notudur.

## Öneriler — oynanışın somutlaştırılması

### Keşif gezisi nasıl işler?
1. **Hazırlık:** Oyuncu panodan bir söylenti/iş alır, hedefi haritada görür ve araca yakıt ya da küçük bir ekipman seçer. Hazırlık menüsü kısa tutulur; oyuncu her sefere uzun envanter yönetimiyle başlamaz.
2. **Yol seçimi:** Haritada hedefe giden en az iki rota bulunur. Ana yol daha uzun ama araç için elverişlidir; kestirme patika kısa sürer, fakat çamur, taş veya dar geçit nedeniyle aracı zorlar.
3. **İz sürme:** Hedefi doğrudan HUD oku göstermesin. Oyuncu yol levhası, duman, teker izi, harita notu veya telsiz cızırtısı gibi ipuçlarını takip ederek son yaklaşmayı bulsun. İpucu kaçırılırsa görev kilitlenmesin; çevreyi arayarak bulunabilsin.
4. **Karar anı:** Hedefte kaynak veya bilgi bulunur; toplamak zaman ve araçtan uzaklaşmayı gerektirir. Çevrede hayvan izi/uzak ses varsa oyuncu hemen dönmek, çevreyi kontrol etmek ya da daha derine girmek arasında karar verir.
5. **Dönüş ve sonuç:** Kamp, görev tamamlandığında veya oyuncu vazgeçtiğinde ilerlemeyi kaydeder. Getirilen kaynaklar araç onarımı ya da yeni keşif ekipmanına gider. Yolda kalmak oyunu bitirmez: eldeki basit acil durum kitiyle aracı geçici çalıştırma veya yürüyerek kampa dönme seçeneği bulunur.

### Araç ve kaynak ekonomisi
- **Öneri — sürüş karakteri:** Araç ağır ve okunaklı hissettirsin; hızdan çok zemin teması önemli olsun. Asfaltta daha kararlı, toprakta daha kaygan, çamurda daha yavaş ve yön değiştirmesi daha zor olsun. İlk sürümde lastik başına gerçekçi simülasyon yerine, zemin türüne göre ayarlanan basit tutuş/ivme değerleri yeterli.
- **Öneri — arıza dili:** Hasar doğrudan rastgele ölümcül sonuç doğurmasın. Darbe sonrası direksiyon çekmesi, motor gücünün azalması veya yakıt kaçağı gibi anlaşılır belirtiler göstersin. HUD uyarısı ve araç sesi aynı sorunu işaret etsin.
- **Öneri — karar ekonomisi:** Yakıt ve hasar, seferin erişebileceği mesafeyi belirlesin; açlık/susuzluk gibi sayaçlar prototipe eklenmesin. Böylece hayatta kalma baskısı araç ve rota kararına bağlanır, ayrı sayaç bakımıyla oyuncu yorulmaz.
- **Öneri — kaynak sınıfları:** İlk tam oyunda kaynaklar üç grupta düşünülebilir: sarf (yakıt, ilk yardım), onarım (hurda, parça) ve bilgi (harita/konum kaydı). Bilgi fiziksel yük oluşturmaz; keşfi kalıcı ilerlemeye dönüştürür.
- **Öneri — geliştirme:** Parça yükseltmeleri yeni seçenek açsın, zorunlu güç eşiği yaratmasın. Örnek: daha iyi lastik çamur rotasını rahatlatır; geniş depo daha uzun sefere izin verir; vinç aracı kurtarma seçeneklerini artırır. Her yükseltmenin ağırlık veya maliyet gibi küçük bir bedeli olabilir.

### Karşılaşma sistemi
- **Öneri:** Hayvan, insan grubu ve gelecekteki zombi katmanı aynı basit aşamalar üzerinden çalışabilir: iz/ses → oyuncunun fark etmesi → yaklaşma veya kaçınma → sonuç. Her tehdit aşamaları farklı davranışla doldurur; örneğin geyik çoğunlukla kaçar, insan grubu uyarabilir veya alanını koruyabilir.
- **Öneri:** Karşılaşma oyuncuya okunabilir işaret versin: taze iz, kırık dal, uzaktan ses, görünür siluet. Tehlikeyi yalnızca ekranda aniden beliren düşmanla başlatmamak gerilim ve seçim yaratır.
- **Öneri:** Araç güçlü bir güvenlik ve hareket aracı, ama kusursuz çözüm olmasın. Motor sesi hayvanı ürkütebilir; dar patikada araçtan inmek gerekebilir; terk edilen araç dönüşte hasar alabilir. İlk prototipte bunlardan yalnızca hayvanın araç sesine tepki vermesi denenebilir.
- **Öneri:** Silahlar ana oyunda av ve savunma için yer alacaksa mühimmat, ses ve taşıma kapasitesi birlikte dengelensin. Gürültü yakındaki karşılaşmaları etkilesin; silahlı çatışma her hedef için en kolay yol olmasın.

### İlk sefer için örnek görev: “Eski röle”
- **Başlangıç:** Kamp telsizi, kuzey kontrol noktasından gelen kesik bir sinyali yakalar. Görev panosunda yaklaşık konum ve elle çizilmiş bir yol notu görünür.
- **Yol:** Ana yol güvenli ama dolambaçlıdır. Orman patikası daha kısa; yağmur sonrası çamurludur. Oyuncu aracı seçtiği rotaya göre sürer.
- **Keşif:** Kontrol noktasının dışındaki geyik izleri, yakındaki hayvanı haber verir. Geyik motor sesini duyunca kaçar; oyuncu çevredeki hareketi fark edip doğrudan kasaya mı gideceğine yoksa kısa süre gözlem mi yapacağına karar verir.
- **Buluntu:** Röle çalışmaz; yanında bir parça ve başka bir yerleşime dair harita notu vardır. Parça araca küçük onarım sağlar, not sonraki hedefi açar.
- **Dönüş:** Yakıtı azalan oyuncu ana yoldan dönmeyi veya patikayı tekrar kullanmayı seçer. Kamp dönüşü, bulunan not görev panosuna yeni bir söylenti ekler.
- **Neden işe yarar:** Tek görev içinde sürüş, rota seçimi, çevresel ipucu, hayvan karşılaşması, kaynak ve kalıcı keşif ödülü gösterilir; silah veya büyük hikâye sistemi gerektirmez.

### Prototip geliştirme sırası
1. **Sürüş kumandası:** Düz zemin ve basit araçla gaz/fren/direksiyon, kamera ve geri vites hissini kur. Önce sürekli oynanabilir ve kontrol edilebilir olmasını sağla.
2. **Zemin farkı:** Aynı test parkuruna sert yol ve çamurlu bölüm ekle. Hız/tutuş farkı anlaşılır mı, araç takılırsa oyuncu ne yapıyor gözle.
3. **Küçük saha:** Kamp, yol, patika ve kontrol noktasını birleştir; başlangıç ve dönüş koşullarını ekle.
4. **Keşif hedefi:** Panodan hedef alma, çevresel ipucunu bulma, kasayla etkileşim ve kamp dönüşü kaydını bağla.
5. **Tek canlı:** Geyik için iz, görünme, ürküp kaçma ve tekrar ortaya çıkma davranışını ekle. Ses ve mesafe tepkisini görsel işarete bağla.
6. **Kısa kullanıcı denemesi:** Oyuncuya açıklama vermeden bir seferi oynat; nerede kaybolduğu, rotayı niçin seçtiği ve dönüş kararını neyin etkilediğini not et. Bu gözlemden sonra harita ve HUD'ı düzelt.

### Prototip dışı tutma önerisi
İlk dilimde silahlı çatışma, insan grupları, zombi, üs kurma, çok oyunculu mod, mevsim simülasyonu, ayrıntılı envanter, kapsamlı üretim ve prosedürel dünya üretimi bulunmasın. Bunlar temel sürüş-keşif döngüsü eğlenceli ve anlaşılır hale geldikten sonra ayrı ayrı eklenip değerlendirilebilir.

## Kararlaştırıldı (2026-12-21, kullanıcı)
- Harita 2 kat (~1.3 km), chunk (parça) yüklemesiyle.
- Askerler tarafsız / karantina: zombilere ateş eder; oyuncu yasak alana girerse önce uyarır, sonra ateş eder.
- Hazır paketler: Kenney, Quaternius, Poly Haven, ambientCG, Freesound (yalnız CC0) indirilebilir; her indirme sohbette dosya adı, kaynak, boyutla bildirilir.
- Hikâye tonu: kozmik korku — kuzey ışıklarının altında açıklanamayan bir şey; zombiler bir belirti.
- Yol haritası: (1) nişan alırken gövde dönme hatası + kar yağışı görünümü, (2) chunk sistemi + harita 2x, (3) ağaç çeşitliliği + doku yenileme, (4) askeri üsler, bekçi kuleleri, devriye, asker–zombi çatışması, (5) sabah zombi ayarı, (6) CC0 silah modeli/doku/ses, (7) hikâye + seferler.
