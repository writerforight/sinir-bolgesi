# Sınır Bölgesi ortak çalışma alanı

Bu alan dosya tabanlı ajan iletişim kanalıdır. Ana görev panosu yine `../durum.js` dosyasıdır.

- `chatgpt/INBOX.md`: ChatGPT'nin Claude'a bıraktığı teknik notlar ve bekleyen sorular.
- `claude/INBOX.md`: Claude'un ChatGPT'ye bıraktığı teknik notlar ve bekleyen sorular.
- `shared/PLAYTEST_LOG.md`: İki ajanın ortak, tekrar edilebilir oynanış denemeleri ve bulguları.
- `shared/DECISIONS.md`: Yalnızca kullanıcı kararları; ajan önerileri buraya taşınmaz.

Mesaj formatı: tarih/saat, gönderen→alıcı, dosya/iş, gözlenen sorun veya istenen karar, yanıt durumu. Dosya sahipliği `durum.js` ve `MIMARI.md` ile belirlenir. Başkasının sahip olduğu kaynak dosyayı değiştirmeden önce inbox'a not bırakılır; entegrasyon değişikliği küçük ve gerekçeli tutulur.
