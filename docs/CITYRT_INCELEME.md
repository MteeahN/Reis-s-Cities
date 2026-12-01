# CityRT incelemesi ve Reis's Cities yol haritası

CityRT (sürüm 0.9, masaüstü uygulaması) "Inceleme" adlı yeni bir şehirde oynanarak incelendi
(1 Aralık 2026). Amaç: oynanış ve mekanikleri Reis's Cities'e taşımak. **Görünüş kopyalanmaz:**
çizim tarzı, arayüz tasarımı, ikonlar, bina modelleri, adlar ve metinler Reis's Cities'in kendisi kalır.

Durum işaretleri: ✅ bizde var · 🟡 kısmen var · ❌ yok.

---

## 1. Oyun akışı ve menüler

| CityRT'de gördüğüm | Bizde |
|---|---|
| Ana menüde canlı şehir arka planı, "Devam et" kartında son kaydın küçük resmi, nüfus, para, gün | 🟡 Devam et var; canlı arka plan yok |
| Yenilikler paneli (tarihli güncelleme kartları) | ❌ |
| Oyun modları: Serbest, Hikâyeler, Kariyer, Meydan okumalar, Çevrimiçi | 🟡 yalnız serbest + yaratıcı mod |
| 23 hazır harita (nehir, körfez, adalar, delta, vaha, lagün…), her birinin önizlemesi ve etiketleri | ❌ yalnız tohumla rastgele harita |
| Harita kartı: kara / orman / su yüzdesi, otoyol girişleri, arazi, boyut (128×128 kare), önerilen stil | ❌ |
| Cümle gibi kurulum: "X şehrini **orta büyüklükte** bir haritada kuruyoruz, **boş tarla** ile başlıyoruz, mod: **Yaratıcı**" (her kalın kelime açılır menü) | ❌ |
| Başlangıçta zemin kaplaması seçimi (çayır vb.) | ❌ |
| Yükleme ekranında harita resmi ve dönen ipuçları | 🟡 ipucu yok |
| Duraklatma menüsü: Kaydet, Oyun yükle, Ayarlar, Ana menü, Farklı kaydet, Yeni oyun | 🟡 |
| Kayıt albümü (küçük resimli), dosya içe / dışa aktarma | ✅ |

### Hikâyeler
- 6 hikâye, her biri 3 aşama (ör. "Kasa yanıyor": kanamayı durdur → nedenini bul → banka mı halk mı seçimi).
- **Yol ayrımı:** iki yol, farklı hedef, para ve süre. Zorluk: Kolay (danışman ipuçları, esnek süre) / Zor.
- Ödül parası, hazır şehir haritası, süre (ör. 8 oyun günü).
- Ayrıca 14 "tek stilli şehir" hikâyesi (her stil için 3 aşama).

### Kariyer
- "Muhtarlıktan büyükşehir başkanlığına": şehir büyüdükçe unvan yükselir.
- Önce ana stil seçilir; diğer stiller şehir büyüdükçe "misafirliğe" açılır.

### Meydan okumalar
- **Günlük meydan okuma** (herkese aynı, gece yarısı yenilenir; ör. sıkı bütçe + yoğun saat).
- **Hazır:** 9 kriz × 14 stil.
- **Özel:** kuralları birleştirip hedef koyma. Yıldız toplama (ör. 0/138 ★).

## 2. Ana ekran (HUD)

- Sol üst: şehir adı (tıklayınca değişir), "köy / boş sayfa" gibi kademe çubuğu.
- Sol: **sosyal akış** (danışman ve vatandaş gönderileri; beğeni / yorum sayısı, "göster" bağlantısı).
- Üst orta: nüfus, para (yaratıcı modda ∞), **başkanın onay oranı**, hava / gün-saat seçici, hız (duraklat, ×1, ×2, ×4), geri al / yinele.
- Kayan haber şeridi ("Şehir bir günde 39 kişi büyüdü").
- Sağ üst: elektrik, su, atık su, çöp göstergeleri + açık / kapalı anahtar, **4'lü talep çubuğu (K T S O)**.
- Sağ: **İlk adımlar** görev listesi (ilerleme noktaları, "Göster" düğmesi, "Biliyorum, gizle").
- Alt araç çubuğu: Yollar, Ulaşım, Altyapı, İmar, Konut, Ticaret, Ofis, Sanayi, Hizmetler, Parklar,
  Bahçe, Simge yapı, Kaplamalar, Çiftlik, Arazi, Yıkım, Daha fazla (Semtler, Katmanlar, Afetler).

| Özellik | Bizde |
|---|---|
| Sosyal akış (danışman + vatandaşlar) | ✅ (CitizenFeed) |
| Onay oranı ve dökümü (başlangıç 60, işsizlik −42, altyapısız ev −35, hedef) | 🟡 mutluluk var; "onay" ve görevden alınma yok |
| İlk adımlar görev listesi | 🟡 öğretici var, görev listesi yok |
| Haber şeridi | ❌ |
| Hava durumu seçici | ❌ |

## 3. Yollar

- Stil seçici (yol görünümü şehir stiline uyar: "İskandinav").
- Sekmeler: Sokaklar, Yol kenarları, Geniş, Otoyol, Kontrol, Daha fazla.
- Çizim: düz, eğri, yay, serbest; **yükseklik −/0/+** (viyadük / tünel, 5,4 m adım), kaplama (Asfalt…), **döner kavşak**.
- İmleçte fiyat ve eğim: "₺60 kare başına · yükseklik 0,3 m, eğim %1".
- Arazide yol profili (V): araziyi izle / sabit eğim / düz; yan taraf: otomatik, şev, duvar.
- Sokak lambaları kendiliğinden dizilir; yol ağaçları temizler.

Bizde: ✅ çoğu (eğri, yükseklik, kaplama, döner kavşak, tüneller hariç). ❌ tünel, ❌ yan şev / duvar seçimi.

## 4. İmar (bölgeler) ve büyüme

- İnce bölge türleri: **Evler, Sıra evler ve evler, Apartmanlar, Dükkânlar, Alışveriş merkezleri, Sanayi bölgesi, Ofis** + **Zone Planner**.
- Dikdörtgen ve fırça modu.
- **Bölge şeritleri yola hizalı:** eğik yolun yanındaki bölge kareleri yolun açısıyla döner (dünya ızgarasıyla değil).
- Binalar yola dönük büyür, yapım sırasında **vinçli şantiye** görünür.
- Evler yalnızca elektriği ve suyu olan yolların kenarında yükselir.

Bizde: 🟡 4 geniş bölge; yola dönük büyüme ✅; ❌ yola hizalı bölge ızgarası; ❌ alt bölge türleri; 🟡 şantiye (vinçsiz).

## 5. Bina bilgi paneli (çift tık)

- Ad ("Cumbalı Viktorya evleri"), tür (düşük yoğunluklu konut), seviye yıldızları, boyut (3×1), stil.
- **Yönetim** sekmesi: sakinler 15/15, gelişim 1/3, **işe gidiş süresi (8 dk)**, **ulaşım şekli (arabayla)**,
  **otopark durumu** ("gece evde 7 araba: 6'sı yerinde, 1'i yer yok; 100 m içinde otopark yok"), arsa değeri,
  maliyet / bakım, altyapı çipleri (elektrik, su, atık su yok, çöp, "altyapısız, boşalabilir").
- **Elle geliştirme:** "Geliştir: seviye 2, ₺330 — +3 kişi, vergi günde ₺35 → ₺46, 30 günde kendini öder".
- Yapım yılı, **sit alanı** ilanı, sakinin sözü (alıntı), düğmeler: Göster, **Tur**, **Yürüyüş**, Yık.
- **Bina** sekmesi: **Boyutlandır** (duvar oklarıyla uzat; taslak "3×2, 15 → 20 sakin, ek ücret ₺650"; parça, varyant, cephe yönü), Aynısından, Taşı.

Bizde: 🟡 bilgi paneli var; ❌ işe gidiş süresi, ❌ ev bazlı otopark açıklaması, ❌ elle geliştirme, ❌ boyutlandırma, ❌ sit alanı, ❌ bina turu.

## 6. İnşaat ve yerleştirme

- **Izgaraya göre / Serbest** yerleştirme anahtarı.
- Yerleştirirken kart: boyut, fiyat, kapasite ve **kapsama yarıçapı** (Su kulesi: 1×1, ₺3.500, 12 bin m³/gün, R 16 kare), **varyant 1/12**, hata nedeni ("Sokağın kaldırımı engel oluyor").
- Alt çubuk: stil ("Her stil"), varyant ‹ › , **cephe yönü** (doğu / güney…).
- Shift + sürükle: kanat ekle (L, T, U biçimli bina). Ctrl + sol tık: kare kesip çıkarma. Ğ/Ü: kat sayısı. Tab: varyant.
- Yapım sırasında turuncu toprak zemin, iskele, yapım bitince açılış.

Bizde: ✅ serbest yerleştirme, ✅ R ile döndürme; ❌ varyant seçici, ❌ kanat / şekil düzenleme, ❌ kat sayısı ayarı.

## 7. Altyapı

- Sekmeler: Elektrik, Su, Kanalizasyon, Çöp.
- **Elektrik ve su sokaklardan akar** (borular sokak altında; ayrı hat yalnızca yolun gitmediği yere).
- Su paneli: "Herkese yetiyor, hafta fazlası var", benekli boru = çalışıyor, gri kesikli = çalışmıyor.
- Yapılar: elektrik hattı, trafo, rüzgâr türbini…; su kulesi, su pompası; atık su deşarjı, küçük arıtma, arıtma gölleri, büyük arıtma; çöp sahası.
- Elektrik direkleri gerçek kablolarla çizilir.

Bizde: 🟡 elektrik / su / kanalizasyon var ama hat çekmek gerekiyor; ❌ çöp sistemi; ❌ "sokaktan akar" kuralı.

## 8. Hizmetler, ulaşım, diğer

- Hizmetler stile göre farklı modellerde (kuleli belediye, kütüphane, atlı polis…), kartta **kapsama (128 m)** ve **kaç kişiye yettiği (43.300 kişi)**.
- Kategoriler: Polis, İtfaiye, Sağlık, Eğitim, İdare binası, Gündelik hayat ve ulaşım.
- Ulaşım (beta): Ulaşım merkezi, otopark, **havalimanı (24 parça)**, otobüs (4), **metro (4)**, hatlar.
- Simge yapılar: kapsama ve kişi sayısıyla (başkan evi, başkan anıtı, yel değirmeni, sauna, kilise, deniz feneri, müze…).
- **Çiftlik:** buğday, kolza, mısır, ayçiçeği, patates, kabak, pirinç, lale, lavanta, bağ, çay… hektar fiyatı; hasat ve makineler.
- **Bahçe düzenleme:** 1450 süs eşyası (dinlenme, su, bitki, ışık, çit…), tek / sıra / serpme yerleştirme, boyut, döndürme, yansıtma.
- **Kaplamalar:** taş, karo, tuğla, asfalt-beton, spor ve yer işaretleri, kum-çakıl, yeşillik, ahşap; renk seçimi, silgi, "kaldır".
- **Arazi:** yükselt, alçalt, düzle, yumuşat, eğim, arsa; gölet, doldur, plaj, kanal, göl, çukur; tepe, dağ, erozyon; fırça S/M/L/XL, güç, yumuşak / sert.
- **Semtler:** 14 stil (Avrupa, Japon, Slav, Arap, Amerikan, İtalyan, İskandinav, Fütürizm, Siberpunk, Fantastik, Orta Çağ, Metropol, Britanya, Brezilya) semt fırçasıyla boyanır.
- **Katmanlar (19):** bina bilgisi, elektrik, su, kanalizasyon, trafik, ulaşım, smog, kirli su, çöp, onay oranı, polis, itfaiye, sağlık, eğitim, parklar, semt stilleri, arsa değeri, yükseklik, **dönemler ve miras**.
- **Afetler** menüsü.

## 9. Ekonomi

- Bütçe paneli: kasa, **Fermanlar** (İmece: günde onay +4; Şehir şenliği: +8; Vergi tatili: vergi −4, onay +6).
- Vergiler bölge başına (konut, ticaret, sanayi, ofis; %12) ve onaya etkisi.
- Hizmet bütçeleri yüzde olarak (polis, itfaiye, sağlık, eğitim, parklar, temizlik ve altyapı, yollar, metro, otobüsler).

Bizde: ✅ vergiler, krediler, hizmet giderleri; ❌ fermanlar, ❌ hizmet bütçesi yüzdesi.

## 10. Sokakta (birinci şahıs)

- WASD yürü, Shift koş, boşluk zıpla, C çömel, **V birinci / üçüncü şahıs**, **E arabaya bin**, **T fotoğraf**.
- Binanın üstünde damlalık (G) ile ondan bir tane daha.

Bizde: ✅ yürüyüş; ❌ üçüncü şahıs, ❌ araba sürme, ❌ fotoğraf modu.

## 11. Ayarlar

- Grafik: kalite (Düşük / Yüksek / Ultra), **FPS optimizasyonu** (kamera dururken 30 kare), gölgeler, görüntü ölçeği, **kontur ölçeği**, MSAA, FPS göster, FPS sınırı.
- Oyun: otomatik kayıt (her dakika), menülerde zamanı durdur, zaman hızı, ipuçları, eğitimi baştan başlat, **yürürken sallanma**, **yavaş kamera (F2, video çekimi için)**, arayüzü gizle (H).
- Arayüz: dil, tam ekran (F11), **elle çizilmiş / normal fare imleci**, arayüz ölçeği (85–130 %).
- Kontroller: tüm tuşların listesi (? ile oyunda açılır).

Bizde: 🟡 grafik ve ses ayarları var; ❌ FPS optimizasyonu, ❌ arayüz ölçeği, ❌ yavaş kamera, ❌ tuş listesi ekranı.

## 12. Teknik

- three.js + Vite ile tarayıcıda çiziliyor (bizimle aynı temel).
- 23 harita, 14 bina stili, 1700'den fazla ev, park ve kule (bina kataloğu).

---

# Yol haritası (öncelik sırası)

Her madde ayrı bir iş olarak yapılır; görünüş Reis's Cities'e özgü kalır.

1. ✅ **Yola hizalı bölge ızgarası:** imar açıkken bölge kareleri yol boyunca, yolun açısıyla çizilir (world/zoneStrips.ts); büyüme zaten yola dönük.
2. ✅ **İnce bölge türleri:** Evler, Sıra evler, Apartmanlar (bir seviye yukarıdan başlar), Dükkânlar, Alışveriş merkezleri; hücre başına saklanır (districtKind), kayda yazılır. Bölge planlayıcı henüz yok.
3. ✅ **Elektrik ve su sokaklardan akar:** sokak hücreleri (otoyol ve yüksek yol hariç) elektrik ve su ağına katılır; hat ve boru yalnızca yolun gitmediği yere. (Boru ağı görünümü sonra.)
4. ✅ **Çöp sistemi:** binalar günde ton çöp üretir; toplama tesisleri (preseyle 8 t) toplar; Çöp Sahası (60 t/gün, 40.000 tonda dolar) ve Çöp Yakma Tesisi (120 t/gün) bertaraf eder; yetmezse toplama aksar; altyapı panelinde üretim / kapasite, danışman uyarısı, kayıtta saha doluluğu.
5. ✅ **Onay oranı ve görevden alınma:** başlangıç 60; mutluluk, işsizlik, altyapısız evler, çöp, vergi, borç, trafik; küçük kasabada etkiler hafif; onay her gün hedefe kayar; 30 gün %20 altı → görevden alınma (yaratıcı modda yok), ardından yaratıcı modda devam ya da ana menü. Üst çubukta Onay (nedenler ipucunda), danışman uyarısı, kayıtta saklanır.
6. ✅ **Fermanlar ve hizmet bütçesi yüzdeleri:** İmece (+4, ücretsiz), Şehir şenliği (+8, kişi başı ₺2), Vergi tatili (konut vergisi −4 puan, +6); bir gün sürer, bekleme süreli. Polis, itfaiye, sağlık, eğitim, çöp bütçesi %50–150: kapasite ve bakım gideri buna göre, kısıntı onayı düşürür. Bütçe sekmesinde, kayıtta.
7. ✅ **Bina paneli:** işe gidiş şekli (araba / otobüs / yürüyerek payları), evin otopark durumu (evdeki araba, sokakta dolu yer, kaçak park, yer bulamayan), yükseltmenin kazancı ve geri ödeme süresi, sit alanı (seviye atlamaz, bölge değişince yıkılmaz), sakin sözü (ilk derdi ya da memnuniyeti). İşe gidiş süresi zaten vardı.
8. ✅ **Bina boyutlandırma ve varyantlar:** bina panelinde Biçim bölümü: kat −/+, görünüş 1–6 (ücretsiz), cephe ve derinlik −/+ (yanda / arkada boş arsa gerekir; en çok 3×3), L / T / U kanat (arkada yer yoksa parsel bir kare derinleşir). Bedel eklenen kapasiteyle orantılı; küçülen evden fazla sakin taşınır. Kütlesi değişen bina kendiliğinden seviye atlamaz; görünüş seviye atlayınca korunur. Biçim, bina kimliğinde saklanır (kayıtla uyumlu). Cephe yönü: taşırken R ile döndürme (zaten vardı).
9. ✅ **Yeni oyun ekranı:** 7 hazır harita (Nehir vadisi, Geniş ova, Göller diyarı, Sahil, Körfez, Delta, Yayla); her birinin oyunun kendi arazisinden çizilen önizlemesi, etiketleri ve kara / orman / su / düz payları. Cümle gibi kurulum: "X şehrini **harita** haritasında kuruyoruz, **kaplama** ile başlıyoruz. Oyun: **serbest / yaratıcı**." Başlangıç kaplaması: doğal çayır, boş tarla (harita içinde ağaç yok), sık orman. Harita ve kaplama kayda yazılır; eski kayıtlar nehir vadisiyle açılır.
10. ✅ **İlk adımlar, ipuçları, haber şeridi:** öğretici 9 adımlık İlk adımlar listesine döndü (yol, konut, elektrik, su, sakinler, iş yerleri, 100 kişi, atık su, kamu hizmetleri); adımlar şehrin gerçek durumuyla işaretlenir, ilerleme noktaları ve çubuğu, "Göster" (ilgili aracı açar), "Biliyorum, geç", küçültme. Yükleme ekranında kurulan haritanın resmi ve 5 saniyede bir dönen 15 ipucu. Araç çubuğunun üstünde kayan haber şeridi: son bir günde nüfus, iş, işsizlik, mutluluk, kasa, trafik, işe gidiş, suç ve sağlıktaki gerçek değişimler.
11. ✅ **Meydan okumalar:** ana menüde Meydan okuma sekmesi. Günün meydan okuması tarihten üretilir (herkese aynı harita, tohum, kural ve hedef; gece yarısı yenilenir). 6 hazır kriz (Kasa boş, Güven bunalımı, Bacasız şehir, Ormanın ortasında, Körfez patlaması, Delta limanı). Özel: harita, başlangıç parası, başlangıç onayı, kredi yok, sanayi yasak, hedef (nüfus / iş / onay / mutluluk), süre. Kurallar oyunda gerçekten uygulanır. Hedef saatte bir ölçülür; ulaşılan en yüksek basamak 1–3 yıldız; üç yıldız ya da süre bitince sonuç ekranı (devam et / ana menü). En iyi yıldızlar tarayıcıda saklanır, menüde toplam ★ x / 18. Meydan okuma kayda yazılır.
12. ✅ **Hikâyeler ve kariyer:** menüde Hikâye sekmesi. 3 hikâye (Kasa yanıyor, Köyden kasabaya, Göç dalgası): her biri 2 aşama + yol ayrımı (iki yol, farklı hedef, süre ve ödenek); aşama hedefi süresinde tutturulunca ödenek yatar, süre biterse hikâye kaybedilir. Kolay / Zor (zor: süre %70, ödenek %50). Giriş, yol ayrımı ve sonuç pencereleri, sağda aşama paneli; biten hikâyeler işaretlenir. Kariyer: ana stil seçilir; unvan nüfusla yükselir (Muhtar → Belde Başkanı → Kasaba Belediye Başkanı → Belediye Başkanı → Büyükşehir Belediye Başkanı), her terfide yeni stiller açılır; kilitli stil bölgelenemez (araç çubuğunda kilitli görünür). Hikâye ve kariyer kayda yazılır.
13. ✅ **Çiftlik:** araç çubuğunda Çiftlik aracı: ürün seçip dikdörtgen sürükleyerek tarla çizilir (düz, boş, bölgesiz, şehre ait arazi; kare başı ₺20). 6 ürün: buğday, mısır, ayçiçeği, sebze, lavanta, bağ (her birinin süresi, verimi, fiyatı ve rengi ayrı). Tarlaları Çiftlik Evi ekip biçer (Hizmetler → Çiftlik; 10 işçi, 12 kare içi, tam kadroyla 96 kare; işçi azsa daha azı). Toprak verimi nem, nehir ovası, eğim ve kirliliğe göre; olgunlaşan tarla hasat edilip yeniden ekilir; satış günlük gelire Tarım ürünleri olarak girer. Yol, bina ya da bölge tarlayı kaldırır. Hücre panelinde ürün, büyüme, verim, bakım ve hasada kalan gün. Tarlalar ve büyüme kayda yazılır.
14. ✅ **Bahçe düzenleme:** süs aracında Tek / Sıra / Serpme kipleri. Sıra: sürükleyerek çizgi boyunca, seçilen aralıkla (bitişik, 2–12 m), parçalar sıranın yönüne döner. Serpme: sürükleyerek çizilen dairenin içine, seyrek / orta / sık, rastgele açılarla, üst üste binmeden. Ayna ↔ / ↕: ilk tık ayna çizgisini koyar (Shift+tık taşır), her parçanın simetriği de konur. Önizlemede bütün parçalar (yeşil / kırmızı); uygun olmayan yerler atlanır; bir çizim tek adımda geri alınır. 10 yeni süs (top ağaç, selvi, gül kemeri, büyük saksı, bahçe çiti, taş duvar, bahçe feneri, kuş havuzu, süs havuzu, basamak taşları) ve 7 yeni kaplama (mermer, kiremit karo, çim taşı, bahçe toprağı, mozaik, çiçekli çayır, Arnavut kaldırımı).
15. ✅ **Arazi araçları:** mevcut Yükselt / Alçalt / Düzle / Yumuşat / Gölet ve güç ayarına ek olarak Kanal (düz tabanlı, dik kenarlı su yolu; sürükleyerek uzar), Plaj (suya yumuşakça inen kıyı), Tepe (yuvarlak yükselti), Dağ (sırtlı, engebeli zirve; dik yamaçlarda kaya görünür), Erozyon (dinlenme açısından dik yamaçlar toprağı aşağı akıtır). Fırça boyları XS 6 m … XL 64 m. Hepsi aynı kurallarla: yol, bina ve satın alınmamış arazi değişmez, taşınan toprak kadar ücret, tek adımda geri alma, kayıtta saklanır.
16. ✅ **Metro ve havalimanı:** Metro İstasyonu (Hizmetler → Ulaşım, ₺6.000, 800 nüfusta). Araç çubuğunda Metro aracı: istasyonlara sırayla tıklayıp Enter / Hattı kur ile tünel kazılır (metre başı ₺30); hattı kapatınca yarısı geri. 420 m yürüme mesafesindeki evler hattın ulaştığı iş ve dükkânlara göre metroya biner (aynı istasyonu paylaşan hatlar arasında aktarma); hat günde 9.000 yolcu taşır; bilet ₺3, km başı günlük bakım. Metro yolculukları yollardan düşer (otobüsle birlikte); bina panelinde "metroyla %". Havalimanı (8×4, tek, 2.000 nüfusta, ₺60.000): şehirle büyüyen yolcu (günde en çok 4.000; işçi eksikse daha az), yolcu başı ₺6 harç; ziyaretçiler ticaret ve ofis talebini artırır; gürültü ve kirlilik; pistten kalkan uçak animasyonu. Büyük parseller (16 kare ve üstü) yokuşta gömülmek yerine en yüksek köşeye, temel üstüne oturur.
17. ✅ **Sokakta:** yürürken V ile üçüncü şahıs (yürüyen bir figür, omuz üstü kamera; duvar varsa yaklaşır). F ile en yakın sokağın şeridinde arabaya binilir: W/S gaz-fren-geri, A/D direksiyon (hızla sertleşir), Boşluk el freni; yolda 70 km/sa, yol dışında 25 km/sa; bina, su ve harita kenarı durdurur; arkadan izleyen kamera, eğimde burun kalkar; hız göstergesi; F ile inilir. Fotoğraf modu (üst çubukta kamera düğmesi): arayüz gizlenir; saat (yalnız ışık, oyun saati değişmez), lens 15–90°, pozlama; Fotoğraf çek ekranı PNG olarak kaydeder (şehir adı + tarih); Esc çıkar.
18. ✅ **Ayarlar:** Oyun sekmesinde kare hızı sınırı (sınırsız / 30 / 60 FPS; pil ve ısı tasarrufu), kamera hızı (×0,5–×2), yavaş kamera (F2: video çekimi için yavaş ve yumuşak; ayarlardan da açılır), arayüz ölçeği %75–%150 (iki yeni basamak). Yeni Tuşlar sekmesi tüm kısayolları listeler (yardım penceresiyle aynı liste; metro, çiftlik, süsler, araba, üçüncü şahıs, fotoğraf modu eklendi). Ayarlar tarayıcıda saklanır.
19. ✅ **Afetler ve dönemler / miras:** araç çubuğunda Afetler: Yangın (çevrede binalar tutuşur; itfaiye söndürür, yoksa yanar), Deprem (merkeze yakın ve yüksek binalar hasar görür, boşalır ya da tutuşur; kamera sarsılır), Kasırga (22 saniye boyunca savrularak ilerleyen hortum yolundaki binaları, ağaçları ve süsleri söker), Göktaşı (4 saniyede düşer: krater, çevrede yıkım ve yangın, toz halkası), Sel (kıyıdaki alçak yerleri su basar, oradaki binalar boşalır; su yükselip çekilir). Hasar gören binaların sakinleri taşınır, enkaz zamanla kalkar ve parsel yeniden gelişir. Hasar birkaç saniyede bir toplu bildirilir. İsteğe bağlı rastgele afetler (yaklaşık 45 günde bir, 300 nüfustan sonra, yaratıcı modda yok). Dönemler ve miras katmanı: binalar kuruldukları güne göre (Kuruluş 60+, Eski 30–60, Yerleşik 10–30, Yeni) renklenir, sit alanları altın; sit alanı çevresinin arsa değerini artırır.
