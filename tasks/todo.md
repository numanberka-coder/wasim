## Telefon teması ve yüzen mesaj alanı — 27 Aralık 2026

- [x] Mesaj alanında kesintisiz duvar kâğıdı, ayrı yüzen kontroller ve son mesaj için boşluk.
- [x] Telefon ana ekranı, sohbet ve menüleri için tutarlı tema. Özel renk ve zemini her tema için ayrı sakla.
- [x] Chromium 320, 390 ve 1280 px ekranlarda açık/koyu geçişi, özel renklerin geri yüklenmesi, tam ekran alt boşluğu ve son balon kontrol edildi. 390×750 ekran PNG’si açılıp incelendi. Ana ekranın dört sekmesi telefon ve düzenleyici zıt temalardayken kontrol edildi.
- [x] PWA ve taşınabilir derleme başarılı. Otomatik test ve GitHub Pages sonuçları ilgili PR üzerinden izlenir.

## Faz 75 — Karakter davranışları

- [x] Sohbet bazında kişi davranışı modeli: okuma gecikmesi, yazma hızı, cevap aralığı, durup sürdürme olasılığı ve süresi; sınırlandırılmış ve deterministik üretim.
- [x] Üretilen ritmi satır kimliğine bağlı ayrı metadata olarak kaydet; manuel gap/süre ve @wait/@typing komutlarını koru. Eski projeler varsayılan ritimde kalmalı.
- [x] Karakter davranışları modalı; etkinleştirme, düzenleme, yeniden üretme, mevcut/öneri zamanlama önizlemesi, onay/iptal ve tek geri al/yinele.
- [x] Ortak zaman çizelgesi, oynatma, aralık/döngü/seek ve video kareleri için yazma duraklaması sınırları. Eski etkileşimli mod değişmez.
- [x] İki karakter aynı metinde farklı hız, %100 durup sürdürme, manuel bekleme, iki oynatma ve video kare planı aynı; JSON/multi-sohbet ve iptal/geri alma, mobil/masaüstü.
- [x] Tam test, PWA ve portable derleme.
- [ ] GitHub Pages yayını ve canlı doğrulama (PR yorumuyla doğrulanacak).

Tasarım: Davranış profili sohbet bazında isteğe bağlıdır; ayrı üretim revizyonu mevcut yazma/cevap sürelerini sadece onaylı yeniden üretimde değiştirir. Üretilen süreler manuel değerlerden ayrılır, yeni/sonradan değiştirilen satırlar için kullanıcı yeniden üretir. Ben için yazma göstergesi gösterilmez. Önizleme salt okunur, canlı sohbet geçmişini değiştirmez. Normal senaryo ritmi uygulanır; canlı/interaktif yanıt motoru mevcut davranışını sürdürür.

### Faz 75 doğrulama — 26 Aralık 2026

- 53 test dosyası, 723/723 test başarılı, %87,03 satır kapsamı. PWA ve portable derlemeleri geçti.
- Chromium 143: 320×640, 360×800, 390×844, 844×390 ve 1280×900; karşılaştırmalı önizleme, iptal, onay, geri al/yinele ve yeniden yükleme. Açık/koyu editörde modal ve alt düğmeler görünür, yatay taşma yok. Aynı metin iki kişide 6,2 sn (0,8 sn duraklama dahil) ve 1,08 sn. Elle sabitlenen gap ile 1,5 sn @wait aynen kaldı. Üretilen zamanlar JSON'a kaydedildi; seek ile gerçek yazıyor göstergesi durdu ve yeniden başladı.
- Oynatma, pause/resume, loop ve video kareleri aynı deterministik sınırları kullanır; tekil ve çoklu sohbet round-trip, eski JSON, manual override, interaktif mod, iptal ve geçersiz/stale plan testleri geçti. 390 px Chromium'da gerçek VP9 WebM üretildi, indirildi, ffprobe ve örnek kareler ile açıldı (360×640, plan 11,698 sn, dosya 11,981 sn; MediaRecorder kare zamanlama farkı 0,283 sn).
- Fiziksel cihaz ve Safari/Firefox doğrulaması yapılmadı. GitHub Test ve Pages sonuçları PR yorumunda izlenir.

## Faz 74 — Düz metinden konuşma oluştur

- [x] Düz metin ayrıştırma: Ad: mesaj, Türkçe/Unicode isim eşleştirmesi, aynı isim çakışması, çok satırlı metin ve tanınmayan/komutlu satırları açıkça ayır; güvenli metin üretimi.
- [x] Toplu yapıştırma modalı; kişi eşleştirme, yeni kişi renk önerisi ve mevcut Ben kişisine eşleme; düz metin/komutlu senaryo ayrımı, satır bazında kararlar ve önizleme.
- [x] Hedef: aktif sohbetin sonuna ekle veya ayrı sohbet oluştur. Onaydan önce proje değişmesin; tek işlem, tek geri al/yinele, eski sohbet/kişi/kimlik/saat/zamanlama korunur.
- [x] 20 satır (iki yeni kişi ve bir belirsiz satır), kişi çakışması, çok satır/komut, iptal, aktarım, geri alma/yinele, yeniden açma; mobil/masaüstü erişim.
- [x] Tam test, PWA ve portable derleme.
- [x] GitHub Pages yayını ve canlı doğrulama (PR #88, 1089a77; canlı mobil aktarım ve PNG geçti).

Tasarım: Senaryo alanının yanında ayrı düz metin aktarımı. Belirsiz satırlar sessizce eklenmez. Komutlu senaryo açıkça ayrı girişte kalır; kullanıcı mevcut kendi kişisini bir metin konuşmacısına eşleyebilir (projenin Ben kimliğini değiştirmez). Satır kimliği ve eski zamanlama korunur. Kaynak metin yalnız onaylanan mesajlar olarak projeye girer.

### Faz 74 doğrulama — 24 Aralık 2026

- Hedefli model, dialog, işlem, eski ayrıştırıcı, durum, çıktı ve uygulama testleri başarılı (145/145 ilgili test; son transaction 6/6, model/dialog 19/19). Son kaynakla 50 test dosyası, 694/694 başarılı, %86,54 satır kapsamı (2 worker, 20/30 sn test/hook süreleri); PWA ve portable derlemeleri geçti. GitHub test ve yayın sonucu PR yorumunda doğrulanacak.
- Chromium: 320×640, 390×844, 844×390 ve 1280×900; 20 kaynak satırı, 19 mesaj, iki yeni kişi ve bir belirsiz satır. İptal/önizlemede proje değişmedi; sonuna ekle, geri al/yinele, eski kimlik/saat/zamanlama/kişi/mesajların korunması; yeni sohbet, ayrık komut, devam satırı, yeniden açma geçti. 390×750 ve 400×820 gerçek PNG'de yeni kişi rengi pikselden doğrulandı. Mobil ve masaüstü açık/koyu editör kabulü geçti; fiziksel cihaz ve Safari/Firefox ayrıca test edilmeli.
- Devam satırı açık kararla tek boşlukla birleştirilir. 500 satır/100.000 karakter/100 konuşmacı sınırı. Yalnız canlı geçmişi olan sohbetlerde veya eklenen konuşmacı daha önce gruptan ayrıldıysa güvenli aktarım için yeni sohbet veya gerekli katılma olayı önerilir. Eski canlı geçmişi değiştirmeden senaryo sonuna eklenir, yeni akış oynatıldığında görünür. Yeni sohbet doğrudan önizleme oluşturur.

## Faz 73 — Ekran görüntüsünden kişisel profil

- [x] Yerel, sınırlandırılmış görsel okuma ve örnek bölge seçimi; mevcut renk çıkarımını yeniden kullan, belirsizliği belirt.
- [x] Durum çubuğu/başlık/gelen-giden balon/arka plan, istenirse yazı renkleri; bilinen ölçeğe bağlı yaklaşık üst çubuk ve yazı ölçüleri.
- [x] Her öneriyi ayrı düzenle ve onayla; seçilmeyen ayarı değiştirme. Önce kaydet, mevcut profil karşılaştırmasıyla ayrıca uygula/geri al.
- [x] Kaydedilen referans profil yalnız doğrulanmış ayar yaması olsun. Kaynak resim, koordinat, dosya adı, kişi, mesaj, OCR veya veri URL'si kaydedilmesin; kapat/iptal/yükleme hatasında kaynak bellekten temizlensin.
- [x] Açık/koyu sentetik referanslarla renk/ölçü, belirsiz örnek, iptal, kaydetme, yeniden açma, geri alma, depolama ve dışa aktarma kabulü; mobil/masaüstü erişilebilirlik ve klavye alternatifi.
- [x] Tam test, PWA ve portable derleme.
- [x] GitHub Pages yayını ve canlı doğrulama (PR #87, 356a71f; canlı mobil kaynak dosyasız kullanım ve PNG geçti).

Tasarım: yerel (PNG/JPEG/WebP) referans; görselin üzerinde seçilen bölgelerin baskın tonları aday renkleri oluşturur. Ölçek kullanıcı açıkça biliyorsa ölçü tahmini yapılır. Tahminler hiçbir zaman varsayılan olarak onaylanmaz; kullanıcı tema dahil her değeri seçer. Görselden arayüz kopyalanmaz, renk/ölçü mevcut özgün sahneye uyarlanır. Kaydet ve uygula ayrı işlemlerdir.

### Faz 73 doğrulama — 23 Aralık 2026

- 47 test dosyası, 667/667 başarılı; %85,76 satır kapsamı. Son hedefli 38/38 test başarılı. PWA ve tek HTML derlemeleri geçti. Yerel tam kapsam turu, eşzamanlı tarayıcı ve derlemelerin ilk turdaki zaman aşımından sonra 2 worker ve 20/30 sn test/hook süreleriyle tekrarlandı.
- Chromium 143: 320×640, 390×844, 844×390 ve 1280×900; açık/koyu sentetik görüntüler, dokunmatik sürükleme ve koordinat girişi; belirsiz renkler onaysız, profil kaydetme/karşılaştırma/uygulama/geri alma, sayfayı yenilemeden önce ve sonra proje bütünlüğü. İki profil kaynak dosyasız yeniden kullanıldı. Gerçek PNG 390×750 ve 400×820; seçilen durum çubuğu rengi pikselden doğrulandı.
- Yerel PNG, JPEG (EXIF yönü dahil), kayıplı/kayıpsız WebP, 18 MP küçültme, bozuk dosya ve boyut sınırları denendi. Görsel işleme/kayıt sırasında ağ isteği oluşmadığı, kaynak verinin depolanmadığı kontrol edildi. Ölçüler yalnız bilinen piksel oranında, yazı yüksekliği/0,75 yaklaşık varsayımıyla önerilir; profil bir arayüz, yazı veya görsel rekonstrüksiyonu değildir. Fiziksel Android/iOS ve Safari/Firefox kabulü ayrıca gerekir.

## Faz 72 — Telefon ve web profilleri

- [x] Kalıcı cihaz görünümü (klasik, HyperOS/iOS/One UI/Pixel esintili, masaüstü), eski projelerle uyum.
- [x] Profil karşılaştırması, tek adımda uygulama ve geri alma; açık/koyu tema, özel renkler, operatör, pil, saat ve konuşma bağımsız.
- [x] Profilin durum çubuğu, tipografi, balon ve ekran geometrisini canlı sahne ve PNG çıktısında paylaş; geniş masaüstü yerleşimi, dikey çıktı sınırlarını belirt.
- [x] Profil değiştirme, kayıt/yükleme, geçmiş, tema, PNG ve mobil/masaüstü regresyon testleri.
- [x] Tam test, PWA/portable derleme.
- [x] GitHub Pages yayını ve canlı doğrulama (PR #86, bd82dc8; 390 ve 1280 px canlı PNG).

Tasarım: özgün cihaz esintileri, mevcut klasik görünüm varsayılan. Hazır cihaz profilleri yalnız görünüm ölçülerini değiştirir; tema ve kullanıcı renkleri korunur. Masaüstü kendine ait geniş sahne yerleşimi; mevcut dikey video sözleşmesi korunur.

### Faz 72 doğrulama — 23 Aralık 2026

- 45 test dosyası, 638/638 başarılı; %85,51 satır kapsamı. Son ayrıntı düzenlemeleri sonrası 49/49 hedefli test başarılı; PWA ve portable derleme geçti.
- Chromium 143: 320×640, 390×844, 844×390 ve 1280×900. Altı cihaz stilinin seçilmesi, değişiklik öncesi salt okunur karşılaştırma, özel saat (11:52), operatör, pil (%47), metin/zemin rengi, kişiler, mesajlar, senaryo ve zamanlamanın korunması, tema değiştirme, geri alma ve yeniden yükleme başarılı. Kendi profilini kaydetme/eski profil yükleme, güvenli varsayılan ve JSON dönüşü otomatik testlerle doğrulandı.
- Gerçek PNG: mobil iOS ve masaüstü stili 390×750 (dar ekran tek sütun); 1280×900 önizlemede iOS 398×850, masaüstü 810×506, uzun 810×969, dikey odaklı 400×712. PNG gölge çizimindeki dikdörtgen artefaktlar ayrık çıktı sahnesinde dekoratif gölgelerin kaldırılmasıyla giderildi; ekran çıktısı köşe geometrisini koruyor.
- Masaüstünde yan liste gerçek proje sohbetlerini gösteren salt okunur sahne parçasıdır. Dar ekrana uyarlanır; dikey 9:16/4:5 görseller ve mevcut 9:16 video sohbet odaklıdır. Karşılaştırma kartları şematik, tam önizleme gerçek mesajları kullanır. Fiziksel Android/iOS ve Safari/Firefox testi ayrıca gerekir.

## Faz 71 — Video çıktısı

- [x] Tam senaryo veya seçili milisaniye aralığı; görsel sınırlar, son durumun görünmesi, gerçek süre, boyut ve güvenli bellek sınırları.
- [x] Sessiz 9:16 video kodlama, MP4/WebM yetenek tespiti, ilerleme, iptal, yeniden deneme ve temiz kaynak bırakma.
- [x] Çıktı Al video seçimleri, süre/çözünürlük tahmini, desteklenmiyorsa seri PNG veya temiz kayıt yönlendirmesi; zaman çizelgesi aralığından doğrudan çıktı.
- [x] Oynatma konumunu koruma; kayıt ve iptal sırasında canlı sohbeti veya proje verisini değiştirmeme.
- [x] 15 ve 60 sn gerçek Chromium video dosyası (ilk/son mesaj, süre ≤0,5 sn sapma, sessiz, indirme/oynatma), seçili aralık, iptal/yine oynatma ve cihaz sınırlarının kontrolü.
- [x] Tam test, PWA/portable, mobil/yatay/masaüstü açık/koyu tema.
- [x] GitHub Pages yayını ve canlı doğrulama (PR #85, 155dcee; canlı MP4 2,260 sn).

Tasarım: kayıt gerçek zamanda; senaryo aralığı dahil son kareyi göstermek için kısa (250 ms) son tutma eklenir. Üretim, canlı DOM'dan ayrı sahne çıktısı kullanır; kaynak ve süre sınırları aşılırsa sessizce kesmez, kullanıcıya daha küçük aralık/çözünürlük veya görsel çıktı önerir. Fiziksel Android/iOS doğrulaması ayrı kabul.

### Faz 71 doğrulama — 22 Aralık 2026

44 test dosyası, 611/611 başarılı; %85,34 satır kapsamı. Son etiket düzenlemesinden sonra 26/26 ilgili UI ve tam uygulama testi, PWA ve portable derlemeleri başarılı. Chromium 143 gerçek MediaRecorder çıktıları, ffprobe video paket/biçim analizi ve OCR ile ilk/son mesaj kontrolü:

| Senaryo/kapsam | Biçim | Çözünürlük | Kaynak (sn) | Hedef + son kare (sn) | Gerçek (sn) | Dosya |
|---|---|---|---:|---:|---:|---:|
| Masaüstü, tam | WebM/VP8 | 540×960 | 15,000 | 15,250 | 15,266 | 783286 B |
| 390×844 mobil benzetim, tam | MP4/H.264 | 360×640 | 60,000 | 60,250 | 60,234 | 481332 B |
| Mobil, seçili 0,500–2,360 sn | MP4/H.264 | 360×640 | 1,860 | 2,110 | 2,107 | 15158 B |

Tümü sessiz, tarayıcı video öğesinde gerçek oynatma ve indirme başarılı; ilk ve son konuşma balonu OCR ile doğrulandı. Tam sahneler kaynak süresinden +0,266/+0,234 sn sapıyor; hedefe sapma +16/-16 ms. WebM Chromium metadata süresi Infinity bildirdiğinden gerçek süre son paket zamanından ölçüldü. Çıktılar mevcut proje, sohbet HTML ve kaydırmayı değiştirmedi. Seçili aralık tam geçmişi kullanıyor; zaman çizelgesi seçimi aynen dialoga taşındı. Aktif oynatma kayıt sırasında konumunda durdu ve iptal temizliği sonrası devam etti. MediaRecorder bulunmayan ortamda seri PNG ve temiz kayıt görünümü erişilebilir. 320×640, 390×844, 844×390, 1280×900; açık/koyu modal taşma yok. Mantıksal sahne 360×640, yüksek çözünürlük 1,5× piksel ölçeği. Sınırlar 180 sn kaynak aralığı, ham kare tahmini 96 MiB (standart 107, yüksek 46 görünüm), kodlanmış 64 MiB; aşımda açık yönlendirme, sessiz kesme yok. Fiziksel Android/iOS, Safari/Firefox ve gerçek düşük bellek doğrulaması henüz yapılmadı.

## Faz 70 — Görsel zaman çizelgesi

- [x] Olay kimliklerine bağlı kalıcı başlangıç boşluğu/süre ayarları; senaryo sırası, bağımlılıklar, JSON ve geçmiş uyumu.
- [x] Seçili aralıktan oynatma ve döngü; konum ve temiz sahne yeniden kurma; duraklatma ve sohbet değişimi.
- [x] Erişilebilir zaman cetveli, imleç, zoom, seçim, sürükleme ve sayısal düzenleme; mobil/masaüstü entegrasyonu.
- [x] 1→3 sn bekleme, +2 sn sonraki olaylar, geri al/yinele, hız ayarından bağımsız manuel değer, tepki/yanıt ve döngü doğrulaması.
- [x] Tam otomatik test, PWA ve portable build, tarayıcı kabul turu.
- [x] GitHub Pages yayını ve canlı doğrulama (PR #84, 0382e67; canlı 390×844 bekleme düzenleme/geri al/yinele/yeniden yükleme geçti).

Tasarım: Olay sırası değişmez; başlangıç boşluğunu veya süreyi düzenlemek sonraki olayları öteler. Sabit bekleme/yazıyor komutları korunur, manuel değerler satır kimliğine bağlanır. Nümerik girişler dokunmatik/klavye alternatifi; her onay veya tamamlanan sürükleme tek geri alma adımı. Aralık oynatma ve döngü aynı deterministik zaman modelini kullanır.

### Faz 70 kabul doğrulaması

44 test dosyası, 590/590 başarılı; %85,03 satır kapsamı. PWA ve tek HTML derlemeleri başarılı.

Chromium 143: 320×640, 390×844, 844×390 ve 1280×900; ayrıca 390/1280 genişlikte açık tema. Tümünde modal ve sayfa yatay taşma kontrolünden geçti. Nietzsche’nin cevabından önceki 1000 ms bekleme 3000 ms yapılınca sonraki olaylar tam 2000 ms kaydı; tek geri al/yinele ve yeniden yükleme doğrulandı. Masaüstünde süre ve başlangıç sürükleme, 390 px dokunmatik benzetimde süre tutamacı, yakınlaştırma, tepki çakışması reddi, hız değişiminden bağımsız manuel süre/boşluk ve üç döngüden sonra duraklatma (yinelenen mesaj yok) doğrulandı. Olay sırası korunur; sabit başlangıç ayarı önceki olaydan sonraki boşluğu sabitler. Fiziksel Android/iOS ve ekran okuyucu kabulü ayrıca gerekir.

## Faz 69 — Tekrarlanabilir oynatma ve video deneyi

- [x] Tek bir senaryo + hız/jitter ayarı için deterministik olay başlangıcı, süresi, otomatik yazıyor ve bekleme aralıkları; mesaj saati ayrı.
- [x] Oynatma, duraklatma/devam ve belirli milisaniyeye atlamada aynı zaman planı; önceki mesaj, tepki, üye, tik ve yazıyor durumunun yeniden kurulması.
- [x] Faz 70 için zaman modelini ve seek API'sini ayır; basit saniyeye gitme kontrolü.
- [x] Salt okunur, 15 saniyelik 9:16 video deneyi; tarayıcıda desteklenen MP4/WebM, önizleme/indirme, iptal ve temizleme.
- [x] Örnek senaryo 8. saniye eşitliği; gerçek tarayıcı 15 saniye kayıt, biçim/boyut/duration/bellek ölçümleri; masaüstü ve mobil Chromium benzetimi. Fiziksel cihaz açık kabul.
- [x] Otomatik testler, PWA/portable derlemeleri.
- [x] Pages yayını ve canlı doğrulama (PR #83, 922cb83; canlı MP4 15,015 sn).

### Deney sonuçları — 22 Aralık 2026

42 test dosyası, 571/571 başarılı; %84,82 satır kapsamı. PWA ve tek HTML derlemeleri tamamlandı. Aynı sahne baştan oynatıldığında ve 8000 ms'ye doğrudan atlandığında mesajlar, balon saatleri, tikler, tepkiler, sistem olayları ve üyeler aynı (otomatik test ve 390×844/1280×900 Chromium). Sabit bekleme süresinin 1 s → 3 s düzenlenmesi sonraki olayları tam 2 s öteler; sıfır jitter dışa/içe aktarmada korunur. Görsel çıktı regresyon testleri geçti.

**Video cihaz/biçim tablosu.** Headless Chromium 143.0.7499.0, Linux; masaüstü 1280×900, dokunmatik mobil benzetim 390×844. Her kayıt 360×640, sessiz, 24 FPS hedefi, ayrı MP4/WebM dosyası; ffprobe ile gerçek süre/kodlayıcı/ölçüler ve örnek kareler 0,5/8/14,5 sn incelendi. Üretim süresi, hazırlık, indirme ve doğrulama dahil yaklaşık 18 sn.

| Görünüm | Gerçek kodlayıcı | Süre (sn) | Sapma (ms) | Dosya (KiB) | Kodlanmış paket | En yüksek JS heap (MiB) |
|---|---|---:|---:|---:|---:|---:|
| Masaüstü | MP4/H.264 | 15.000 | +0 | 81 | 327 | 18.7 |
| Masaüstü | WebM/VP9 | 15.022 | +22 | 811 | 328 | 25.3 |
| Masaüstü | WebM/VP8 | 15.038 | +38 | 320 | 333 | 14.5 |
| Mobil benzetim | MP4/H.264 | 15.021 | +21 | 83 | 330 | 16.4 |
| Mobil benzetim | WebM/VP8 | 15.041 | +41 | 314 | 324 | 21.4 |


- 15 benzersiz hazırlanmış görsel durum; ham kare + çıktı tamponu için tahmini 14,94 MiB (JavaScript heap ölçümüne dahil olmayan tarayıcı/codec/GPU/medya tüketimi ayrıca vardır; toplam RAM ölçümü değildir). 48 farklı durum, 4 MP başına/8 MP benzersiz medya bütçesi, 16 MiB kaynak ve 24 MiB kodlanmış çıktı sınırları. Faz 71'de gerçek cihaz ve daha yüksek çözünürlük deneyleri gerekir.
- Tüm kayıtlarda gerçek görüntü değişti; proje, gerçek telefon DOM'u ve kaydırma korundu. Kayıt sırasında iptal ve sekmenin gizlenmesi medya izlerini sonlandırdı. Desteği kaldırılmış tarayıcıda açıklama ve PNG seçeneği gösterildi. Video arayüzü 320/390/1280 px açık/koyu tema taşma kontrolünden geçti.
- Fiziksel Android/iOS, Safari/Firefox, mobil VP9, gerçek düşük bellek ve donanım kodlayıcı koşulları test edilmedi. MP4 garantisi yalnız bu Chromium koşulunda doğrulandı. WebM süre ölçümü paket zaman damgalarından yapıldı; hedef 24 FPS olup gerçek kare hızı cihaz/iş yüküne bağlı.

## Faz 68 — Uzun PNG ve seri görseller

- [x] Salt okunur sohbet çıktısı modeli: senaryonun tamamı, canlı geçmiş ve seçili aralık; gönderenler, saatler, yanıtlar, tepkiler.
- [x] Mesaj sınırlarına göre sayfa planı: uzun PNG, 9:16, 4:5 ve düşük bellek için numaralı seri; çok uzun balon için anlaşılır alternatif.
- [x] Canlı DOM'u değiştirmeyen, sırayla PNG üreten ve temizlenen dışa aktarma yüzeyi. Medya/iptal/hata koruması.
- [x] Çıktı Al seçenekleri, önizleme ve sayfa gezintisi, PNG/seri indirme ve mevcut kopyalama/paylaşma.
- [x] 100 mesajlık 9:16 ve 4:5 gerçek tarayıcı çıktısı, aralık, uzun PNG, bozuk medya/iptal, kaydırma ve proje bütünlüğü.
- [x] Otomatik testler, PWA/portable derleme.
- [x] GitHub Pages yayın doğrulaması (PR #82, 8b42ef5; canlı PNG indirildi).

Doğrulama: 40 dosya / 548 test; %84,25 satır kapsamı. PWA ve tek HTML derlemeleri başarılı. 390×844 Chromium: 100 mesaj 9:16 oranında 13, 4:5 oranında 21 PNG; iki ZIP sağlam, tüm mesajlar OCR ile 1–100 sırasında doğrulandı, dokuz tepki doğru balonlarda, hiçbir satır kesilmedi. 10–30 aralığı tek uzun PNG, tam uzun çıktı 2 sayfa, mevcut ekran tek PNG. İptalde proje, DOM ve kaydırma değişmedi. Bozuk fotoğraf için yer tutucu uyarısı, sığmayan balon için uzun PNG önerisi, 1× düşük bellek çıktısı doğrulandı. 390×844 ve 1280×900 açık/koyu tema arayüzünde taşma yok. Fiziksel Android/iOS ve gerçek düşük bellek koşulları henüz denenmedi.

## Faz 67 — Mobil ekranı sadeleştir

- [x] Mobil proje/çıktı araçlarını tek sıra, erişilebilir ve kompakt hale getir; kayıt durumunu koru.
- [x] Telefon yazma araçlarının kapladığı yüksekliği azalt; etkin konuşmacı, arama, mod ve geri alma erişilebilir kalsın.
- [x] Senaryo olay kartlarını ve oynatma durumunu sadeleştir; sıralama düğmelerini koru.
- [x] İlk kullanım metinlerini ve temiz önizleme davranışını güncelle.
- [x] 390×844 ilk yedi olay, 320 ve yatay klavye, masaüstü ve PNG regresyonlarını doğrula.
- [x] Test, PWA/portable derleme.
- [x] GitHub Pages yayın doğrulaması. (PR #81, 3be21c9)

Doğrulama: 35 dosya / 502 test; %83,9 satır kapsamında tüm testler başarılı. Mobil üst/alt çubuk 48/46 px; konuşmacı araçları 51 px. 390×844 Konuşma akışında ilk 7 olay kaydırmadan görünür (7. kartın altı 727 px, sabit araç çubuğu 779 px). 320×640, 390×844, 844×390, 1280×900 Chromium; arama, VisualViewport klavye benzetimi, aktif gönderen, mesaj düzenleme/yanıt/tepki, geri alma ve yeniden yükleme. Oynatma ve kayıt esnasında araçlar gizlenir. Fiziksel klavye henüz denenmedi.


## Faz 66 — Sohbetten düzenleme

- [x] Kalıcı mesaj saati ve kimlik tabanlı yanıt/tepki hedefleri.
- [x] Balondan düzenleme, silme, sıralama, yanıt ve tepki; ortak geri alma.
- [x] Son kullanılan konuşmacılar, arama ve klavye davranışı.
- [x] Eski kayıtlar, mobil/masaüstü tarayıcı, testler ve derleme.
- [x] GitHub Pages yayın doğrulaması. (PR #80, ed085cd)

Sonuç: Konuşmacı şeridi, arama, balondan kalıcı düzenleme ve ayrı canlı deneme. Yanıt/tepki hedefleri kalıcı kimlikli; sabitlenen saatler proje kayıtlarında saklanır, silinen hedef açıkça belirtilir. 320×640, 390×844, 844×390 ve 1280×900 Chromium; odak, simüle edilmiş VisualViewport, yanıt, tepki, saat, geri alma/yineleme ve 390 px yeniden yükleme doğrulandı. Fiziksel Android/iOS klavyesi denenmedi.


## Faz 65 — Senaryo ve canlı deneme

- [x] Aktif sohbet için ortak senaryo işlemi ve kaydedilen satır kimlikleri.
- [x] Telefon yazma modu ve oynatıcıdan bağımsız senaryo önizlemesi.
- [x] Eski JSON, kart düzenlemesi, tekrar oynatma, canlı mod ve interaktif regresyonları.
- [x] PWA ve portable derleme, tarayıcı doğrulaması.
- [x] Pages yayını.

Doğrulama — 34 dosyada 488 test (%81,26 satır kapsamı), 320×640, 390×844, 844×390, 1280×900 Chromium. Gerçek yerel kayıt ve yenileme 390 px genişlikte doğrulandı. Fiziksel cihaz/klavye sonuçları henüz alınmadı.


## ROADMAP 7 hazırlığı

- [x] Faz 64 sonrasındaki kapsamı ve öncelikleri belirle.
- [x] Bağımlılıkları, kabul senaryolarını ve teknik riskleri yaz.
- [x] Faz sırasını ve belge bağlantılarını doğrula.

Kontrol sonucu — [ROADMAP 7](../ROADMAP7.md) içinde 65–75 sırası, 11 fazın ön koşulları, kabul örnekleri ve belge bağlantıları doğrulandı. Geliştirme görevleri açık.

## Durum çubuğu paleti

- [x] Açık ve koyu tema renklerini durum çubuğuna ve örneğe uygula.
- [x] Elle seçilen renkleri, sıfırlamayı ve tema geçişlerini doğrula.

Doğrulama: 482 test geçti. Chromium’da 320, 390 ve 1280 px genişlikte iki tema için önizleme, saat ve Wi-Fi renkleri doğrulandı.

## Telefon üst çubuğu

- [x] Sinyal, Wi-Fi ve pil ölçülerini tüm önizlemelerde eşle.
- [x] Otomatik kontrast ve elle yazı/simge rengi seçimini profil ve proje kayıtlarıyla doğrula.

Doğrulama: 481 test geçti. Chromium’da 320, 390 ve 1280 px genişliklerde simge ölçeği, otomatik kontrast ve özel renk kontrol edildi.

## Görsel düzenleyici ve sohbet akışı

- [x] Görünümde dokunarak seçim, gerçek senaryo örneği, sabit önizleme, tam sohbet ve geri alma.
- [x] Düzenleyicinin temasını ayır, profil, karşılaştırma, renk ve duvar kâğıdı araçlarını ekle.
- [x] Hız ve duvar kâğıdı seçimlerini düzelt, konuşma eylemlerini erişilebilir tut, sohbetlere ayrı senaryo bağla.
- [x] Eski kayıtlar, mobil/masaüstü tarayıcı, testler, kapsam, PWA ve taşınabilir sürümü doğrula.
- [x] Dal ve PR testleri sonrası Pages yayını ve canlı kontrol.

# Mobil Üretim UX Dönüşümü — Aktif Plan

### Yerel doğrulama

33 dosyada 480 test geçti. Satır kapsamı %78,93. PWA ve portable derlemeleri başarılı.
Chromium ile 320×600, 360×640, 390×844 ve 1280×900 boyutlarında tema, duvar kâğıdı, geri alma, pil, görünüm profilleri ve tam önizlemeden balon seçimi denendi. Fiziksel cihaz testi yapılmadı.
Yayın sonucu ve CI kayıtları ilgili PR ve GitHub Actions üzerinden takip edilir.

## 1 Ekim — Mesaj düzenleme penceresinde klavye

- [x] Mesaj modalını VisualViewport yüksekliği/offsetTop'una bağla; başlık ve Vazgeç/Sil/Kaydet sabit kalsın, yalnız form gövdesi kaydırılsın.
- [x] Odaktaki metin/saat/gönderen alanını kendi modal gövdesinde görünür tut; taslak, zoom, masaüstü ve diğer modalları koru.
- [x] VisualViewport-only resize/pan ile gerçek uygulamada metin + saat + üç eylemi doğrula; regresyonlar, tam test/PWA/portable build, main ve Pages yayını. Fiziksel cihaz kabulünü ayrı tut.

### Mesaj modalı klavye review

- Yalnız message-edit-overlay/modal mobil görünür alanı kullanır; başlık/footer küçülmez, form gövdesi kayar. Inputlar 16 px ve boyut animasyonu olmadan yerleşir. Metin kutusu dar görünür alana uyarlanır. Odak düzeltmesi yalnız modalın kendi scroller'ını kaydırır; küçük gövdede inset küçülür, sığmayan alan üstten sabitlenerek resize döngüsünde ileri/geri kaymaz.
- 5 modal viewport regresyonu; toplam viewport 16 test, tam paket 28 dosya / 452 test geçti. Coverage satır %76,28, viewport %100 satır. PWA/portable build başarılı.
- Gerçek index/app ile kontrollü VisualViewport: 390×844 içinde height420/top120 → modal132–528, eylemler467–511 (görünür alt540); saat odakta kendi scroller'ında görünür. 844×390 içinde height200 → başlık29–50, metin66–108, eylemler127–171. 360×640 içinde height420 → üç düğme347–391 ve44px yüksekliğinde. Klavye açıkken Vazgeç metni korudu, konsol hatası yok; 1280×900 masaüstü modalı block/auto olarak değişmedi.
- Test düzeneği modal odak ve pan desteği için genişletildi; test kontrolleri uygulama inert ağacının dışında. Yatayda klavye kapalıyken test çubuğu modal eylemlerini örtebilir; bu test düzeneği çakışması gerçek uygulama değildir, klavye açık alan ölçümü ve gerçek düğme kontrolüyle ayrıldı.
- Fiziksel OS klavyesi/kurulu uygulama kabulü kullanıcı tekrar testiyle açık; resize/pan düzeneği eşdeğer sayılmıyor.
- PR #75 branch/PR testleri başarılı; main `2c0e5d91b5744c922112b9d876bc14707a8e05e5`. Main Test `36917958252` ve Pages `36917958375` başarılı. Canlı HTML `index-CHfFOF5j.js` / `index-CF0q7TOw.css` ile son build'e eşleşiyor; yeni CSS HTTP 200 ve message-edit-overlay kuralı doğrulandı.

## 1 Ekim — Önizleme mesajını bilinçli düzenleme

- [x] Mesaj balonunda kısa dokunuş düzenleme açmasın; 500 ms basılı tutma açsın. Kaydırma, 10 px üstü hareket, bırakma/iptal ve çoklu dokunuş bekleyen işlemi iptal etsin; medya/bağlantı düğmelerine dokunma.
- [x] Mesaj düzenleme penceresine “Vazgeç” ekle; taslak hiçbir state/kayıt değişikliği yapmadan kapansın. Kaydet ve Sil davranışını koru; klavyeyle düzenleme erişimi sağla.
- [x] Jest ve vazgeç/kaydet/sil regresyonları, tam test/build ve mobil tarayıcı kontrolü; ayrı branch/commit, main ve Pages yayını.

### Basılı tutma review

- Normal click düzenleme tetiklemez; yalnız balonda 500 ms birincil pointer hold veya balonun Enter/Space eylemi açar. Kaydırma/hareket/bırakma/cancel/ikinci pointer/pencere odağı kaybı iptal eder; avatar, medya/link/düğmeler etkilenmez. Tekrar init ve disposer listener/timer temizliği yapar; kaybolan mesaj açılmaz.
- “Vazgeç” yalnız modalı kapatır; metin/saat/gönderen taslağı state'e yazılmaz. Hızlı iptalde gecikmeli autofocus da temizlenir. Kaydet/Sil işlemleri korunur. Balonlar klavye odağı ve erişilebilir düzenleme açıklaması taşır; mobil native callout balonda engellenir, linkte korunur.
- 13 mesaj editörü regresyonu geçti. İlk tam coverage turu 28 dosya / 446 test başarılı; ardından hızlı iptal autofocus düzeltmesi + ek test hedefli doğrulandı. Son kaynak CI'da tekrar tam testlenecek. PWA/portable build başarılı.
- Gerçek tarayıcı 390×844: kısa click sonrası modal sayısı 0; Enter ile açılan pencerede Vazgeç/Sil/Kaydet görünür. Metni değiştirip Vazgeç sonrası önizleme balonu aynı kaldı; konsol hatası yok. Fiziksel cihaz basılı tutma/OS callout kontrolü burada yapılmadı.
- Son kaynak branch/PR ve main Node 20/22 tam testleri başarılı. PR #74; main `897729cf4d177441906cdfc5e56533eda3abfc30`, Test `36915634989`, Pages `36915635015` başarılı. Canlı HTML `index-CUS3mdRL.js` / `index-CAQkXhbi.css` ile son build'e eşleşiyor; yeni JS HTTP 200 ve erişilebilir editör kodu doğrulandı.

## 1 Ekim — Cihaz görselleri: telefon mesaj alanı ve kayıt görünümü

- [x] Mobil çalışma yerleşimini VisualViewport yüksekliği ve offsetTop'una tek kökten bağla; sabit çubukların ayrı koordinatlarla kaymasını önle.
- [x] Klavye/telefon alanı odaktayken uygulama çubuklarını geçici gizle; sohbet başlığı, mesaj alanı ve gönderme hedefi görünür olsun. Düzenleme formu, kayıt ve zoom davranışını koru.
- [x] Klavye kapanışı, pan/resize, dar/yatay ekran ve temiz kayıt için regresyon testleri ve tarayıcı geometri kontrolü; fiziksel cihaz kabulünü açık bırak.
- [x] Tam test/PWA/portable build, ayrı branch/commit ve main üzerinden Pages yayını.

### Telefon klavyesi review

- Mobil body'nin VisualViewport ölçülerine uyması için eski min-height:100vh kaldırıldı; üst/alt çalışma çubukları aynı köke bağlandı. Temiz kayıt yüzeyi de kökün yüksekliğini kullanır. Mesaj satırı küçülmez, yalnız sohbet gövdesi daralır. Canlı input en az 16 px; sohbet balonlarının kullanıcı ayarı değişmez.
- Klavye yüksekliğinden offsetTop çıkarılmaz: pan klavye kapanışı değildir. Telefon mesajı odakta + klavye açıkken çalışma çubukları gizlenir; Gönder'e geçişte zıplamaz; kapanış/editör/masaüstü/zoom durumunda geri yüklenir.
- 11 viewport testi; tam paket 27 dosya / 434 test başarılı. Coverage satır %75,25; viewport %100 satır. PWA ve portable build başarılı.
- Vite-only tests/fixtures/phone-keyboard.html gerçek index/app/CSS ile VisualViewport-only resize/pan sağlar (layout viewport değişmez). Tarayıcı: 390×844 içinde height420/top120 → başlık148–209, mesaj474–540; kayıt görünümünde height420/top0 → mesaj354–420, çalışma çubukları gizli. 844×390 içinde height200 → başlık28–89, mesaj134–200; dar 360×640 → çubuklar0–86 ve582–640. Kapanışta kök ve çubuklar geri döner.
- Bu düzenek gerçek OS klavyesi veya ana ekrana kurulu fiziksel cihaz değildir; cihaz kabulü kullanıcı tekrar testiyle açık kalır. Üretim build girişine test düzeneği eklenmez.
- PR #73 branch/PR testleri başarılı; main `7a270bb65f55db854559edc579c2b11fa732d8a5`. Main Test `36914016733` ve Pages `36914016604` başarılı. Canlı HTML yeni `index-Ds9Lkff8.js` / `index-C7cSokMX.css` paketlerini sunuyor.

## 1 Ekim — Kurulu mobil uygulama: klavye ve geçiş temposu

- [x] Kullanıcının açıklaması: Konuşma bölümündeki mesaj ekleme formu. VisualViewport yüksekliği/konumu ve odaktaki alan + eylem satırının görünürlüğünü bu yüzeyde düzelt; zoom, masaüstü ve kayıt yerleşimini koru.
- [x] Düzenleme formunun klavye açılırken görünür/erişilebilir kalmasını test et; klavye kapanınca yerleşimi geri yükle.
- [x] Ekran geçişini 240→300 ms, sekme geçişini 160→200 ms yavaşlat; dokunma geri bildirimi 100 ms kalacak.
- [x] Hedefli ve tam testler, PWA/portable build; gerçek tarayıcı kontrolü ve fiziksel cihaz doğrulama sınırını açıkça belirt.
- [x] Ayrı branch/commit, main birleştirmesi ve Pages yayını.

### Klavye düzeltmesi review

- Eski leading-only throttle son klavye resize olayını atlayabiliyordu. Yeni rAF eşlemesi son boyutu ve offsetTop'u uygular; yalnız editörün kendi scroll alanını odaktaki kontrol için kaydırır, eylem satırı ve alt padding'i ayırır. Pinch zoom klavye olarak yorumlanmaz; listener ve bekleyen frame temizliği tekildir.
- Mesaj kutusu dar görünür alana sığar, metin/odak korunur. Genel transition:all'ın yükseklik animasyonu ölçümü bozduğu canlı tarayıcıda bulundu ve form alanlarında border-color/box-shadow geçişiyle sınırlandı. Masaüstü, telefon balonları ve kayıt görünümü değişmedi.
- 7 yeni viewport testi; tam paket 27 dosya / 430 test, coverage satır %75,22 (viewport modülü %100 satır). İlk yüksek paralellik turunda eski görev-ayarları testi 5 s zaman aşımına girdi; kaynak/test timeout'u değiştirmeden maxWorkers=2 tam turu geçti. PWA ve portable build başarılı.
- Tarayıcıda görünür alan 390×844→390×480 ve 844×200: mesaj alanı eylemlerin üstünde, eylemler ekran içinde; taslak ekran görüntüsünde korunuyor, yeniden açılış formu açık tutuyor, konsol hatası yok. Gerçek OS klavyesi/fiziksel cihaz burada denenmedi; viewport daraltması bu kabul maddesinin yerine geçmez.
- PR #72 branch/PR testleri başarılı; main `7f195e310555b3f66377d10aa23ec57beff4362a`. Main Test `36909641465` ve Pages `36909641395` başarılı. Canlı HTML'nin `index-5EgLkcrn.js` / `index-DUsOENHL.css` paketleri yerel PWA build'iyle eşleşti.

## 1 Ekim — Mobil hareket ve geçişler

- [x] Ortak süre/eğri modeli: kısa dokunma geri bildirimi, yönlü ekran açılışı ve geri dönüş; yalnız transform/opacity animasyonu.
- [x] Mobil düzenleyicinin kapanışında içeriği animasyon sonuna kadar koru; hızlı yeniden açma, tarayıcı geri ve zorunlu önizlemeye dönüşte eski işlem yeni ekranı kapatmasın.
- [x] Telefon ana ekran/sohbet ve sekme geçişlerini aynı hareket diliyle tamamla; masaüstü davranışı ve mevcut veri korunacak.
- [x] Hareket azaltma, kayıt görünümü, taslak/kaydırma ve odak/arka plan kilidi için regresyon testleri.
- [x] Gerçek tarayıcıda mobil boyutlar, hızlı aç/kapat, geri dönüş ve kayıt görünümü; tam test ve PWA/portable build.
- [x] Testleri geçen değişikliği main'e birleştirip Pages yayınını doğrula; doğrulama sınırlarını review'e yaz.

### 1 Ekim review

- Tam ekran düzenleyiciler yatay 240 ms açılır/geri döner; telefon sohbeti 240 ms, sekmeler 160 ms giriş hareketi kullanır. Mobil çalışma kontrolleri 100 ms basılma geri bildirimi verir. Yalnız transform/opacity değişir, form/scroll DOM'u kopyalanmaz.
- Kapanışta portal ve odak kilidi bitişe kadar korunur; yeni geçiş eski animasyonu iptal eder. Geciken history.back olayı yeni paneli kapatamaz; history dinleyicisi tekil bağlanır.
- Reduced-motion ve WAAPI desteklenmeyen durumda eşzamanlı tamamlanma; PNG/kayıt başlangıcında efektin temizlenmesi test edildi. Mevcut kayıt görünümü çalışma çubuklarını gizlemeye devam eder.
- 26 dosya / 423 test, tam coverage (satır %74,90; yeni hareket yardımcı modülü %100 satır), PWA ve portable build geçti.
- Canlı tarayıcı: 360×640, 390×844, 844×390; yatay taşma yok, panel sınırları viewport ile eşit. Kapanış sırasında transform ve portal varlığı, taslakla yeniden açma, Escape/tarayıcı geri, sekme/sohbet ve temiz tam ekran doğrulandı. Konsolda uygulama hatası yok. Fiziksel cihaz kare hızı, gerçek yazılım klavyesi ve OS ekran kaydı bu turda doğrulanmadı.
- Yayın: PR #71 branch ve PR testleri başarılı, main `51480e22ec3f7a82ca6b8d095367f7760f335718` üzerinden birleşti. Pages koşusu `36904033536` başarılı; canlı HTML yeni `index-l9a1vsWT.js` / `index-BarADETj.css` paketleriyle yerel PWA build'ini eşleştirdi.

## 30 Eylül — Kullanıcı incelemesi sonrası UX düzeltmeleri

- [x] Kayıt/tam ekran görünümünde tüm uygulama çubuklarını gizle; tam ekran çıkışını güvenilir yap.
- [x] Konuşma çalışma kartlarını küçült; mesaj balonlarının ayarlarını değiştirme.
- [x] Açık tema başlık/menü kontrastını ve tablet önizleme yerleşimini düzelt.
- [x] Önizlemede oynatma kontrolünü erişilebilir tut; kayıt görünümüne dahil etme.
- [x] Gerçek tarayıcıda kayıt görünümü, kartlar, tema ve ara genişlik; ilgili testler/build doğrulaması.
- [x] Düzeltmeleri commit/push/main/Pages üzerinden yayınla ve sonucu kaydet. PR #70 main'e birleştirildi (`4f9d8ac`); main test koşusu `36775260603` ve Pages koşusu `36775260661` başarılı. Canlı JS/CSS dosyaları HTTP 200 ile doğrulandı.

### 30 Eylül review

- Kısa çalışma kartları canlı ölçümde 188,5 px yerine 68 px; uzun metinler doğal biçimde uzar. Metin sola hizalı; düzenleme ana hedef, diğer işlemler 44 px menüde. Kullanıcının telefon mesaj balonu ayarları değişmedi.
- Temiz kayıt görünümünde 360×640, 390×844 ve 844×390 telefon sınırları viewport ile eşit; Proje/Çıktı/Yardım, bölüm çubukları, kayıt durumu ve oynatma kontrolleri gizli. Durum çubuğuna çift dokunma düzenlemeye döndürdü. Native API desteklenmediğinde CSS fallback tarayıcıda doğrulandı; gerçek cihaz OS ekran kaydı ayrıca açık kabul maddesidir.
- 900×700 tablette önizleme 86–596 px içinde; eski 757 px başlangıcı giderildi. 1280×900 masaüstünde panel ve telefon yan yana.
- Açık tema başlık rengi #111b21, menü #52636d; önizlemede Duraklat/Devam Et erişimi canlı tarayıcıda doğrulandı.
- Tam paket 24 dosya/409 test ve PWA/portable build geçti. Son kart yerleşimiyle 67 ilgili test ve ardından tam 409 test tekrar geçti; CI'nin yakaladığı eski “1. satır” metin beklentisi fiziksel satır numarası ve erişilebilir düzenleme adı denetimine güncellendi. Yeni kayıt denetleyicisinde native giriş/çıkış, reddedilen API ve bekleyen istek iptali test edildi.

## Faz 60–64 — Onaylanan mobil kullanım kolaylığı planı

- [x] Faz 60: Ortak gezinme modeli, dış çalışma çubukları, taslak/kaydırma koruma; 29 hedefli test geçti. Ayrı commit ve main birleştirmesi.
- [x] Faz 61: Tek player.script kaynağı, 16 tür/kartlar, geri al/yinele, oynatma ve yanlış sohbet koruması; 365 test geçti, ayrı branch/commit.
- [x] Faz 62: Görev odaklı ayarlar, yerel Gelişmiş alanları, değer özetleri ve canlı örnek; 51 ilgili test geçti, ayrı branch/commit.
- [x] Faz 63: Gerçek kayıt durumları, proje/çıktı ayrımı, tercih geçişi ve kısa yardım; 375 test geçti, ayrı branch/commit.
- [ ] Faz 64: Tam test/ilgili coverage/PWA/portable; gerçek tarayıcı görevleri ve viewport matrisi; main üzerinden Pages doğrulaması.

### Kabul kapısı

Tarayıcı doğrulaması testlerle ikame edilmeyecek. Engellenen cihaz/klavye/erişilebilirlik maddeleri açık bırakılacak; tamamlanmış gibi raporlanmayacak. Eski dosyalar, sahneler ve sohbet hedefleri korunacak.

### Faz 64 — Doğrulama ve review (2026-09-17)

- [x] Gerçek index + app açılışı, kartlar varsayılanı, depolama hatası/yeniden deneme, sohbet hedefi, yazıyor sırasında duraklatma ve eski JSON dosyasını açıp oynatma entegrasyon testleri.
- [x] Tam coverage: 23 dosya / 397 test; satır %73,83, dal %58,11. UI ve kart editörü kapsamdan çıkarılmıyor. Son CSS katman regresyon testi ayrıca eklendi.
- [x] PWA ve portable üretim build'leri.
- [x] Gerçek tarayıcı: Ayşe Test/Bora Test iki mesajı oluşturma ve oynatma; açık tema ve saat değiştirme; adlandırılmış projeyi kaydedip yeniden açma (16 Eylül).
- [x] Gerçek tarayıcı: 360×640, 390×844, 844×390 ve 1440×900 viewport; yatay sayfa taşması yok. Yatay ekranda formun son eylemleri klavyeyle erişilebilir. Paneli kapatıp açınca mesaj taslağı korundu.
- [x] Gerçek tarayıcı: PNG önizlemesi 720×1040 üretildi, çalışma çubukları ve kayıt bildirimi görsele girmedi. Konsolda uygulama hatası görülmedi.
- [x] Canlı kontrolde bulunan telefon saat/pil katmanı taşması isolation ile düzeltildi; açık tema çalışma çubuğu ve canlı örnek metin kontrastı düzeltildi.
- [x] Çok katmanlı modal inert/odak yönetimi ve localhost service worker geliştirme önbelleği düzeltildi; codex/* branch'leri CI kapsamına alındı.
- [x] GitHub testleri ve birleşmiş main commit'inden Pages yayını: PR #69, main `007d16cc783ac25f4b38f3bb88e2e829802385d7`; Test koşusu `35269578431` ve Pages koşusu `35269578497` başarılı (17 Eylül). Beş faz branch'i GitHub'a gönderildi, yerel main eşitlendi.
- [ ] Fiziksel iOS/Android cihaz ve gerçek yazılım klavyesi açıkken son eyleme erişim. Viewport testi fiziksel cihaz testi değildir.
- [ ] Gerçek ekran okuyucu ve tarayıcıda %200 yakınlaştırma. ARIA/klavye testleri bunların yerine sayılmadı.
- [ ] PNG indirme dosyasının tamamlanması: görsel üretildi, İndir eylemi çalıştırıldı ancak bağlı tarayıcı download olayı zaman aşımına uğradı; diske teslim doğrulanmadı. Paylaşım/pano platform izinleri ayrıca denenmeli.

Faz 64 bu açık kabul maddeleri nedeniyle bütünüyle tamamlandı sayılmayacak. Doğrulanmış uygulama değişiklikleri yayınlanabilir; yukarıdaki sınırlar yayın özetinde korunacak.

## Faz 55 Uygulama Planı

- [x] Tek öğeli mobil menü gruplarını kompaktlaştır; `Diğer` grubunu `Proje` yap
- [x] JSON ve ekran görüntüsü eylemlerini gerçek sonuçlarıyla adlandır
- [x] Oynat/Duraklat kontrollerini player state ile senkron ve erişilebilir yap
- [x] Ayarlar/Hazırla/Senaryo overlay header aksiyonlarını bağlama göre sınırla
- [x] Dekoratif sheet handle'ını kaldır ve kaydırılabilir içerik için alt fade ekle
- [x] Hedefli testler, tam test, build ve mobil tarayıcı smoke kontrolünü tamamla

## Faz 55 Review

- Tek öğeli grup başlıkları görsel olarak gizlenerek menü kısaltıldı; semantik grup etiketleri korundu.
- `Proje`, `Dışa Aktar`, `İçe Aktar` ve ekran görüntüsü sonuç metinleri gerçek işlevlerle eşleştirildi.
- Oynat/Duraklat disabled durumu player timer/paused state ile senkronlandı ve menü her açılışta tazeleniyor.
- Ayarlar header'ında playback kaldırıldı; Hazırla yalnız oynat, Senaryo oynat+sıfırla gösteriyor.
- Dekoratif drag handle kaldırıldı; kaydırılabilir menüde yalnız içerik devam ediyorsa alt fade oluşuyor.
- Doğrulama: 12 test dosyası, 279 test ve PWA build geçti; 390×844 canlı smoke kontrolünde menü metinleri, disabled state, Ayarlar bağlamı ve konsol doğrulandı.

## Faz 54 Uygulama Planı

- [x] Overlay dialog/ARIA sözleşmesini ve anlamlı ilk odağı tamamla
- [x] Focus trap, arka plan inert ve tetikleyiciye odak dönüşünü uygula
- [x] Escape, backdrop, geri düğmesi ve history back akışını tek kapatma yolunda birleştir
- [x] Panel taşıma snapshot/restore ve art arda açılışları idempotent yap
- [x] Hedefli test, tam test, build ve diff kontrolünü geçir
- [x] Commit/push/PR/merge sonrası GitHub Pages canlı smoke kontrolünü tamamla

## Faz 54 Review

- Overlay artık etiketli modal dialog; ilk odak geri düğmesinde, arka plan inert ve Tab odağı yüzey içinde kalıyor.
- Escape, backdrop, header geri düğmesi ve browser back aynı idempotent kapatma hattını kullanıyor.
- Panel parent/sibling, inline style, ARIA, aktif sınıf ve scroll durumu snapshot ile geri yükleniyor.
- Manuel kapanış kendi history kaydını temizliyor; popstate kapanışı ikinci kez history hareketi üretmiyor.
- Doğrulama: 12 test dosyası, 276 test ve PWA build geçti; 390×844 tarayıcı smoke kontrolünde odak dönüşü, inert, yatay overflow ve panel restore doğrulandı.

> Tarih: 2026-08-04 · Kaynak: `ROADMAP6.md` · Faz 53 tamamlandı.

## Dalga 1 — Doğruluk ve hızlı kazanım

- [x] Faz 53 — Baseline, mobil geometri ve safe-area
- [x] Faz 54 — Overlay, focus, history ve surface güvenilirliği
- [x] Faz 55 — Mobil menü ve bağlamsal aksiyonlar
- [ ] Dalga 1 kullanıcı değerlendirmesi: yeni 1.png–3.png karşılıklarını karşılaştır

## Dalga 2 — Görev akışları

- [x] Faz 56 — Hazırla ve kişi yönetimi akışı
  - [x] Mobilde Grup Bilgileri, Kişi Ekle, Kişi Listesi ve Mesaj Akışı bölümlerinden yalnız birini açık tut
  - [x] Boş/dolu kişi listesine göre doğru başlangıç bölümünü aç
  - [x] Yeni kişi ve mevcut kişi düzenleme aksiyonlarını bağlama göre sadeleştir
  - [x] Kişi kartlarından avatar URL gürültüsünü kaldır; düzenleme ve mesaj ekleme hedeflerini erişilebilir yap
  - [x] Kişi sayacı ve yüksek kişi sayısında arama/filtre ekle
  - [x] Mesaj ekleme sonrası Mesaj Akışı bölümüne görünür geri bildirim sağla
  - [x] Hedefli test, tam test/build ve mobil geometri sözleşmelerini tamamla
- [x] Faz 57 — Ayarlar bilgi mimarisi
  - [x] Ayarları Görünüm, Mesaj Davranışı, Proje ve Veri, Yardım kategorilerine ayır
  - [x] Temayı ilk viewporta taşı; Dark/Light metinlerini Koyu/Açık yap
  - [x] Mobil ayarlarda aynı anda yalnız bir akordeonu açık tut
  - [x] Tema seçim durumunu ARIA ile, form kontrollerini programatik etiketlerle ifade et
  - [x] Onboarding hedeflerini tamamlandı/bekliyor durum listesine dönüştür
  - [x] Otomatik uygulama ve kaydetme davranışını görünür biçimde açıkla
  - [x] Tema, mesaj saati ve rehber bulma görevlerini hedefli testlerle doğrula
  - [x] Tam test/build ve mobil geometri sözleşmelerini tamamla
- [x] Faz 58 — Mobil Senaryo Editörü görev akışı
  - [x] Senaryoyu mobilde mesaj kartları olarak göster; uzun akışlarda eylemleri erişilebilir tut
  - [x] Kişi seçerek mesaj ekleme ve satır üzerinde düzenleme/silme akışı ekle
  - [x] Silmeyi geri alınabilir yap; sıralama tutamaçlarını yalnız sıralama modunda göster
  - [x] Hata özetinden sorunlu satıra odaklanmayı ve oynatma durumunun canlı duyurusunu ekle
  - [x] İç sekme, hazırlanmış mesaj ve script biçimi uyumluluğunu hedefli testlerle doğrula
  - [x] Faz 58 hedefli test, tam test ve PWA build kapısını geç
- [ ] Dalga 2 kullanıcı değerlendirmesi: görev adımı ve kullanılabilirlik kontrolü

## Dalga 3 — Sağlamlaştırma

- [x] Faz 59 — Surface konsolidasyonu, görsel cila ve release
  - [x] SurfaceManager ile backdrop, focus, inert, Escape, scroll lock ve history sahipliğini merkezileştir
  - [x] Mobil overlay ve kalan yüzeyleri ortak lifecycle sözleşmesine taşı
  - [x] Responsive katmanlar, odak halkaları, kontrast ve reduced-motion cilasını tamamla
  - [x] Tekrarlı aç/kapat akışlarını ve stale-state risklerini hedefli testlerle doğrula
- [x] Full test, coverage, PWA/portable build ve üç viewport sözleşme kanıt paketi

## Uygulama kararı

- Sonraki uygulanacak kapsam: planlanan Faz 53–59 tamamlandı
- Her faz ayrı branch/commit
- Faz kapısı geçmeden sonraki faza ilerleme
- Ayrı mobil renderer: yalnız Faz 56–58 sonunda gerekirse

## Faz 59 Review

- Yeni `SurfaceManager` tüm yüzeyler için LIFO stack, tek üst yüzey Escape/Tab yönetimi, backdrop sahipliği, focus dönüşü, arka plan `inert`, body scroll lock ve history sözleşmesini merkezileştirdi.
- Mobil menü/action sheet, tam mobil overlay, telefon içerik editörü, generic modal ve onboarding mevcut dış API'leri korunarak ortak yaşam döngüsüne taşındı.
- Yeni `PanelPortal`, taşınan panelin anchor, parent, tam style/ARIA/class ve scroll durumunu idempotent biçimde geri yüklüyor; paneli `body` altına atan eski fallback kaldırıldı.
- Z-index sayıları semantik tokenlara toplandı; accordion açık durumundaki gereksiz yeşil ağırlık azaltıldı, Sen rozeti kontrast/boyut kazandı ve telefon editörü kapatma hedefi 44 px oldu.
- Forced colors, belirgin odak halkaları, reduced-motion yüzey kapsamı, `dvh` modal sınırı ve sarılabilir eylem satırları eklendi.
- Doğrulama: hedefli yüzey/adaptör paketi 6 dosya/61 test; tam paket 16 dosya/300 test geçti. Coverage `%60,47` statement / `%62,42` line; PWA ve portable üretim buildleri başarılı. `360×640`, `390×844`, `844×390` davranışları mevcut responsive/landscape, scroll, sticky eylem ve safe-area sözleşme testleriyle korundu; localhost tarayıcı politikası nedeniyle canlı viewport turu tekrarlanmadı.

## Faz 58 Review

- `#scriptBox` ve `state.player.script` tek doğruluk kaynağı kalırken mobil overlay'e mesaj kartlarından oluşan görev odaklı akış eklendi; script biçimi ve masaüstü editörü değişmedi.
- Kişi seçerek mesaj ekleme, normal mesajı satır üzerinde düzenleme, komutu ham metinde açma ve düşük ağırlıklı silme eylemleri tamamlandı.
- Silme mevcut history snapshot altyapısıyla geri alınabiliyor; sıralama eylemleri yalnız ayrı Sırala modunda görünerek klavye ve dokunmatik kullanım için Yukarı/Aşağı hedefleri sunuyor.
- Parser hata/uyarıları kartlarda metinsel etiket ve açıklamayla gösteriliyor; doğrulama özetindeki eylem hatalı fiziksel satırı seçip editöre odaklıyor.
- Oynatmaya hazır, oynatılıyor ve duraklatıldı durumları mobil senaryo içinde canlı bölgede duyuruluyor; Hazırla'dan aktarılan mesajlar aynı anda kartlara yansıyor.
- Doğrulama: Faz 58 hedefli parser/player/interactive paketi 94 test, tam pakette 13 dosya/294 test ve PWA build geçti. Mobil geometri sticky CTA ve overlay görünürlük sözleşmeleriyle test edildi.

## Faz 57 Review

- Ayarlar teknik DOM sırasından çıkarılıp Görünüm, Mesaj Davranışı, Proje ve Veri, Yardım olarak dört kullanıcı odaklı kategoriye ayrıldı.
- Tema ilk sıraya taşındı; Koyu/Açık seçenekleri `aria-pressed` ile seçimi duyuruyor. Tik durumu da erişilebilir seçim state’i kazandı.
- Mobil ayarlarda yalnız bir akordeon açık kalıyor; yeniden açıldığında son tekil bölüm korunuyor, belirsiz durumda Tema varsayılan oluyor.
- Tüm ayar form kontrollerinin label bağlantıları tamamlandı; anında uygulama ve otomatik kaydetme davranışı görünür notla açıklandı.
- Başlangıç hedefleri buton benzeri chip görünümünden Bekliyor/Tamamlandı durum listesine çevrildi ve değişimler canlı bölgeyle duyuruluyor.
- Sahneler ve Kullanım Özeti Görünüm’den ayrılıp Proje ve Veri altında toplandı; mevcut ID, state, import ve Basit/Pro sözleşmeleri korundu.
- Doğrulama: Faz 57 hedefli 32 test, tam pakette 12 dosya/286 test ve PWA build geçti. Bilinen localhost tarayıcı politikası nedeniyle canlı viewport yeniden denenmedi; mobil sıra, tek-açık davranışı, görev derinliği ve erişilebilirlik DOM/CSS sözleşmeleriyle doğrulandı.

## Faz 56 Review

- Mobil Hazırla yüzeyinde dört ana görev bölümü artık birbirini dışlıyor; kişi varsa Kişi Listesi, yoksa Kişi Ekle açılıyor.
- Kişi kartları avatar URL metninden arındırıldı; büyük, klavye ile erişilebilir düzenleme hedefi ve açık “Mesaj Ekle” eylemi kazandı.
- Yeni/düzenleme formu bağlama göre başlık ve aksiyon değiştiriyor; silme yalnız düzenlemede, avatar kaldırma yalnız avatar varken gösteriliyor ve mevcut avatar kaldırma geri alınabiliyor.
- Liste başlığında kişi sayısı var; arama 10 ve üzeri kişide görünür olup 20 kişilik durumda veriyi değiştirmeden filtreliyor.
- Inline oluşturucudaki alanlar programatik etiketlendi; “Akışa Ekle” sonrasında Mesaj Akışı açılıyor ve odağı alıyor.
- Doğrulama: Faz 56 hedefli 30 test, tam pakette 12 dosya/284 test ve PWA build geçti. Yerel URL, uygulama tarayıcısının güvenlik politikasıyla engellendiği için canlı viewport turu çalıştırılamadı; 320–390 px kuralları responsive CSS ve DOM sözleşmeleriyle korundu.

## Faz 53 Review

- Overlay üst sınırı ayarlanabilir status bar yüksekliği ve safe-area ile senkronlandı.
- Overlay body alt safe-area padding'i aldı; header, oynatma ve menü kapatma hedefleri 44px oldu.
- Kompakt landscape telefon görünümü `900×500` sınırına kadar mobil sözleşmede tutuldu.
- Mobilde masaüstünden kalan `500px` telefon minimum yüksekliği kaldırıldı.
- Test: 11 dosya, 274 test geçti.
- Build: PWA üretim build'i geçti.
- Browser: `360×640`, `390×844`, `844×390`; clipping ve yatay overflow yok, status bar 0–28px ve overlay 28px'den başlıyor.

---

## Arşiv — Önceki tamamlanan görev

# Telefon Home Shell — Düzeltmeler, Eksik Akışlar & Türkçe Sweep

> Tarih: 2026-06-09 · Branch: codex/final-polish · AGENTS.md kapsam dışı · toast yok.

## Faz 1 — Hızlı/düşük risk ✅
- [x] A1. Placeholder → "Ara".
- [x] B1. Kamera/arama `[hidden]` CSS fix — kamera artık yalnız Sohbetler'de (canlı doğrulandı).
- [x] F. Türkçe sweep (app-shell.js, state.js, home-editors.js, index.html) + 12 test assertion'ı.
- [x] D. Alt-nav aktif pill (yumuşak yeşil, ~58×30, animasyonlu).
- [x] B3. `updates` ikonu segmentli halka + dolu merkez (WhatsApp status) + test.
- [x] C2. Shortcut ikon optik dengeleme (phone ↑, keypad ↓, star ↑).
- 269 test geçti, build OK, canlı 4 sekme doğrulandı.

## Faz 2 — Akışlar ✅
- [x] A2. Sohbet sil — `state.removeConversation` + uzun-bas/sağ-tık+onay (suppressChatOpen). 3 yeni state testi. Canlı: sağ-tıkla silindi.
- [x] C3. Arama avatar — `calls.items.avatarUrl/avatarDataUrl` + `resolveAvatarForName` (sohbet/kişi eşleşmesi). Editöre `avatar` alanı. Canlı: URL + otomatik eşleme foto gösteriyor.
- [x] B2. Durum tam ekle/sil + foto — editor `list` (tekrarlı satır) + `avatar` alan tipi; `phoneShellContent` normalizasyonu değişken-uzunluk + foto/avatar koruyacak şekilde yeniden yazıldı; render limiti 2→8. Test: 3. durum ekleme + persist.

## Doğrulama ✅
- [x] node --check OK · 272 test geçti · vite build OK · canlı 4 sekme + akışlar doğrulandı.

---
## Review

**Faz 1:** Türkçe sweep (app-shell/state/home-editors/index.html), kök kamera bug'ı
(`.phone-home-icon-btn[hidden]` override), alt-nav pill WhatsApp tonunda, `updates`
ikonu segmentli halka, shortcut optik dengeleme, placeholder. 12 test assertion'ı güncellendi.

**Faz 2:** Sohbet silme jesti, arama avatar + kişiye/sohbete otomatik eşleme, durum
ekle/sil+foto akışı (yeni `list`/`avatar` editor alan tipleri, kalıcı). State
normalizasyonu değişken-uzunluk listeleri ve foto/avatar verisini export/import'ta korur.

**Doğrulama:** 272/272 test, build OK, canlı tarayıcıda tüm akışlar teyit edildi
(sağ-tık sil, URL+otomatik avatar, kamera sekme-bazlı, Türkçe metinler). `AGENTS.md` dokunulmadı.
