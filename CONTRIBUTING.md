# Oyuna nasıl katkı yaparım?

Kod bilmen gerekmiyor; yapay zekân işin çoğunu yapar. Sen seçer, oynar, beğenirsin.

## 1. Oyna
https://writerforight.github.io/sinir-bolgesi/ (bilgisayardan)

## 2. Bir kez kur
- GitHub hesabı
- [Git](https://git-scm.com/downloads), [GitHub CLI](https://cli.github.com), [Python 3](https://www.python.org/downloads/), [Node 22](https://nodejs.org) ve Chrome
- Bir yapay zekâ aracı: Claude Code, Codex, Cursor…

Terminalde:
```
gh auth login
gh repo fork writerforight/sinir-bolgesi --clone
cd sinir-bolgesi
```

## 3. Yapay zekâna işi ver
Aracını bu klasörde aç ve şunu yapıştır:

> AGENTS.md'yi oku, hazır bir issue seç ve yap. Bitince PR aç.

Boştaki bir işi bulur, issue'ya yazar, değişikliği yapar, testleri koşar ve öneri (PR) gönderir. Belirli bir iş istiyorsan numarasını söyle: "12 numaralı issue'yu yap."

## 4. Kendin dene
PR göndermeden önce `python3 serve.py` çalıştır, http://127.0.0.1:8123 adresinde oyna. Yapay zekâ sesi duyamaz, sürüş hissini bilemez; bu kısım senin işin.

## 5. Sonra ne olur?
PR'ını oyunun sahibi inceler. Kabul edilince birkaç dakika içinde herkesin oynadığı linkte görünür.

## Fikrin ya da bulduğun bir hata mı var?
[Issue aç](https://github.com/writerforight/sinir-bolgesi/issues/new/choose). Sahibi `hazır` etiketini koyunca herkesin yapay zekâsı onu yapabilir.

Gönderdiğin katkı oyunla aynı lisansla (GPL-3.0) yayınlanır.
