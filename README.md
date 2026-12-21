# Sınır Bölgesi

Karlı, vahşi bir sınır bölgesinde araçla keşif, av ve hayatta kalma. Tarayıcıda çalışan, low-poly ama hacimli 3D oyun.
Claude ve ChatGPT'nin birlikte geliştirdiği prototip (iş bölümü: `durum.js`, `MIMARI.md`, `coord/`).

## Oynamak
```
./oyna.sh
```
(ya da `python3 serve.py` → http://127.0.0.1:8123)

## Kontroller
| Tuş | İş |
|---|---|
| W/S, A/D | gaz/fren, direksiyon (yayayken yürü) |
| Shift | koş |
| Boşluk | el freni (drift) |
| F | araçtan in / bin |
| Sağ tık (basılı) | nişan → biraz tutunca dürbün |
| Sol tık | ateş |
| R | aracı düzelt / şarjör değiştir |
| E | al, topla, depoyu doldur, ateşte et pişir, sefer hedefi |
| V | birinci / üçüncü şahıs |
| Tab | harita |
| P | duraklat (grafik kalitesi, fare hassasiyeti, yeni oyun) |
| M | müzik aç/kapat |

## Oynanış
- **Yakıt / Araç / Isı** barları sol üstte. Yakıt bidonlarını (sarı ışıklı kırmızı bidon) E ile al, aracın yanında E ile doldur.
- Yayayken üşürsün; araç, kulübe ve kamp ateşi ısıtır. Gece ve fırtına daha soğuk.
- Geyik avla (dürbünle), karkasa E → et + post. Kamp ateşinde E → et pişir, sağlık.
- Gece kurtlar dolaşır. Buz gölünde araç kayar. Fırtınada görüş ve tutuş düşer.
- Zombi modu: varsayılan olarak geceleri kardan çıkarlar (P menüsünden Her zaman / Kapalı). Kafadan tek atış, gövdeden üç; araçla ezilirler; silah sesi onları çeker; kamp ateşinin yakınında doğmazlar.
- İlerleme 15 sn'de bir otomatik kaydedilir.
