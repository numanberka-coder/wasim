# WASim · Sohbetten yayına

**21 Aralık 2026 · Önerilen yol haritası · Faz 65–75**

İlk hedef, Felsefe Grubu’nda üç farklı kişi adına mesaj yazıp bir cevabı düzeltebilmek ve konuşmayı aynı sırayla yeniden oynatmak. Kullanıcı bu sırada sohbeti terk etmek zorunda kalmamalı.

Başlangıç noktası [Faz 64 sonrası çalışma kaydı](tasks/todo.md). Aşağıdaki kutular geliştirme kapsamını gösteriyor. Faz 65 uygulandı; kalan fazların geliştirme görevleri açık.

## Teslim sırası

| Teslim | Fazlar | Kullanıcı ne yapabilir? |
|---|---|---|
| 1 · Sohbetten yaz | 65–67 | Konuşmacı seçer, yazar, düzeltir ve yeniden oynatır. |
| 2 · Görsel paylaş | 68 | Uzun konuşmayı tek görsele veya kaydırmalı gönderiye dönüştürür. |
| 3 · Zamanla ve kaydet | 69–71 | İstediği ana gider, ritmi düzenler ve video alır. |
| 4 · Görünümü kişiselleştir | 72–73 | Cihaz profili seçer veya örnek görüntüden profil çıkarır. |
| 5 · Tekrarlı işleri azalt | 74–75 | Diyaloğu toplu aktarır, kişilere farklı konuşma ritimleri verir. |

**Bağımlılıklar.** 65 → 66 → 67 ilk teslimi oluşturur. 68 ve 69, 67’den sonra ayrı ilerleyebilir. 70 için 69, 71 için 68 ve 70 gerekir. 72 → 73 cihaz çalışmalarını kapsar. 74 için 66 yeterlidir. 75 için 70 gerekir. Video tarayıcı desteğine takılırsa 72 ve 74 beklemez.

## Teslim 1 · Sohbetten yaz

### Faz 65 — Senaryo ile canlı denemeyi ayır

**Ön koşul** — Mevcut projelerden bir test kümesi. **Efor** — Büyük.

- [x] Normal senaryoda telefonun mesaj kutusundan gönderilen metni kart düzenleyicinin kullandığı aynı işlemle etkin sohbetin senaryosuna ekle. Önizlemedeki balonu bu kayıttan üret.
- [x] Canlı denemeyi açıkça seçilebilir tut. İnteraktif yanıtlar ve oynatıcıdan gelen olaylar senaryoya tekrar yazılmasın.
- [x] Mesajları düzenleme ve sıralama boyunca tanıyacak sabit kimlikler kullan. Mevcut metin söz dizimini, özel komutları ve eski JSON projelerini koru.

**Kabul** — A sohbetinde yazılan üç mesaj B’ye taşmaz. Kaydet, yeniden aç ve iki kez oynat. Senaryoda tam üç yeni satır kalır. Canlı denemede yazılan dördüncü mesaj senaryoya eklenmez.

**Doğrulama** — 488 test, PWA ve taşınabilir derleme geçti. Dört tarayıcı görünümünde gönderme, canlı deneme ve yeniden yükleme kontrol edildi. Fiziksel cihaz doğrulaması ayrıca yapılabilir.

### Faz 66 — Sohbet ekranında konuşmacı seç ve düzenle

**Ön koşul** — 65. **Efor** — Orta.

- [x] Mesaj kutusunun üstüne son kullanılan kişileri yerleştir. Aktif konuşmacıyı ad ve seçim işaretiyle göster. Kalabalık gruplarda isimle arama sun.
- [x] Mevcut basılı tutma menüsünden metni, göndereni ve saati değiştir. Yanıt ve emoji tepkisini hedef mesaja bağla. Klavye ve menüyle aynı işlemleri erişilebilir kıl.
- [x] Düzenleme, silme ve sıralamayı geri alma geçmişine bağla. Yanıtın hedefi silinirse kullanıcıya sonucu göster.

**Kabul** — Aristoteles, Nietzsche ve Kant adına sırayla yaz. Kant’ın yanıtını Nietzsche’ye bağla. Araya mesaj ekleyip geri al. Yanıt ve tepki hâlâ doğru mesajı göstermeli. Yeni bir mesaj eklerken klavye kapanmamalı.

### Faz 67 — Mobil ekranı sadeleştir

**Ön koşul** — 66. **Efor** — Orta.

- [x] Çalışma çubuğunu daralt. Proje ve çıktı eylemlerini erişilebilir tut. Simülasyondaki sekmelerle düzenleyicinin araçlarını görsel olarak ayır.
- [x] Yinelenen “Oynatmaya hazır” bilgisini kaldır. Akıştaki bekleme, yazıyor ve katılma olaylarını daha dar satırlarda göster. Sürüklemeye alternatif sıralama düğmelerini koru.
- [x] İlk kullanım yardımını güncel düğme adlarına uyarla. Önizleme ve kayıt sırasında konuşmacı şeridini gizle.

**Kabul** — 390 × 844 ekranda mevcut Felsefe Grubu örneğinin ilk yedi olayı kaydırmadan okunabilsin. 320 px genişlikte ve yatay ekranda yazarken etkin kişi, mesaj alanı ve gönder düğmesi erişilebilir kalsın.

## Teslim 2 · Görsel paylaş

### Faz 68 — Uzun PNG ve seri görseller

**Ön koşul** — 67. **Efor** — Büyük.

- [x] “Çıktı Al” içinde mevcut ekran, tüm konuşma ve seçili mesaj aralığı seçeneklerini sun. Uzun PNG, 9:16 ve 4:5 ekle.
- [x] Sayfa sonlarını balon sınırlarına göre belirle. Tek balon sayfadan uzunsa devam işaretli bölme veya uzun PNG seçeneği sun. Önizlemede sayfa sayısını göster.
- [x] Görselleri parça parça üret. Cihazın tek görsel sınırı aşılırsa numaralı seri öner. Düşük bellek, yüklenmeyen medya ve iptal durumlarında projeyi koru.

**Kabul** — 100 mesajlık örneği iki oranda dışa aktar. Mesajlar ve tepkiler doğru sırada, eksiksiz ve tekrarsız olsun. Düzenleme araçları görünmesin. Çıktı sonrası sohbetin kaydırma konumu değişmesin.

## Teslim 3 · Zamanla ve kaydet

### Faz 69 — Tekrarlanabilir oynatma ve video deneyi

**Ön koşul** — 67. **Efor** — Büyük.

- [x] Mevcut ayrıştırıcının ürettiği gönderim, yazıyor, bekleme, katılım, tepki ve tik olaylarına başlangıç zamanı ve süre ata. Balonda görünen saat ile videoda geçen süreyi ayrı tut.
- [x] Otomatik gecikmeleri oynatma başına yeniden hesaplamak yerine sahne için sabitle. Belirli bir ana gidildiğinde önceki olayların sonucunu yeniden kur.
- [x] Hedef telefon ve masaüstü tarayıcılarında 15 saniyelik 9:16 video deneyi yap. MP4/WebM desteğini, çıktı kalitesini, bellek kullanımını ve süre sapmasını kaydet.

**Kabul** — Aynı sahneye baştan ve doğrudan 8. saniyeden ulaşınca mesajlar, tikler ve üyeler aynıdır. Video için denenmiş cihaz ve biçim tablosu hazırlanır. MP4 güvencesi yalnız doğrulanan ortamlarda verilir. Fiziksel telefon, Safari/Firefox ve donanım bellek sınırlamaları ayrıca doğrulanacaktır.

### Faz 70 — Görsel zaman çizelgesi

**Ön koşul** — 69. **Efor** — Büyük.

- [x] Zaman cetveli, oynatma imleci, yakınlaştırma, buradan oynat ve seçimi döngüye al kontrollerini ekle.
- [x] Olay başlangıcını ve süresini sürükleyerek veya sayı girerek düzenle. Bağımlı olayları koru. Bir tepki hedef mesajdan önceye taşınamasın.
- [x] Kullanıcının elle girdiği süreleri otomatik hız ayarlarından koru. Her hareketi tek adımda geri alınabilir yap.

**Kabul** — Nietzsche’nin cevabından önceki sessizliği 1 saniyeden 3 saniyeye çıkar. Sonraki olaylar 2 saniye ötelenir. Geri alındığında eski zamanlar eksiksiz döner.

### Faz 71 — Video çıktısı

**Ön koşul** — 68 ve 70, ayrıca 69’daki cihaz sonuçları. **Efor** — Büyük, tarayıcı desteğine bağlı.

- [x] Tam sahneyi veya seçili zaman aralığını dikey video olarak üret. İlk sürümü sessiz video ile sınırla. Çıkış boyutunu ve tahmini süreyi göster.
- [x] Desteklenen ortamlarda MP4 sun. Diğerlerinde mevcut biçimi açıkça belirt. Video üretilemeyen cihazda seri PNG veya temiz kayıt görünümüne yönlendir.
- [x] İlerleme, iptal ve tekrar deneme ekle. İşlem bitince oynatma konumunu geri yükle.

**Kabul** — 15 ve 60 saniyelik sahnelerde indirilen dosya cihazda açılır. İlk ve son mesaj görünür, süre sapması en fazla 0,5 saniyedir. İptal sonrasında proje yeniden oynatılabilir.

## Teslim 4 · Görünümü kişiselleştir

### Faz 72 — Telefon ve web profilleri

**Ön koşul** — 67. **Efor** — Orta.

- [ ] Mevcut Android ve iOS tarzı profilleri genişlet. İlk örnekleri HyperOS ve iOS ile hazırla. Ardından One UI ve Pixel ekle. WhatsApp Web için masaüstü yerleşimini ayrı ele al.
- [ ] Durum çubuğu, simgeler, yazı, balonlar ve ekran oranını profil içinde grupla. Uygulamadan önce mevcut görünümle karşılaştırma ve geri alma sun.
- [ ] Cihaz stili ile açık/koyu temayı ayrı seçilebilir tut. Özel renkler korunacaksa bunu önizlemede göster.

**Kabul** — Aynı konuşmada profil değiştirildiğinde kişiler, operatör, pil yüzdesi, saat ve zamanlama korunur. Önizleme ve indirilen PNG’de profil tutarlıdır.

### Faz 73 — Ekran görüntüsünden kişisel profil

**Ön koşul** — 72. **Efor** — Büyük, deneysel.

- [ ] Mevcut renk çıkarma aracını kullan. Kullanıcı durum çubuğu, başlık, balon ve arka plan bölgelerini işaretleyebilsin.
- [ ] Önce renkleri öner. Ölçek biliniyorsa yaklaşık yükseklik ve yazı boyutu önerilerini ekle. Her değeri ayrı kabul veya düzeltme imkânı ver.
- [ ] Görseli cihaz içinde işle. Profilde yalnız onaylanan ayarları sakla. Kaynak ekran görüntüsünü, mesajları veya isimleri projeye ekleme.

**Kabul** — Açık ve koyu referanstan iki ayrı profil oluşturulabilir. Belirsiz alanlar otomatik uygulanmaz. Profil yeniden açıldığında kaynak dosya gerekmez.

## Teslim 5 · Tekrarlı işleri azalt

### Faz 74 — Düz metinden konuşma oluştur

**Ön koşul** — 66. **Efor** — Orta. Video çalışmasından bağımsız ilerleyebilir.

- [ ] Mevcut “Ad: mesaj” ayrıştırıcısına toplu yapıştırma önizlemesi ekle. Bilinen kişileri eşleştir, yenilere renk öner, “Ben” seçimini göster.
- [ ] Çok satırlı mesajları, aynı adlı kişileri ve tanınmayan satırları işaretle. Düz metin ve komutlu senaryo girişini ayır.
- [ ] Sona ekle veya yeni sohbet oluştur seçenekleri sun. Onaydan önce hiçbir kayıt değişmesin. Toplu aktarım tek işlemle geri alınabilsin.

**Kabul** — 20 satırlık metinde iki yeni kişi ve bir belirsiz satır doğru gösterilir. İptal kayıtları değiştirmez. Aktarım ve geri alma sonrasında eski kişi listesi ve akış korunur.

### Faz 75 — Karakter davranışları

**Ön koşul** — 70. **Efor** — Orta.

- [ ] Kişi bazında okuma gecikmesi, yazma hızı, cevap aralığı ve yazmayı durdurup sürdürme olasılığı tanımla.
- [ ] Önerilen zamanlamayı önce önizlet. Elle ayarlanan süreleri koru. “Yeniden üret” seçilmedikçe otomatik süreler sabit kalsın.
- [ ] Davranışları isteğe bağlı tut. Eski projeler açıldığında mevcut ritim değişmesin.

**Kabul** — Aynı metni iki farklı karakter farklı hızlarda yazar. Aynı projenin iki oynatımı ve video çıktısı aynı ritmi korur. Kullanıcının sabitlediği bekleme süresi değişmez.

## Her teslimde kontrol

- Eski JSON, güncel JSON ve çoklu sohbet üzerinde açma, düzenleme, geri alma ve yeniden yükleme denenir. İnteraktif mod ayrıca test edilir.
- Mobilde 320, 360 ve 390 px genişlik, 844 × 390 yatay ekran ve masaüstünde 1280 px kontrol edilir. Gerçek cihaz sonuçları emülasyondan ayrı kaydedilir.
- Klavye, ekran okuyucu etiketleri, %200 yakınlaştırma ve azaltılmış hareket denetlenir. Test paketi, PWA ve taşınabilir derleme çalıştırılır.
- Her fazın kabul örneği ve sonucu görev kaydına eklenir. Çıktı üreten fazlarda indirilen dosya ayrıca açılarak incelenir.

## Sonraki ürün kararı

Telegram, Instagram DM ve iMessage görünümlerini ilk beş teslimden sonra değerlendir. İlk deneyde tek bir ek görünüm seçip aynı senaryoyu tekrar yazmadan açmayı dene. Desteklenmeyen mesaj türlerini kullanıcıya göster. Bu genişleme için henüz geliştirme fazı ayrılmadı.
