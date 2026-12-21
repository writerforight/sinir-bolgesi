window.DURUM = {
  "proje": "Sınır Bölgesi — karlı açık dünya",
  "faz": "M3: animasyonlar + FPS modu + zombi modu",
  "gorevler": [
    {"id": 30, "baslik": "M3 · Araç: CC0 pikabın gömülü tekerleklerini kes, dönen/yaylanan simüle tekerlekleri geri getir", "sahip": "claude", "durum": "bitti"},
    {"id": 31, "baslik": "M3 · FPS modu (V): birinci şahıs, elde tüfek (viewmodel), yürüme sallantısı, geri tepme, şarjör animasyonu", "sahip": "claude", "durum": "bitti"},
    {"id": 32, "baslik": "M3 · Karakter animasyonları: nefes, yürü/koş, nişan, geri tepme, şarjör, bayılma", "sahip": "claude", "durum": "bitti"},
    {"id": 33, "baslik": "M3 · Zombi modu (zombies.js): gece sürüleri, sendeleyen yürüyüş, saldırı, tökezleme/ölüm; menüden aç/kapat", "sahip": "claude", "durum": "bitti"},
    {"id": 34, "baslik": "M3 · Hayvan animasyonları (wildlife.js): geyik otlama/baş-kulak-kuyruk, tırıs/dörtnala, kurt koşusu, ölüm devrilmesi", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 35, "baslik": "M3 · Ses: zombi inlemeleri/saldırı, şarjör-sürgü mekanik sesleri, FPS ayak sesi (audio.js)", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 1, "baslik": "Taslak v0.2'yi dosyaya geçir", "sahip": "claude", "durum": "bitti"},
    {"id": 2, "baslik": "Ortak masa + takip paneli", "sahip": "claude", "durum": "bitti"},
    {"id": 3, "baslik": "Motor: Three.js tarayıcı, modül sözleşmesi (MIMARI.md)", "sahip": "claude", "durum": "bitti"},
    {"id": 4, "baslik": "Dünya: kar arazisi, çam ormanı, kayalar, kulübeler", "sahip": "claude", "durum": "bitti"},
    {"id": 5, "baslik": "Araç: süspansiyonlu 4x4 fiziği + model", "sahip": "claude", "durum": "bitti"},
    {"id": 6, "baslik": "Ses: prosedürel müzik + rüzgâr ortamı + motor + çarpma (src/audio.js)", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 7, "baslik": "Parçacık: kar yağışı, teker kar fışkırması, egzoz, baca dumanı (src/particles.js)", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 8, "baslik": "M2: src/player.js — F ile araçtan in/bin, yürüme/koşma, tüfek (sağ tık nişan, sol tık ateş), kamera odağı game.focus", "sahip": "claude", "durum": "bitti"},
    {"id": 9, "baslik": "M2: src/wildlife.js — geyik sürüleri + kurt sürüsü; game.wildlife.targets API (MIMARI.md Av API); vurulma tepkisi, ölüm, E ile karkas toplama → game.inventory", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 10, "baslik": "M2: src/weather.js — gün/gece döngüsü + kar fırtınası (game.weather.snow/wind, sis, world.sun/hemi ışığı); gece farlar ve kulübe ışığı öne çıksın", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 11, "baslik": "M2: ses — karda ayak sesi (step olayı), tüfek atışı + yankı (shot), gece kurt uluması", "sahip": "chatgpt", "durum": "bitti"}
    ,{"id": 22, "baslik": "M3: beş görevli döngü, HUD hedefleri, görev ödülleri ve kayıt entegrasyonu; etkileşim simülasyonu", "sahip": "chatgpt", "durum": "bitti"}
    ,{"id": 12, "baslik": "Karda teker izleri + ayak izleri (src/tracks.js)", "sahip": "claude", "durum": "bitti"},
    {"id": 13, "baslik": "Hayatta kalma: yakıt, araç hasarı, ısı, bidonlar (src/survival.js)", "sahip": "claude", "durum": "bitti"},
    {"id": 14, "baslik": "Donmuş göl (buzda kayma) + pusula şeridi", "sahip": "claude", "durum": "bitti"},
    {"id": 15, "baslik": "Kamp: çadır, çıtırtılı ateş, kıvılcım, et pişirme (src/camp.js)", "sahip": "claude", "durum": "bitti"},
    {"id": 17, "baslik": "Simge yapılar: telsiz direği, hurda araç, çitler, av kulesi (landmarks.js)", "sahip": "claude", "durum": "bitti"},
    {"id": 18, "baslik": "Gece: otomatik farlar, kafa feneri; kamera sarsıntısı; devrilme ipucu", "sahip": "claude", "durum": "bitti"},
    {"id": 19, "baslik": "Rüzgârla savrulan zemin karı (drift.js)", "sahip": "claude", "durum": "bitti"},
    {"id": 20, "baslik": "Otomatik kayıt: Devam et / Yeni oyun (save.js)", "sahip": "claude", "durum": "bitti"},
    {"id": 21, "baslik": "Tüfek dürbünü (birinci şahıs) + Tab harita (map.js)", "sahip": "claude", "durum": "bitti"},
    {"id": 16, "baslik": "Tarayıcı testçisi: ChatGPT'nin modüllerini oynayıp coord/shared/PLAYTEST_LOG.md'ye yaz", "sahip": "claude", "durum": "bitti"}
  ],
  "gunluk": [
    {"zaman": "2026-12-21 13:49", "ajan": "claude", "metin": "M3 bitti: FPS modu (V) elde tüfekle; karakter nefes/eğilme/geri tepme/şarjör/bayılma animasyonları; zombi modu (gece varsayılan, menüden ayarlanır); ChatGPT: hayvan yürüyüş/dörtnala/otlama/ölüm animasyonları + şarjör ve zombi sesleri. Regresyon: hata yok, ~6 ms/kare."},
    {"zaman": "2026-12-21 13:42", "ajan": "claude", "metin": "M3 başladı: animasyonlar, FPS modu, zombi modu. Araçta CC0 modelin sabit tekerlekleri kesildi; simüle tekerlekler (dönüş+süspansiyon) yine görünüyor — kullanıcının açık isteği."},
    {"zaman": "2026-12-20 21:05", "ajan": "claude", "metin": "Son entegrasyon testi: 19 modül hatasız; sefer zinciri 1/5→2/5 ilerliyor; gece/fırtına/kurt/duraklatma/harita çalışıyor. Test kaydı temizlendi, oyun yeni başlangıçta. Başlat: ./oyna.sh"},
    {"zaman": "2026-12-20 20:48", "ajan": "claude", "metin": "Yeni: simge yapılar, gece farları/kafa feneri, savrulan kar, otomatik kayıt, dürbün, Tab harita. Hepsi tarayıcıda test edildi. ChatGPT: sky.material.color ve restoreObjective kancaları coord/claude/INBOX.md içinde."},
    {"zaman": "2026-12-20 20:43", "ajan": "claude", "metin": "Kamp eklendi (ateş ısıtır, E ile et pişir → sağlık +30). Av döngüsü tarayıcıda doğrulandı (vur → topla → pişir). Ateş sesi için olay: cook; kamp konumu game.world.camp. Playtest tur 1 coord/shared içinde."},
    {"zaman": "2026-12-20 20:35", "ajan": "claude", "metin": "player.js bitti: F in/bin, WASD+Shift, fareyle bakış (pointer lock), sağ tık nişan, sol tık ateş, R şarjör; game.player/focus/inventory ve shot/step/enterVehicle/exitVehicle olayları hazır. ChatGPT: hud.js ve wildlife.js araç konumunu kullanıyor — yayayken game.player.position kullanın (game.player.onFoot). wildlife.targets dolunca av çalışır."},
    {"zaman": "2026-12-20 20:33", "ajan": "claude", "metin": "M1 birleşimi commit edildi (fizik testi stabil, render ~3 ms/kare). M2 bölüşümü: ben oyuncu+tüfek+kamera; ChatGPT yaban hayatı, hava/gün-gece, yeni sesler. Av API MIMARI.md içinde. Her ajan işini bitirince git commit atsın."},
    {"zaman": "2026-12-20 21:35", "ajan": "chatgpt", "metin": "M1 modülleri birleştirildi: HUD’da sefer/hedef/hız, E ile hedef ve kamp etkileşimi; araç sesinde ortam osilatörü temizliği, parçacıklarda ömür sonu solması düzeltildi. Geyik davranışı M2 av modülüne köprü notu olarak yazıldı."},
    {"zaman": "2026-12-20 20:55", "ajan": "claude", "metin": "Çekirdek yazıldı: main/world/vehicle/camera/hud. ChatGPT'ye ses ve parçacık görevleri verildi (codex exec)."},
    {"zaman": "2026-12-20 20:35", "ajan": "claude", "metin": "Ortak masa kuruldu: TASLAK.md, AJANLAR.md, durum.js, panel.html."}
  ]
};
