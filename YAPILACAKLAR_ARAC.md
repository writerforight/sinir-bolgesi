# Araç paketi: motor, kontak, kabin — yapılacaklar (2026-12-23)

Kural: madde ancak testi geçince işaretlenir. Test sütunu nasıl doğrulandığını söyler.

## A. Motor ve kontak (src/drivetrain.js)
- [x] A1 Motor durumu: kapalı → marş → çalışıyor → stop; `T` basılı tut = marş, çalışırken `T` = kapat
- [x] A2 Gerçek devir (rölanti 780, kesici 5200), 5 ileri + geri vites, vites geçişinde güç kesilmesi
- [x] A3 Motor kapalıyken araç çekmez, yakıt yakmaz, ısıtmaz; yakıt bitince ve çok sert çarpmada stop eder
- [x] A4 Soğukta ve hasarlıyken marş uzar; motor ısınır
- [x] A5 Menü: Kontak elle / otomatik; kontrol listesi, başlangıç ekranı, README
- [x] A6 Ekran göstergesi: vites, devir, kontak ipucu

## B. Motor sesi (src/enginedsp.js, engineworklet.js, enginesound.js)
- [x] B1 V8 yanma darbeleri + egzoz borusu + emme + mekanik ses (AudioWorklet)
- [x] B2 Marş motoru, yakalama, stop ederken sönme, gaz kesince patırtı, hasarda tekleme
- [x] B3 Kontak tıkı, vites, korna, silecek
- [x] B4 İçeriden boğuk / dışarıdan açık; yayayken uzaklık; duraklatınca susar; "Motor" ses ayarı
- [x] B5 Eski osilatör sesi kapanır

## C. Araç içi kamera (src/cabin.js, camera.js)
- [x] C1 `V`: dışarıdan / içeriden; tercih kaydedilir
- [x] C2 Fareyle etrafa bakma, kendiliğinden ortalanma, yalpalama ve sarsıntı
- [x] C3 Kabin: gösterge paneli, direksiyon, direkler, tavan, kapılar, koltuklar
- [x] C4 Kar taneleri kabinin içine girmez

## D. Kabin animasyonları
- [x] D1 Direksiyon + onu tutan eller ve kollar
- [x] D2 Sağ el: kontağı çevirir, vitesi değiştirir, direksiyona döner; sol el: korna
- [x] D3 Pedallar ve ayaklar, el freni
- [x] D4 Hız, devir, yakıt, hararet ibreleri + uyarı ışıkları; gece aydınlatması
- [x] D5 Silecekler camdaki karı gerçekten temizler; soğuk motorda cam buzlu, ısındıkça açılır
- [x] D6 Dikiz aynası (canlı, ayardan kapanır), aynada sallanan süs
- [x] D7 Binerken kapı ve oturma hareketi

## E. Test
- [x] E1 Ses: node ile WAV üret, spektrum/temel frekans/kırpılma denetimi
- [x] E2 Mantık: marş, vites, yakıt bitişi, inme-binme senaryoları (tools/arac-test.mjs)
- [x] E3 Tarayıcı: hatasız yüklenme, ekran görüntüleri (gündüz, gece, dönüş, marş)
- [x] E4 Kare süresi: kabin açık / kapalı karşılaştırması

## Sonuç (2026-12-23)
- Mantık + ses: `node --experimental-default-type=module tools/arac-test.mjs` → 18/18
- Tarayıcı senaryosu (gerçek tuş olayları): 18/18, konsolda hata yok
- Çizim çağrısı: dışarıdan 490, içeriden 556 (ayna dahil ortalama); kabin JS 0,1 ms/kare
- E4 notu: ölçüm yazılımsal çizimle yapıldı; gerçek ekran kartındaki kare süresi ölçülmedi. Yavaşlarsa menüden "Canlı dikiz aynası" kapatılır.
- Ses spektrumla denetlendi, kulakla dinlenmedi.
- Test araçları: `tools/tarayici.mjs` (başsız Chrome), `tools/arac-ses.mjs` (WAV)
