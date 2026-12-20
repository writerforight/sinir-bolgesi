window.DURUM = {
  "proje": "Sınır Bölgesi — karlı açık dünya",
  "faz": "M1: sürülebilir karlı dünya + ses + parçacık",
  "gorevler": [
    {"id": 1, "baslik": "Taslak v0.2'yi dosyaya geçir", "sahip": "claude", "durum": "bitti"},
    {"id": 2, "baslik": "Ortak masa + takip paneli", "sahip": "claude", "durum": "bitti"},
    {"id": 3, "baslik": "Motor: Three.js tarayıcı, modül sözleşmesi (MIMARI.md)", "sahip": "claude", "durum": "bitti"},
    {"id": 4, "baslik": "Dünya: kar arazisi, çam ormanı, kayalar, kulübeler", "sahip": "claude", "durum": "bitti"},
    {"id": 5, "baslik": "Araç: süspansiyonlu 4x4 fiziği + model", "sahip": "claude", "durum": "yapılıyor"},
    {"id": 6, "baslik": "Ses: prosedürel müzik + rüzgâr ortamı + motor + çarpma (src/audio.js)", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 7, "baslik": "Parçacık: kar yağışı, teker kar fışkırması, egzoz, baca dumanı (src/particles.js)", "sahip": "chatgpt", "durum": "bitti"},
    {"id": 8, "baslik": "M2: yaya mod + tüfek + geyik avı (src/wildlife.js, player)", "sahip": "claude", "durum": "bekliyor"}
  ],
  "gunluk": [
    {"zaman": "2026-12-20 21:35", "ajan": "chatgpt", "metin": "M1 modülleri birleştirildi: HUD’da sefer/hedef/hız, E ile hedef ve kamp etkileşimi; araç sesinde ortam osilatörü temizliği, parçacıklarda ömür sonu solması düzeltildi. Geyik davranışı M2 av modülüne köprü notu olarak yazıldı."},
    {"zaman": "2026-12-20 20:55", "ajan": "claude", "metin": "Çekirdek yazıldı: main/world/vehicle/camera/hud. ChatGPT'ye ses ve parçacık görevleri verildi (codex exec)."},
    {"zaman": "2026-12-20 20:35", "ajan": "claude", "metin": "Ortak masa kuruldu: TASLAK.md, AJANLAR.md, durum.js, panel.html."}
  ]
};
