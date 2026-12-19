# InkTrace

[**Canlı demoyu aç**](https://furkanpatr.github.io/InkTrace/) · [English](README.md)

InkTrace, fotoğrafları tarayıcıda dövme şablonuna dönüştürür. Hesap, API anahtarı veya sunucu gerektirmez. İndirilen uygulama çevrimdışı çalışır. Fotoğraf cihazda işlenir.

## Kullanım

Arşivi bir klasöre çıkarıp **index.html** dosyasını güncel Chrome veya Edge ile aç. vendor klasörünü aynı dizinde tut. Kurulum gerekmez.

1. En fazla 20 MB boyutunda JPG, PNG veya WebP seç. İşe kırparak başla. İptal için Kırp düğmesine tekrar bas veya Esc tuşunu kullan. Geri ile kırpmadan önceki görüntüyü ve elle yaptığın düzenlemeleri geri getirebilirsin. Sıfırla, ilk fotoğrafı ve varsayılan ayarları geri getirir.
2. TEED AI seçimini kapatarak klasik konturu dene. Yüksek detay, model girdisinin uzun kenar sınırını 768 pikselden 1536 piksele çıkarır ve daha fazla bellek kullanır. Çalışma görseli en çok 2400 piksel uzun kenar ve 4 megapikseldir.
3. **İnce çizgileri koru** beyaz zemindeki seyrek koyu çizimlerde otomatik açılır. Kaynak çizgileri doğrudan kullanır. TEED veya klasik kontur için kapat. Tek piksellik noktaları da korumak için pürüz azaltmayı sıfırla. Detayı, kalınlığı ve pürüz azaltmayı ayarla. Kopukları bağla kısa boşlukları birleştirir. İnce çizgi modundaki **Kavisleri tamamla** küçük şekillerdeki kesik yayları da birleştirir. Bilerek açık bırakılan çizgilerde bu seçeneği kapat. Noktalı gölge koyu alanları noktalarla gösterir. **Arka planı sil** ile dövmenin çevresini çiz. Seçimin dışındaki stencil çizgileri silinir. Kalem ve silgiyle düzeltme yap. Geri ve İleri ile bu işlemleri değiştirebilirsin.
4. Gerekiyorsa yatay aynala. Mor önizleme yalnız ekranda görünür. Kalem için hazır renklerden birini seç veya kendi rengini belirle. Çizimini beyaz veya şeffaf zeminli PNG olarak indir. SVG seçeneği piksel sınırlarını izleyen kapalı vektör yolları üretir.
5. Baskı enini santimetre olarak gir. **Yazdır / PDF** ile her A4 sayfasında 18 × 27 cm alan kullanılır. En fazla 100 sayfa oluşturulur. Ölçeği %100 seç, üst ve alt bilgileri kapat. Cetvelle ölçüyü kontrol et ve parçaları köşe işaretleriyle hizala. Baskı eni PNG'nin piksel boyutlarını değiştirmez.

Çizgileri transferden önce incele. Özellikle düşük kontrastlı bölgelerde detay kaybı olabilir. Fotoğrafı değiştirmeden veya sekmeyi kapatmadan önce çalışmanı indir. Yalnız kullanım iznin olan görselleri işle ve paylaş.

## Testler ve lisans

Node.js 22 veya 24 ve Chrome kurulu bir bilgisayarda önce `npm ci`, ardından `npm test` çalıştır. Edge için BROWSER_CHANNEL ortam değişkenini msedge yap. Testler gerçek yazıcı çıktısını doğrulamaz.

Uygulama kodu [MIT lisanslıdır](LICENSE). Dağıtımda [TEED](vendor/TEED-LICENSE.txt), [ONNX Runtime](vendor/ORT-LICENSE.txt) ve [üçüncü taraf bildirimlerini](vendor/ThirdPartyNotices.txt) koru. Örnek Chelsea fotoğrafı Stefan van der Walt'a aittir ve CC0 kapsamındadır. [Kaynaklar ve sürümler](README.md#license-and-credits).
