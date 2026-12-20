# InkTrace

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black) ![ONNX Runtime](https://img.shields.io/badge/ONNX%20Runtime-26374A?style=flat&logo=onnx&logoColor=white) ![WebAssembly](https://img.shields.io/badge/WebAssembly-5748CF?style=flat&logo=webassembly&logoColor=white) ![Swift](https://img.shields.io/badge/Swift-C43C20?style=flat&logo=swift&logoColor=white)

Fotoğrafını tarayıcıda dövme şablonuna dönüştür, çizgileri elle düzelt ve tasarımı gerçek ölçüsünde A4 sayfalarına yazdır. InkTrace fotoğrafı cihazında işler. Hesap veya API anahtarı gerekmez.

[**Canlı demoyu aç**](https://furkanpatr.github.io/InkTrace/) · [English](README.md)

![InkTrace düzenleyicisinde örnek kedi fotoğrafı ve dövme şablonunun karşılaştırması](assets/inktrace-editor.jpg)

## İlk şablonunu oluştur

Canlı demoyu aç veya çevrimdışı çalışmak için depo arşivini çıkarıp `index.html` dosyasını güncel masaüstü Chrome ya da Edge ile aç. `vendor/` klasörünü aynı dizinde tut. Kurulum gerekmez.

1. **Fotoğrafı seç.** En fazla 20 MB boyutunda JPG, PNG veya WebP seç. İşe kırparak başla.
2. **Çizgileri karşılaştır.** TEED AI seçeneğini açıp kapatarak klasik konturla farkı gör. Beyaz zeminli çizimlerde **İnce çizgileri koru** seçeneğini dene.
3. **Şablonu düzelt.** Kementle dövmenin çevresini çizerek dışarıdaki çizgileri temizle. Kalem ve silgiyle son düzeltmeleri yap.
4. **Çıktıyı kontrol et.** Gerekirse tasarımı yatay aynala. Transferden önce özellikle düşük kontrastlı alanlardaki ince çizgileri incele.

> **Projeler** · **Şimdi kaydet** ile çalışma fotoğrafını ve düzenlemeleri bu cihaza kaydet. Devam etmek için küçük resme dokun. Otomatik kayıt başlangıçta kapalıdır. Kapatmak eski kayıtları silmez. Projeleri tek tek silebilirsin. Site verilerini temizlemek kayıtları silebilir, önemli çıktıları ayrıca indir. Düzenleme yaptıysan sıfırlama için onay istenir. Yalnızca kullanma ve paylaşma iznin olan görsellerle çalış.

## Çıktı biçimini seç

| Biçim | Ne zaman kullanılır? |
| --- | --- |
| PNG | Beyaz veya şeffaf zeminli görsel istediğinde. Piksel boyutları baskı ölçüsünü belirlemez. |
| SVG | Çizgilerin dış sınırlarını izleyen kapalı vektör yolları için. Düzenlenebilir merkez çizgileri üretmez. Realism modunu kapat. |
| Yazdır / PDF | Genişliği santimetre olarak belirlemek veya tasarımı birden çok A4 sayfasına bölmek için. |

Mor renk yalnızca önizlemede görünür. Kalem için hazır renklerden birini seçebilir veya kendi rengini belirleyebilirsin.

### A4 baskı ve çoklu kopyalar

Baskı enini santimetre olarak gir. **Yazdır / PDF** ile her A4 sayfasında 18 × 27 cm alan kullanılır. En fazla 100 sayfa oluşturulur. Ölçeği %100 seç, üst ve alt bilgileri kapat. Önizlemedeki cetvelin baskıda 5 cm olduğunu doğrula ve parçaları köşe işaretleriyle hizala. Baskı eni PNG'nin piksel boyutlarını değiştirmez.

**Baskı ve şeffaflık** bölümünde **Çoklu baskı** seçeneğini aç. Enleri santimetre cinsinden tireyle ayır (**8-9-10-11-12**). Aynı ölçüyü tekrarlayarak kopya ekle (**8-8-10**). En fazla 100 kopya, sığdıkça aynı A4 sayfasına yerleşir. Büyük boylar ayrı sayfalara bölünür.

## Kırpma ve çizgi ayarları

**Kırpma.** İptal için Kırp düğmesine tekrar bas veya Esc tuşunu kullan. Geri ile kırpmadan önceki görüntüyü ve elle yaptığın düzenlemeleri geri getirebilirsin. Sıfırla, ilk fotoğrafı ve varsayılan ayarları geri getirir.

**Çözünürlük.** Yüksek detay, model girdisinin uzun kenar sınırını 768 pikselden 1536 piksele çıkarır ve daha fazla bellek kullanır. Çalışma görseli en çok 2400 piksel uzun kenar ve 4 megapikseldir.

**İnce çizgileri koru** beyaz zemindeki seyrek koyu çizimlerde otomatik açılır. Beyaz zeminde kaynak çizgileri doğrudan kullanır. Fotoğraflarda TEED veya klasik kontur çalışmaya devam eder. Seçenek, iki yanı daha açık olan ince koyu çizgileri arar. TEED açıkken cilt ayrımı da kullanılabilir. Tek piksellik noktaları da korumak için pürüz azaltmayı sıfırla.

Detayı, kalınlığı ve pürüz azaltmayı ayarla. Kopukları bağla kısa boşlukları birleştirir. İnce çizgi modundaki **Kavisleri tamamla** küçük şekillerdeki kesik yayları da birleştirir. Bilerek açık bırakılan çizgilerde bu seçeneği kapat. Noktalı gölge koyu alanları noktalarla gösterir.

## Realism · Siyah ve gri

Çizim ayarlarından **Realism** seçeneğini aç. İnce detay, gölge yoğunluğu ve kenar solmasını ayarla. Bu mod fotoğrafın kendi tonlarını cihazda işler. Eksik ayrıntıları yeniden çizmez. Arka planı azaltma, kenar ve merkez renklerini karşılaştırır. Konunun bir kısmını silerse kapatıp Kement kullan. Çıktıyı PNG olarak indir veya Yazdır / PDF ile al. SVG ve çizgi onarımı için Realism’i kapat.

Realism, tüy ve saç yönünü hesaba katar, gölgelerdeki ince gürültüyü azaltır. Baskı eni küçüldükçe küçük dokuları sadeleştirir. Çoklu baskıda önizleme ve PNG ilk eni kullanır, yazdırırken her ölçü kendi detay düzeyini alır. Detay düzeyi 3–16 cm arasında en yakın tam santimetreye göre seçilir. Baskı ölçüsü yuvarlanmaz. Kalem ve silgi işlemleri tüm boyutlarda korunur.

## Çizerken fotoğrafı referans al

**Kalem** veya **Silgi** seçince fotoğraf çizgilerin altında %25 görünür. **Referans** kaydırıcısını artırarak fotoğrafı belirginleştir, sıfıra getirerek gizle. İki araç aynı ayarı kullanır. **Stencil** sekmesi yalnızca sonucu gösterir. Referans fotoğraf PNG, SVG veya baskıya eklenmez.

## Otomatik tarz ve temizlik

Geniş, bulanık yan bölgeler algılandığında uygulama tarzı tahmin ederken daha net olan iç bölgeye ağırlık verir. **Arka planı temizle** çizgili kıyafet ve kopuk kenar izlerini azaltır. Netlik farkı azsa veya dövme kadrajın kenarındaysa sonucu kontrol et. Gerekirse temizliği kapatıp **Kırp** veya **Kement** kullan.

Bir fotoğraf yüklediğinde **Dövme tarzı** menüsü önerilen profili gösterir. Uygulama çizgi yoğunluğu, simetri, dolgu ve dokuya göre yerel bir tahmin yapar. Kırpma sonucu değiştirebilir. Beyaz zeminli çizimler kendi işlem yolunu kullanır.

**Diğer ayarlar** altında **Arka planı temizle** kenarlardaki kopuk izleri, **Cilt gölgelerini azalt** ise çevresinde koyu çizgi bulunmayan gölge izlerini azaltır. Dotwork noktalarını korumak için gölge filtresi bu profili atlar. Bir ayrıntı silinirse ilgili kutuyu kapat. Elle tarz seçmek iki temizliği de kapatır. Önceki açılış görünümü için **Standart** seç.

## Fotoğrafta mürekkep ayrımı

Dövmenin çevresinde az miktarda boş cilt kalacak şekilde kırp. TEED açıkken dövme tarzını seç. **Mürekkebi ciltten ayır** on dövme profilinde otomatik açılır. Standart ve Kalın kontur ayarlarında kapalı başlar. Önceki işlemle karşılaştırmak için kutuyu kapat. Beyaz zeminli çizimlerde **İnce çizgileri koru** fotoğraf ayrımını devre dışı bırakır.

Filtre çizginin iki tarafındaki parlaklık ve renk farklarını ölçer. Blackwork ve tribal için dolgu alanlarını, yazıda koyu kalem izlerini, dotwork için çevresinden daha koyu noktaları arar. 1 px ayarı tespit edilen mürekkep genişliğini korur. Kalınlık arttıkça bu alan genişler. Saç, koyu arka plan, renkli mürekkep ve parlama olan bölgeleri baskıdan önce kontrol et. Doku mürekkep gibi görünebilir, soluk ayrıntılar kaybolabilir.

## Tarz ve onarım

**Dövme tarzı** listesinden bir başlangıç ayarı seç. İnce çizgi, portre, botanik ve hayvan profilleri soluk çizgilere daha duyarlıdır. Geometrik profil düz hatlara öncelik verir. Blackwork ve tribal beyaz kanalları korumak için daha az bağlantı yapar. Mandala, yazı ve dotwork tek noktaları korur. **Noktaları koru** seçeneği ince çizgi modunda görünür. Dotwork profilinde otomatik bağlantı kapalıdır.

- **Onarım gücü** düz hatlarda hafif, dengeli ve güçlü için sırasıyla 1, 3 ve 5 piksele kadar boşlukları değerlendirir. Hafif ayarda kavis tamamlama devre dışıdır. Güçlü ayarı bilerek bırakılmış boşluklarda dikkatli kullan.
- **Olası kopuklukları işaretle** birbirine bakan uçları kırmızı halkalarla gösterir. Bu kontrol ince çizgilerde daha güvenilirdir. Kırmızı halka eksikliği, tüm hatların kapandığını göstermez.
- **Onarımları göster** eklenen çizgileri yeşille vurgular. Renkli işaretler indirme ve baskıya girmez.
- Sadece tek bir alanı düzeltmek için otomatik bağlamayı kapat, **Bölgesel onar** aracını seç ve boşluğun çevresinde dikdörtgen çiz. Yalnızca seçimin içindeki uygun uçlar bağlanır. Geri ve İleri ile değişikliği denetle.

## iPhone

[iOS simülatör projesi](ios/README.md) ayrı bir iPhone hedefidir. Uygulama App Store veya TestFlight üzerinden henüz dağıtılmıyor. [Gizlilik](https://furkanpatr.github.io/InkTrace/privacy.html) · [Destek](https://furkanpatr.github.io/InkTrace/support.html)

## Testler

`node style-cases.cjs` on tarzın sentetik çizgi testlerini özetler. Her örnekte hedef noktalar, çizgiler veya boşluklar için üç kontrol vardır. Aynı kontroller 90 derece döndürülmüş girdilerle de çalışır. Bu ölçümler gerçek dövme fotoğraflarında başarı oranı vermez.

Node.js 22 veya 24 ve Chrome kurulu bir bilgisayarda önce `npm ci`, ardından `npm test` çalıştır. Edge için BROWSER_CHANNEL ortam değişkenini msedge yap. Testler gerçek yazıcı çıktısını doğrulamaz.

## Lisans ve kaynaklar

Uygulama kodu [MIT lisanslıdır](LICENSE). Dağıtımda [TEED](vendor/TEED-LICENSE.txt), [ONNX Runtime](vendor/ORT-LICENSE.txt) ve [üçüncü taraf bildirimlerini](vendor/ThirdPartyNotices.txt) koru. Örnek Chelsea fotoğrafı Stefan van der Walt'a aittir ve CC0 kapsamındadır. [Kaynaklar ve sürümler](README.md#license-and-credits).
