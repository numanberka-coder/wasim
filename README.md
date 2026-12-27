# WhatsApp Simulator

Tarayici tabanli WhatsApp simulatoru. Sosyal medya icerik uretimi, egitim, destek, satis ve topluluk senaryolari icin gercekci WhatsApp gorunumu saglar. Senaryo yazilir, telefon simulatorunde oynatilir ve PNG export alinabilir.

Son güncelleme: 2026-12-26
Güncel çalışma: Faz 75 kişi bazında karakter davranışları. Doğrulama sonuçları ve açık kabul maddeleri: [tasks/todo.md](tasks/todo.md).

## Karakter davranışları

**Konuşma → Oynatma → Karakter davranışları** bölümünden aktif sohbetin konuşmacıları için ayrı ayrı okuma gecikmesi, yazma hızı (karakter/saniye), yanıt aralığı, yazarken duraklama olasılığı ve süresi belirleyin. Bir kişiyi etkinleştirmek isteğe bağlıdır. Kendi mesajınızda yazıyor göstergesi görünmez.

**Zamanlamayı önizle** mevcut ve önerilen süreleri yan yana gösterir. **Uygula** seçildiğinde üretilen süreler konuşmaya kaydedilir ve bir adımda geri alınabilir. Aynı sahnenin tekrar oynatılması, zamana gitme, döngü ve video çıktısı aynı zaman planını kullanır. Zaman çizelgesinde elle belirlenen bekleme/süreler ve açık `@wait`/`@typing` komutları önceliklidir.

Profiller sohbet bazındadır. Üretim yalnızca onayla yapılır: yeni veya sonradan düzenlenen satırlar için **Yeniden üret ve önizle** seçeneğini kullanın. Tüm profilleri kapatıp uygulayarak otomatik karakter zamanlamalarını kaldırabilirsiniz. Eski projeler ve canlı/interaktif yanıt modu mevcut davranışlarını korur.

## Görünüm ve sohbetler

- **Görünüm** bölümünde örneğin üst çubuğuna, başlığına, balonuna veya arka planına dokunarak ilgili ayarları açın. Alt düğmelerle de aynı bölümlere ulaşabilirsiniz. **Öncesi** düğmesini basılı tutarak değişiklikleri bu oturumun başındaki görünümle karşılaştırabilirsiniz.
- **Tema** altında telefon ve düzenleyici için ayrı temalar seçebilirsiniz. Telefonun ana ekranı ve sohbetleri birlikte değişir. Açık ve koyu tema kendi özel renklerini ve duvar kâğıdını ayrı saklar. **Görünüm profilleri** altında klasik, HyperOS, iOS, One UI ve Pixel esintili cihaz stillerini ve masaüstü yerleşimini seçebilirsiniz. Hazır profiller telefonun yazı, balon, çubuk ve ekran biçimini değiştirir; mevcut sohbet temasını, özel renkleri, saati, operatörü ve pil değerini korur. Seçilen profili uygulamadan önce mevcut görünümle karşılaştırın; **Geri al** ile bir adımda dönün. Kendi görünümünüzü bu tarayıcıda kaydedebilirsiniz. **Balonlar** altında örnekte kullanılacak mesajı seçebilirsiniz.
- Masaüstü profili geniş ekranda sohbet listesini ve konuşmayı yan yana gösterir. Dar ekranda yalnız sohbet alanı kullanılır; mevcut ekran PNG’si bu düzeni korur. 9:16/4:5 PNG ve 9:16 video çıktısında masaüstü stili korunur, yan liste gösterilmez.
- **Tam önizleme** mesajları oynatmadan gösterir. **Düzenle** ile bir öğeye dokununca ilgili ayar açılır. Normal önizleme ve kayıt ekranında tek dokunuşla stil değişmez.
- Her sohbet kendi normal ve interaktif senaryosunu tutar. Eski projelerin ortak senaryosu son seçili sohbetle açılır. Sohbet değişince geri alma geçmişi temizlenir. Kaydedilmemiş mesaj formları oturum boyunca kendi sohbetlerinde saklanır.

## Ekran görüntüsünden görünüm profili

**Görünüm → Tema → Görünüm profilleri → Ekran görüntüsünden oluştur** aracında yerel PNG, JPEG veya WebP referansı seçin. Durum çubuğu, sohbet başlığı, gelen/giden balon ve arka plan için örnek renk bölgelerini işaretleyin. Yalnız ihtiyaç duyduğunuz alanları seçin; karışık bölgeler için tekrar seçim yapabilir veya önerilen renkleri düzeltebilirsiniz. Kaynak piksel/CSS piksel ölçeğini gerçekten biliyorsanız üst çubuk yüksekliği ve yaklaşık yazı boyutunu da işaretleyebilirsiniz. Öneriler kesin cihaz ölçümü değildir.

Her öneriyi ayrı onaylayın, bir profil adı verin ve kaydedin. Kaydedilen kişisel referans profilini mevcut görünümle karşılaştırarak ayrıca uygulayın. Yalnız seçili ayarlar değişir; saat, operatör, pil, konuşma, kişiler ve zaman planı korunur. Kaynak görsel ve bölge koordinatları kaydedilmez; metin tanıma veya ağ üzerinden görsel işleme yapılmaz. Görseli tekrar yüklemeden profili sonraki oturumlarda kullanabilirsiniz. Kapatmak veya iptal etmek projeye dokunmaz.

## Düz metinden konuşma oluşturma

**Konuşma → Mesaj Akışı → Metinden aktar** ile `Ad: mesaj` biçiminde bir diyalogu topluca yapıştırın. Önizlemede mevcut kişilerle eşleştirin, yeni kişilerin adını ve rengini seçin veya bir konuşmacıyı mevcut Ben kişisine eşleyin. Tanınmayan satırlar, birden fazla olası kişi eşleşmesi ve senaryo komutları açıkça ayrılır. Tek bir fiziksel senaryo satırı kullanıldığından bir mesaja bağladığınız devam satırı bir boşlukla birleştirilir. Komutları çalıştırmak için ayrı gelişmiş metin düzenleyicisini kullanın.

Mevcut sohbetin senaryo sonuna ekleyebilir veya yeni bir sohbet oluşturabilirsiniz. Onaydan önce kişi ve konuşma verileri değişmez. Aktarım tek adımda geri alınabilir ve yinelenebilir; eski satır kimlikleri, saatler ve zamanlama korunur. Yeni kişi renkleri canlı sahne ile görsel ve video çıktılarında kullanılır.

## Yeni çalışma akışı

Telefonun mesaj alanının üzerindeki **Yazma modu → Senaryoya ekle** (mobilde **⋯ Yazma araçları** içinde) ile gönderilen mesaj, etkin sohbetin senaryosuna kaydolur. Gönderen seçilebilir; ses ve yerel görsel mesajları da senaryo komutlarına dönüştürülür. **Canlı deneme** geçici mesajlar için ayrı çalışır. Yalnız canlı geçmiş içeren eski sohbetler mevcut geçmişin kaybolmaması için canlı modda açılır. Mesaj kutusunun üstündeki son kullanılan konuşmacılardan veya **Ara** ile bir kişi seçin. Mobilde tek satırdaki seçili kişi adı görünür; **⋯ Yazma araçları** ile yazma modu, gönderen listesi ve geri alma/yineleme açılır. Oynatırken, tam ekran kayıtta ve PNG çıktıda bu araçlar gizlenir. Senaryo balonuna basılı tutarak (klavyede Enter veya Space) göndereni, metni, saati ve tepkiyi düzenleyebilir; yanıtlayabilir, silebilir veya taşıyabilirsiniz. Yanıt ve tepki hedefleri satır kimliğiyle korunur; geri alma/yineleme düğmeleri ortak senaryo geçmişine bağlıdır.

1. **Kişiler** bölümünde kişileri ekleyin ve kendinizi “Ben” olarak seçin.
2. **Konuşma → Mesaj Ekle** ile göndereni ve metni seçin. Kartlar doğrudan ortak konuşmayı değiştirir; ayrı aktarım adımı yoktur. Diğer mesaj türleri formdan, metin düzenleyici ve interaktif araçlar yerel **Gelişmiş** alanlarından açılır.
3. **Önizlemeyi Oynat** güncel konuşmayı başlatır. **Duraklat/Devam Et** geçen süreyi korur; **Baştan Oynat** aynı zaman planını baştan başlatır. **Konuşma → Oynatma → Zaman Çizelgesi** ile sahne zamanını düzenleyin; hızlı **Zamana git** kontrolüyle belirli bir saniyeyi inceleyin.
4. **Görünüm** ile tema, duvar kâğıdı, yazı boyutu ve telefon üst çubuğunu değiştirin. Küçük canlı örnek değişiklikleri gösterir.
5. **Proje** kayıtlı projeleri ve düzenlenebilir JSON dosyalarını yönetir. **Çıktı Al** görsel üretir; uygulamanın çalışma çubukları görsele girmez.

## Görsel çıktılar

**Çıktı Al** penceresinde mevcut telefon ekranını, tüm konuşmayı veya mesaj numaralarına göre bir aralığı seçin. Tüm konuşma ve aralık için uzun PNG, 9:16 hikâye ve 4:5 gönderi seçenekleri vardır. Normal çözünürlük 2×; düşük bellek seçeneği 1× görüntü üretir.

- Önizlemede sayfa sayısı görünür. Sayfaları tek tek PNG olarak kaydedin veya numaralı görsellerin tamamını ZIP olarak indirin.
- Mesaj balonları ve tepkileri bölünmez. Balon sabit orana sığmıyorsa uzun PNG önerilir. Uzun PNG, güvenli tuval boyutu aşılırsa kendiliğinden numaralı seriye ayrılır.
- Senaryo modunda tüm yazılı senaryo (oynatılmamış mesajlar dâhil), canlı denemede canlı geçmiş kullanılır. Yüklenmeyen görseller yer tutucu olarak gösterilir; düzenleme araçları çıktıya eklenmez. İptal etmek veya çıktı almak sohbeti, kaydırma konumunu ya da proje dosyasını değiştirmez.

## Tekrarlanabilir oynatma ve video çıktısı

Aynı senaryo, konuşmacı ve hız ayarları aynı olay zamanlarını üretir. Otomatik yazıyor süresi ve gecikme değişimi sahneye göre sabittir; balonlardaki saat, oynatma süresinden bağımsızdır. `@wait 1000` veya **Bekleme** olayı normal otomatik aralara ek olarak tam 1 saniye sessiz bekleme ekler. Zamana gitme, tamamlanmış olayları yeniden kurar ve duraklatır.

**Zaman Çizelgesi** cetvelinde olayları seçin, yakınlaştırın ve oynatma imlecini istediğiniz saniyeye taşıyın. Olayın başlangıcını/süresini sürükleyerek veya saniye alanlarına değer girip uygulayarak düzenleyin. Olay sırası korunur; sonraki olaylar aynı miktarda kayar. Elle belirlenen süre ve önceki olaydan sonraki boşluk otomatik hız değişiminden etkilenmez; daha önceki otomatik süreler mutlak başlangıcı kaydırabilir. Her düzenleme tek adımda geri alınabilir. Belirli bir başlangıçtan oynatabilir veya seçtiğiniz başlangıç–bitiş aralığını döngüye alabilirsiniz. Duraklatmak döngüyü durdurur; normal devam sahnenin sonuna kadar oynatır.

**Çıktı Al → Video** bölümünde tam sahneyi veya saniye cinsinden başlangıç ve bitiş aralığını seçin. Zaman çizelgesindeki **Aralığı video olarak çıkar** düğmesi seçili zaman aralığını doğrudan video seçeneklerine taşır. Sessiz 9:16 video, 360 × 640 veya 540 × 960, hedef 24 kare/sn; son anın da görünmesi için 0,25 sn son kare tutulur. Tahmini süre ve çözünürlük üretimden önce gösterilir.

MP4 ve WebM seçenekleri tarayıcının bildirdiği desteğe göre listelenir; kodlayıcının gerçekten çalışacağı garanti edilmez. Kayıt gerçek zamanlıdır ve hazırlık süresi de gerektirir. Sekmeyi açık tutun; iptal ve yeniden deneme desteklenir. Oynatma sürüyorsa duraklar ve konum korunur. Proje ve canlı sohbet değiştirilmez. Tek kayıtta kaynak aralığı en fazla 180 sn, tahmini ham kare bütçesi 96 MiB (standart 107, yüksek 46 farklı görüntü durumu) ve kodlanmış dosya sınırı 64 MiB. Bunlar toplam cihaz RAM ölçümü değildir. Sınır aşılırsa daha kısa aralık, daha düşük çözünürlük veya seri PNG; desteklenmeyen cihazlarda ayrıca temiz ekran kaydı görünümü kullanılabilir.

Üst çubuktaki kayıt durumu (mobilde ✓) gerçek cihaz depolama sonucunu gösterir. Kaydetme hatası olduğunda açıklama görünür kalır. “Bu cihazda kaydedildi” bulut yedeği değildir; önemli çalışmalarınızın proje dosyasını indirin. Genel Basit/Pro ayrımı kaldırılmıştır; bütün özellikler ilgili bölümde erişilebilir.

## Kimler Icin?

- Kod bilmeden konusma senaryosu hazirlamak isteyen icerik ureticileri.
- Egitim, destek, satis veya topluluk akisini hizlica gostermek isteyen ekipler.
- Script tabanli akisi kullanabilen ama daha gorunur, yonlendirici ve guvenilir bir arayuz isteyen ileri kullanicilar.

## Mevcut Durum

Faz 60–63 uygulanmıştır. Faz 64 otomatik testler ve tarayıcı doğrulamasını kapsar; fiziksel cihaz, ekran okuyucu ve yakınlaştırma kabul kontrolleri ayrıca takip edilir. Aşağıdaki liste eski altyapı kilometre taşlarının özetidir.

- Faz 22: Build Sistemi - Vite + ES modules gecisi, tek bundle.
- Faz 23: Test Altyapisi - Vitest + unit testler, CI entegrasyonu, coverage raporu.
- Faz 24: Performans - Message virtualization, rAF animasyon, CSS modulleme, lazy loading.
- Faz 25: Erisilebilirlik - WCAG AA uyumu, aria-label, heading hiyerarsisi, keyboard navigation.
- Faz 26: innerHTML Temizligi - DOM API gecisi ve XSS riskini azaltma.

## Ilk 5 Dakika Hedefi

Kullanicinin ilk oturumda su basariya ulasmasi hedeflenir:

1. Bir kisi eklemek.
2. Bir konusma satiri eklemek.
3. Senaryoyu oynatip sonucu telefonda gormek.

## Hizli Baslangic

### 1. Kisi Ekle

Konusmada yer alacak kisileri olusturun. Her kisi icin ad, gorsel kimlik ve mesaj yonu gibi temel bilgileri belirleyin.

Ornek:

- Ahmet: musteri
- Destek: isletme

### 2. Satir Ekle

Konusma akisina mesaj, yaziyor gostergesi veya bekleme gibi satirlar ekleyin.

Ornek script satirlari:

```text
Ahmet: Merhaba, siparisim nerede?
@typing Destek 800
Destek: Merhaba Ahmet, hemen kontrol ediyorum.
```

### 3. Oynat

Senaryoyu oynatin ve telefon onizlemesinde sonucu kontrol edin. Ilk basarili denemeden sonra PNG export veya daha gelismis uretim akislarina gecebilirsiniz.

## Dosya Haritasi

| Dosya | Sorumluluk |
|---|---|
| `index.html` | Ana giris noktasi ve uygulama kabugu. |
| `js/app.js` | Ana uygulama state'i ve koordinasyon. |
| `js/player.js` | Senaryo oynatma motoru. |
| `js/features/conditional-parser.js` | Interaktif mod parser mantigi. |
| `js/features/conditional-engine.js` | Trigger eslestirme motoru. |
| `js/features/script-builder.js` | Blok Builder UI ve script uretimi. |
| `js/features/autocomplete.js` | Senaryo editoru otomatik tamamlama. |
| `js/ui/highlight.js` | Syntax highlighting overlay motoru. |
| `js/ui/` | Header, mesaj render, status bar ve ortak UI parcalari. |
| `js/ui/virtual-scroller.js` | Message virtualization, IntersectionObserver tabanli gorunurluk yonetimi. |
| `css/phone.css` | Telefon simulatoru stilleri. |
| `css/variables.css` | Global CSS degiskenleri. |
| `css/responsive.css` | Mobil ve responsive layout. |
| `css/components.css` | Ortak UI bilesenleri. |
| `tasks/` | Plan, faz notlari ve lessons dosyalari. |
| `ROADMAP4.md` | Faz 28-35 urunlesme ve onboarding yol haritasi. |
| `ROADMAP6.md` | Faz 53-59 mobil uretim UX donusumu yol haritasi. |
| [ROADMAP7.md](ROADMAP7.md) | Faz 65–75 için önerilen sohbet, çıktı ve zamanlama planı. |

## Nerede Ne Var?

- Urunlesme hedefleri ve faz sirasi: `ROADMAP4.md`
- Mobil menu, Hazirla, Ayarlar ve Senaryo Editoru UX plani: `ROADMAP6.md`
- Ilk kullanim rehberi: Bu README icindeki `Hizli Baslangic` bolumu
- Moduller ve sorumluluklar: Bu README icindeki `Dosya Haritasi` bolumu
- Yaygin script hatalari: Bu README icindeki `Sik Yapilan Hatalar` bolumu

## Script Soz Dizimi

Temel konusma satiri:

```text
Kisi: Mesaj metni
```

Yaziyor gostergesi:

```text
@typing Kisi sure_ms
```

Bekleme:

```text
@wait sure_ms
```

Ornek:

```text
Ahmet: Merhaba
@typing Destek 800
Destek: Size nasil yardimci olabilirim?
@wait 500
Ahmet: Siparisimi kontrol etmek istiyorum.
```

## Sik Yapilan Hatalar

| Yanlis | Dogru | Aciklama |
|---|---|---|
| `Ahmet Merhaba` | `Ahmet: Merhaba` | Mesaj satirinda kisi adindan sonra `:` kullanilmalidir. |
| `@typing 800 Ahmet` | `@typing Ahmet 800` | Yaziyor komutunda sira: komut, kisi, sure. |
| `@wait Ahmet 500` | `@wait 500` | Bekleme komutu kisi adi almaz, yalnizca sure alir. |
| `Destek:` | `Destek: Merhaba, nasil yardimci olabilirim?` | Bos mesaj kullaniciya anlamli sonuc uretmez. |

### Hata Kontrol Listesi

- Kisi adi daha once tanimlandi mi?
- Mesaj satirinda `Kisi: Mesaj` bicimi kullanildi mi?
- Komutlarda sure milisaniye olarak yazildi mi?
- `@typing` satirinda kisi adi ve sure dogru sirada mi?

## Calisma Kurallari

- UI metinleri ve yorumlar Turkce, teknik terimler Ingilizce olabilir.
- Onay almadan implementasyona baslama; once plan sun.
- Her fazi zip olarak arsivle.
- Toast bildirimi ekleme; ekran kaydi gercekciligini bozabilir.

## Faz 28 Kapsami

Bu README, ROADMAP4 icindeki Faz 28 maddelerini karsilamak icin guncellendi:

- 28.1 README dosya haritasini gercek modul adlariyla guncelleme.
- 28.2 Hizli baslangic bolumu ekleme.
- 28.3 Kapsam, hedef kullanici ve son guncelleme netligi.
- 28.4 Sik yapilan hatalar bolumu.

## Sonraki Fazlar

1. Faz 29: Onboarding ve Basit/Pro mod.
2. Faz 30: Sablon galerisi ve tek tik demo.
3. Faz 31: Script yazmadan uretim akisini one alma.
4. Faz 32: Cozum odakli hata geri bildirimi.
