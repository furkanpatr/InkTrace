# InkTrace · Windows’tan App Store Connect’e yükleme

[GitHub Actions](https://github.com/furkanpatr/InkTrace/actions/workflows/app-store.yml) üzerinde **iOS App Store** iş akışını kullan. Varsayılan çalıştırma imzasız iPhone arşivini doğrular. Yükleme kutusu seçilirse Xcode bulutta imzalayıp App Store Connect’e gönderir. Bu işlem Apple incelemesini, mağazada yayını veya test kullanıcısı davetini başlatmaz.

## Bir defalık hazırlık

1. Apple Developer Program üyeliğini ve sözleşmeleri kontrol et. [Identifiers](https://developer.apple.com/account/resources/identifiers/list) altında açık bir App ID kaydet. Varsayılan Bundle ID `com.furkanpatr.inktrace`. Başka bir kimlik seçersen GitHub deposunda Settings → Secrets and variables → Actions → Variables bölümüne `IOS_BUNDLE_ID` olarak ekle. Deneme ve yükleme aynı kimliği kullanmalı.
2. [App Store Connect](https://appstoreconnect.apple.com/apps) içinde aynı Bundle ID ile iOS uygulama kaydını oluştur. İsim uygunluğunu kontrol et.
3. Users and Access → Integrations → App Store Connect API altında **Team Key** oluştur. Uygulama yükleme ve Apple’ın bulut dağıtım imzası için yetkileri doğrula. Ekip anahtarları diğer uygulamalara da erişebilir. Yalnız gerekli izinleri ver. Özel anahtarı indirdiğinde güvenli bir yerde sakla.
4. [Depo ortamları](https://github.com/furkanpatr/InkTrace/settings/environments) altında `app-store` oluştur. Deployment branches and tags ayarını **Selected branches and tags** yap. Yalnız **Branch** türünde `main` ekle. Ana dalı yetkisiz değişikliklere karşı koru. Mümkünse onaylayıcı tanımla. `ios-check` ortamını boş bırak.
5. Aşağıdaki dört değeri yalnızca `app-store` ortamında **Environment secrets** olarak ekle. Anahtarı sohbete, depoya, çalıştırma formuna veya ekran görüntülerine koyma.

| Ad | Değer |
| --- | --- |
| `APPLE_TEAM_ID` | Apple Developer üyeliğindeki 10 karakterli Team ID |
| `ASC_ISSUER_ID` | Ekip anahtarları sayfasındaki Issuer ID |
| `ASC_KEY_ID` | Kullanılacak anahtarın Key ID değeri |
| `ASC_PRIVATE_KEY` | İndirilen .p8 dosyasının başlangıç ve bitiş satırları dahil tam metni |

## Sürüm gönderme

- Ana daldaki kod ve iş akışını gözden geçir. **iOS Simulator** testinin geçtiğini kontrol et. Sürüm numarası `ios/project.yml` içindeki `MARKETING_VERSION` alanından gelir. Derleme numarası GitHub çalıştırma numarası ve deneme sayısından oluşur. Örneğin `32.2` aynı çalıştırmanın ikinci denemesidir. Daha önce farklı bir sistemden yüklediysen ilk numaranın App Store Connect’teki son derlemeden yüksek olduğunu kontrol et.
- Actions → **iOS App Store** → **Run workflow** → **main**. İlk denemede yükleme kutusunu boş bırak. Özet bölümündeki kimlik ve sürümü kontrol et. Bu deneme Apple hesabına erişmez.
- Göndermek için aynı ekranda yüklemeyi işaretle. İş akışı arşivi yeniden üretir, Xcode otomatik imzalamayı ve yüklemeyi yapar. Apple anahtarı yalnızca yükleme adımında kullanılır. Geçici imza dosyaları işlem sonunda temizlenir. Arşiv ve anahtar GitHub artifact olarak paylaşılmaz.
- App Store Connect → TestFlight altında işlenme durumunu bekle. İstenirse ihracat uyumluluğu sorularını yanıtla. Gerçek iPhone’da çevrimdışı açılış, fotoğraf, kayıt, baskı ve paylaşımı dene. İnceleme için mağaza bilgilerini tamamla ve doğru derlemeyi seç.
- Hata alırsan yeniden çalıştırmadan önce Apple’a yüklemenin ulaşıp ulaşmadığını kontrol et. Yetki hatasında Team ID, Issuer ID, ekip anahtarı ve bulut imzalama izinlerini kontrol et. Anahtar açığa çıkarsa Apple’dan iptal edip yenisini tanımla.

[Apple bulut imzalama](https://developer.apple.com/help/account/certificates/cloud-managed-certificates/) · [Xcode ile otomasyon](https://developer.apple.com/videos/play/wwdc2021/10204/) · [GitHub ortam koruması](https://docs.github.com/en/actions/concepts/workflows-and-actions/deployment-environments)
