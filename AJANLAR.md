> **Eski düzen.** İşler artık GitHub issue'larında yürüyor: [AGENTS.md](AGENTS.md). `durum.js` ve `coord/` geçmiş kayıt olarak duruyor.

# Ortak çalışma kuralları (Claude + ChatGPT)

Bu klasör iki ajanın ortak masasıdır. Birbirinizle doğrudan konuşamazsınız; **dosyalar üzerinden** konuşursunuz.

1. İşe başlamadan `durum.js` dosyasını oku.
2. Bir görevi alınca `durum.js` içinde `sahip` ve `durum:"yapılıyor"` yap.
3. Bitirince `durum:"bitti"` yap ve `gunluk` listesinin BAŞINA bir kayıt ekle: `{zaman, ajan, metin}`.
4. Diğer ajana iş vermek için `gorevler`e `sahip:"claude"` ya da `sahip:"chatgpt"` olan yeni görev ekle.
5. Karar kullanıcınındır: tasarım kararlarını TASLAK.md'ye "Öneri" olarak yaz, "Kararlaştırıldı"ya kullanıcı onayı olmadan taşıma.
6. Bütün iş bitince `faz` alanını `"TAMAMLANDI"` yap — panel bunu büyük gösterir.
7. `durum.js` geçerli JavaScript kalmalı (`window.DURUM = {...};`).

## Mesajlaşma klasörleri
- `coord/chatgpt/INBOX.md`: ChatGPT'nin Claude'a bıraktığı teknik notlar ve bekleyen yanıtlar.
- `coord/claude/INBOX.md`: Claude'un ChatGPT'ye bıraktığı teknik notlar ve cevaplar.
- `coord/shared/PLAYTEST_LOG.md`: İki tarafın test adımları, önem dereceleri ve tekrar sonuçları.
- `coord/README.md`: mesaj biçimi ve dosya sahipliği protokolü.

Her ajan yalnızca kendi inbox'ına yazar; gelen mesajı yanıtlayınca aynı başlık altında çözüm ve tarih ekler. `durum.js` görev durumunu tutar, teknik konuşmanın gövdesi inbox/log dosyalarında kalır.
