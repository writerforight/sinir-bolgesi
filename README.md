# Sınır Bölgesi

Karlı, vahşi bir sınır bölgesinde araçla keşif, av ve hayatta kalma. Tarayıcıda çalışan, low-poly ama hacimli 3D oyun.

**▶ Tarayıcıda oyna: https://writerforight.github.io/sinir-bolgesi/**
(bilgisayar, klavye ve fare gerekir; ilk açılışta yaklaşık 23 MB iner)

## Geliştirmeye katıl
Yapay zekânı bu klasörde aç ve şunu yaz: **"AGENTS.md'yi oku, hazır bir issue seç ve yap."**
Adım adım anlatım: [CONTRIBUTING.md](CONTRIBUTING.md) · Yapılacak işler: [hazır issue'lar](https://github.com/writerforight/sinir-bolgesi/issues?q=is%3Aopen+label%3Ahaz%C4%B1r) · Görsel taslaklar: [taslak sayfası](https://writerforight.github.io/sinir-bolgesi/lab/gorsel-yon.html)

## Bilgisayarında çalıştır
```
python3 serve.py
```
Sonra http://127.0.0.1:8123 adresini aç (Linux'ta `./oyna.sh` ikisini birden yapar). Derleme ve kurulum yok.

## Kontroller
| Tuş | İş |
|---|---|
| W/S, A/D | gaz/fren, direksiyon (yayayken yürü) |
| Shift | koş |
| T | kontak: basılı tut = marş, motor çalışırken = kapat |
| Boşluk | el freni (drift) |
| L / H | farlar / korna |
| F | araçtan in / bin (yakınında durduğun herhangi bir araca) |
| Sağ tık (basılı) | nişan → biraz tutunca dürbün |
| Sol tık | ateş / balta savur |
| 1–5, tekerlek | silah: av tüfeği (dürbün), pompalı, tabanca, arbalet (sessiz), balta |
| G | yoldaşa emir: takip et → bekle → burayı koru |
| R | aracı düzelt / şarjör değiştir |
| E | al, topla, ateşte et pişir, sefer hedefi |
| E / Q (basılı) | benzin: E bidona çeker ya da kendi depona boşaltır, Q tersini yapar |
| V | birinci / üçüncü şahıs; araçtayken içeriden / dışarıdan |
| Tab | harita |
| P | duraklat (grafik kalitesi, fare hassasiyeti, yeni oyun) |
| M | müzik aç/kapat |

## Oynanış
- **Kontak:** araç kapalı başlar. T'yi motor alana kadar basılı tut; soğukta ve hasarlıyken uzun sürer. Motor kapalıyken yakıt yanmaz ama kabin de ısınmaz. P menüsünden otomatik kontak seçilebilir.
- **Kabin:** V ile içeri geç, bir kez tıkla ve fareyle etrafa bak. Göstergeler gerçek değerleri gösterir, silecekler camdaki karı temizler, soğuk motorda cam buzludur.
- **Yakıt / Araç / Isı** barları sol üstte. Yanında 20 litrelik tek bir bidon var.
- **Benzin:** haritada rastgele bidon yok. Yol üstündeki iki istasyonda pompaya yanaşıp E'yi basılı tut: araçtayken depo, yayayken bidon dolar (araba hortuma yakınsa Q onu doldurur). Terk edilmiş arabalardan ve haritaya dağılmış yaklaşık 60 hurdadan bidona benzin çekebilirsin; her birinin kendi litresi var, bitince biter. Kendi aracının yanında E bidonu boşaltır.
- Yayayken üşürsün; araç, kulübe ve kamp ateşi ısıtır. Gece ve fırtına daha soğuk.
- Geyik avla (dürbünle), karkasa E → et + post. Kamp ateşinde E → et pişir, sağlık.
- Gece kurtlar dolaşır. Buz gölünde araç kayar. Fırtınada görüş ve tutuş düşer.
- **Araçlar:** yol kenarında ve kulübelerin çevresinde küçük arabadan itfaiyeye kadar terk edilmiş araçlar durur, zamanla yenileri gelir. Her birinin kendi yakıtı ve hasarı var. Bıraktığın araç yerinde kalır, haritada görünür.
- **Sürüler:** 8–18 zombilik gruplar dolaşır. Silah, korna ve motor sesi onları çeker; biri seni görürse hepsi gelir. Öldürdüklerin ölü kalır, sürü çok yavaş toparlanır.
- Zombi modu: varsayılan olarak geceleri kardan çıkarlar (P menüsünden Her zaman / Kapalı). Kafadan tek atış, gövdeden üç; araçla ezilirler; silah sesi onları çeker; kamp ateşinin yakınında doğmazlar.
- Dürbün sadece av tüfeğinde; diğer silahlarda sağ tık gez-arpacıktan nişan alır. Tüfek mermisi ve arbalet oku uçar ve düşer; arbalet oku karda kalır, E ile geri alınır. Balta ağaçtan odun keser.
- Zombiler zifiri karanlık silüetlerdir; onları ancak parlayan gözlerinden seçersin. Göz rengi türü söyler: turuncu-kırmızı yürüyen, kan kırmızısı koşucu, iri turuncu iri, beyaz çığlıkçı, buz mavisi donmuş, zehir yeşili sürünen. Avlanırken gözleri parlar, dolanırken kısıktır. Hareketleri kendilerine özgü, iki tarzda: **Kukla** (koşucu, çığlıkçı, donmuş) görünmez iplerle çekiliyormuş gibi kare kare takılarak gelir, kafası omzuna düşmüş, bir kolu cansız sallanır, ani atılmalar yapar; vurulunca ipleri kesilmiş gibi çöker. **Yığın** (yürüyen, iri, sürünen) her adımda düşecekmiş gibi sendeler, kolları sarkaç gibi sallanır, balyoz gibi vurur ya da kucaklar gibi savurur; vurulunca dizlerine çöker, kafadan vurulursa ağaç gibi arkaya devrilir. Saldırgandırlar: 60 m'den görür, 130 m'den silah sesini duyar, yakında üstüne atılırlar.
- Zombi türleri: yürüyen, koşucu, iri (geri iter), çığlıkçı (sürüyü çağırır), donmuş (mermiye dayanıklı, baltayla parçalanır), sürünen. Bacaktan vurulan sürünmeye geçer. Her 3. gece **sürü gecesi**: kampı savun.
- Uzak kulübelerde mahsur kalanlar var: yanlarına git, E ile kurtar; yoldaşın olur, araca biner, ateş eder. Kurtardıkça kamp büyür. Kampta tüccar (E): et/post/odun ↔ mermi, çorba.
- Yol (turuncu direkler): araç yolda hızlı, derin karda ağır. Yürürken derin karda yavaşlarsın.
- İlerleme 15 sn'de bir otomatik kaydedilir.

## Lisans
Kod [GPL-3.0](LICENSE). Hazır modeller, dokular ve sesler CC0 ya da MIT: [ASSET_CREDITS.md](ASSET_CREDITS.md).
