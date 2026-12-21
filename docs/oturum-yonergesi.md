# Kullanıcı Testi Oturum Yönergesi ve Kontrol Listesi

**Sorumlu:** Polat Elmas · **Durum:** Hazır, 25 Kasım fare provasında denenecek (17 Kasım) · **Dayandığı belgeler:** `docs/hipotezler.md` (ön kayıt),
`data/study/anket_formu.md`, `docs/setup.md` → "Kullanıcı testi"

Bu belge bir oturumu baştan sona, her katılımcıda **aynı şekilde** yürütmek içindir. **Katılımcılar proje ekibinin 4 üyesidir
(`K01`–`K04`).** Oturumları Polat yürütür; Polat'ın kendi oturumunu başka bir ekip üyesi yürütür. Böylece deneyi yürütenden
gelebilecek farklar en aza iner. Okunacak metinler ekip üyelerine de aynen okunur; herkes aynı yönergeyi duymalı. Deneyi yürüten kişi okunacak
metinleri (» ile başlayan satırlar) olduğu gibi okur; kendi sözleriyle açıklama eklemez. Katılımcılar arasındaki tek fark
sistemin koda göre belirlediği koşul sırası olmalı.

İşaretler: **[BEKLENİYOR]** henüz repoda olmayan bir parçaya bağlı adım · **[EKİPLE]** ekipte netleşecek nokta

---

## 1. Oturumun özeti (40–45 dk)

| # | Adım | Süre | Not |
|---|---|---|---|
| 1 | Karşılama, onam formu | 5 dk | Onam imzalanmadan hiçbir kayıt başlamaz |
| 2 | Demografi formu | 2 dk | `katilimcilar.csv` alanları |
| 3 | Eğitim | 5 dk | A ve B koşulları, dwell |
| 4 | Kalibrasyon | ≤ 3 dk | En fazla 2 tekrar |
| 4b | Serbest deneme | 2 dk | Yalnızca bakarak seçmeye alışma; iki koşulda ortak |
| 5 | Blok 1 (2 alıştırma + 10 cümle) | 8–10 dk | Sıra koddan gelir |
| 6 | Mola + yeniden kalibrasyon | 2–3 dk | Blok 1 B ise SUS-TR burada |
| 7 | Blok 2 (2 alıştırma + 10 cümle) | 8–10 dk | |
| 8 | Anketler | 3–4 dk | Blok 2 B ise SUS-TR, sonra k1–k5 |
| 9 | Kapanış | 1 dk | |

---

## 2. Oturumdan bir gün önce

- [ ] Katılım ölçütleri teyit edildi (ön kayıt Bölüm 5): 18 yaş ve üzeri, anadili Türkçe, normal ya da düzeltilmiş görme,
      bilinen nörolojik ya da göz hareketi bozukluğu yok.
- [ ] Katılımcıya saat ve yer hatırlatıldı; gözlük ya da lens kullanıyorsa her zamanki gibi gelmesi söylendi.
- [ ] **Oturum sırası:** Polat'ın K oturumu ilk yapılır ve Taha yürütür (Taha cümleleri hazırladı; yürüten kişi hedef cümleleri
      ekranda gördüğü için başka sıra, cümleleri önceden gören kişi sayısını artırır). Polat diğer üç oturumu kendi oturumundan
      sonra yürütür.
- [ ] Katılımcı kodu verildi: `K01`–`K04` ekip üyelerine oturumlardan önce **kurayla** dağıtıldı. Tek numaralar A→B, çift
      numaralar B→A ile başlar (2 kişi / 2 kişi).
- [ ] Katılımcıya kendi oturumundan önce `data/study/sentences.json` dosyasını açmaması ve deney cümlelerini diğer ekip üyeleriyle
      konuşmaması hatırlatıldı. Cümleleri daha önce görüp görmediği not formuna yazılır.
- [ ] Ad–kod eşleşmesi yalnızca ayrı ve şifreli dosyaya yazıldı (repoya değil).

## 3. Oturumdan önce kontrol listesi (katılımcı gelmeden 30 dk önce)

**Ortam**
- [ ] Oda: perde kapalı ya da ışık sabit; ekranın arkasında pencere yok, yüzde güçlü gölge yok.
- [ ] Dizüstü masada bantla işaretli yerinde; **kapak açısı** işaretli (kamera dizüstünün kendi kamerası, 21 Aralık; kapak oturum
      boyunca oynatılmaz).
- [ ] Tekerleksiz sandalye; göz–ekran mesafesi **45 cm** (18 Aralık kararı, ön kayıt: docs/hipotezler.md), mezurayla ölçüldü ve
      masada bantla işaretli.
- [ ] Çene dayanağı (21 Aralık; çene desteği yok): masada üst üste kitaplar + katlanmış havlu; yükseklik katılımcıya göre ayarlanır,
      gözler ekranın üst kenarı hizasında. Dirsekler masada. Kitap sayısı not formuna yazılır, ikinci blokta aynı kalır.
- [ ] Bilgisayar prize takılı; bildirimler, güncellemeler ve diğer uygulamalar kapalı (GPU belleği sınırlı).

**Yazılım**
- [ ] Sunucu ve arayüz çalışıyor; tarayıcı **tam ekran**, adres `http://localhost:5173/?deney`. Oturum baştan sona bu
      adreste kalır; adres değişirse ya da sayfa yenilenirse kalibrasyon silinir.
- [ ] `.env`'de `SCREEN_WIDTH_CM` deney ekranının görünen alanının **cetvelle** ölçülmüş genişliği (cm). Yazılıysa arayüz inç
      sormaz. Kalibrasyon sonuç ekranında yazan tuş kenarı (k) bir kez cetvelle ekranda doğrulandı.
- [ ] `.env`: `DWELL_MS=700`, `GAZE_SOURCE=webcam`, **`EXPANDER_PHRASEBOOK_SLOTS=0`** (derlem önerileri kapalı; ön kayıt
      Bölüm 4). Dilbilgisi süzgeci açık kalır. Bu üç satır ve `LLAMACPP_MODEL` not formuna yazılır.
- [ ] Sağlayıcı `EXPANDER_PROVIDER=llamacpp` (demo dizüstü, RTX 5060 Laptop 8 GB; karar: Taha, 20 Kasım). `mock` değil;
      `mock` ile alınan kayıt analizde uyarı verir. Bütün katılımcılarda aynı sağlayıcı ve aynı model dosyası kullanılır.
- [ ] `llama-server` ince ayarlı GGUF modelle çalışıyor; `.env`'de `LLAMACPP_URL` doğru (`docs/setup.md` → "Demo bilgisayarı
      (llama.cpp)"). Yüklenen model dosyasının adı not formuna yazıldı.
- [ ] GPU belleği sınırlı (model 6,5/8 GB kullanıyor): oturum boyunca tarayıcı, sunucu ve `llama-server` dışında hiçbir uygulama açık değil.
- [ ] **Asıl cümle dosyası yerinde** (prova dosyası kopyalanıp unutulmadı). İkisi de doğru olmalı:
      `git status --short data/study/` boş çıkar, ve aşağıdaki komut `55630ed3d54f` yazar:
      `python -c "import hashlib;print(hashlib.sha256(open('data/study/sentences.json','rb').read()).hexdigest()[:12])"`
- [ ] Bir prova cümlesi `P` koduyla denendi, ardından sayfa yenilendi (her katılımcıdan önce yenilenir).

**Malzeme**
- [ ] Basılı: onam formu, demografi formu, SUS-TR (Bölüm 1), kısa anket (Bölüm 2; "Neyi yokluyor" sütunu olmadan), kalem.
- [ ] Bu belgenin sonundaki **deneyci not formu** (her katılımcıya bir tane).
- [ ] Saat ya da kronometre (cümle başına 3 dk kuralı için), su.

---

## 4. Oturum akışı

### 4.1 Karşılama ve onam (5 dk)

» "Hoş geldiniz, katıldığınız için teşekkür ederiz. Bugün gözle yazı yazmayı sağlayan bir sistemi deneyeceksiniz. Ölçtüğümüz
şey sizin başarınız değil, sistemin ne kadar iyi çalıştığı. Kamera yüzünüzü görecek ama **görüntü kaydedilmiyor**; yalnızca
yüzünüzdeki noktalardan hesaplanan sayılar, ekranda yaptığınız seçimler ve süreler kaydediliyor. Oturum 40–45 dakika sürecek.
İstediğiniz an, gerekçe göstermeden bırakabilirsiniz; isterseniz o ana kadarki verileriniz de silinir. Formu okuyup sorunuz
varsa sorun."

- [ ] Onam formu imzalandı. İmzalanmazsa oturum burada biter, hiçbir şey kaydedilmez.

### 4.2 Demografi (2 dk)

- [ ] Yaş aralığı, gözlük/lens durumu, daha önce göz takibi kullanıp kullanmadığı yazıldı (`yas_araligi`, `gozluk_lens`,
      `goz_takibi_deneyimi`). Ad soyad bu forma yazılmaz.

### 4.3 Eğitim (5 dk)

Ekranda klavye açıkken okunur:

» "Ekrandaki bir kutuya yarım saniyeden biraz uzun bakarsanız o kutu seçilir. Harfler gruplar hâlinde duruyor: önce
harfin bulunduğu gruba, sonra harfe bakıyorsunuz. Bir yere yalnızca bakmak istiyorsanız gözünüzü fazla bekletmeyin."

» "İki farklı yöntem deneyeceksiniz. **A yönteminde** cümleyi harf harf yazıyorsunuz; kelimeler arasında Boşluk'a, en sonda
Seslendir'e bakıyorsunuz. **B yönteminde**
yalnızca kelimelerin ilk harflerini yazıyorsunuz, örneğin 'saat kaç' için *s* ve *k*. Sonra Tamamla'ya bakıyorsunuz;
sistem birkaç cümle öneriyor, doğru olanı seçiyorsunuz. Doğru cümle listede yoksa bir kelimeyi açık yazıp yeniden
deneyebilirsiniz."

» "Her bölümde ekranın üstünde yazmanızı istediğimiz cümle görünecek. Cümle doğru seslendirilince kendiliğinden sıradakine
geçilir. Hız önemli ama acele etmeyin; yanlış yazarsanız Sil ile düzeltebilirsiniz."

- [ ] Katılımcı anladığını söyledi. Eğitimde **örnek cümle olarak deney cümlelerinden hiçbiri kullanılmaz.** Örnek ('saat kaç')
      deney ve alıştırma cümlelerindeki hiçbir kelimeyi içermez; 'su istiyorum' gibi bir örnek, dört deney cümlesindeki
      '… istiyorum' kalıbını önceden öğreteceği için kullanılmaz.
- [ ] Ardından kalibrasyon (4.4), sonra serbest deneme (4.4b).
- [ ] **[PROVADA DOĞRULANACAK]** Eğitim metni arayüzün bugünkü davranışına göre yazıldı; 25 Kasım fare provasında üç şey
      denenip metin gerekirse düzeltilir: (1) B'de baş harfler arasında Boşluk gerekiyor mu, (2) aday seçilince cümle
      kendiliğinden mi seslendiriliyor, (3) hedef cümle ekranın üstünde mi görünüyor.

### 4.4 Kalibrasyon (≤ 3 dk)

Ekran #51'e göre: önce kalibrasyon noktaları, sonra modele **girmeyen** 6 doğrulama noktası, ardından sonuç ekranı
(ortalama, yatay ve dikey hata, θ, kalan hak). **K** yeniden kalibre eder, **Enter** devam eder. Arayüz devam etmeyi
engellemez; karar deneyi yürütenindir ve aşağıdaki kurala göre verilir.

» "Şimdi ekranda sırayla noktalar çıkacak. Her noktaya, kaybolana kadar bakın. Çenenizi dayanağa koyun ve başınızı sabit tutun."

- [ ] Her denemenin sonucu (ortalama, yatay, dikey hata, derece) not formuna yazıldı. Sonuç kayda da otomatik girer
      (**[BEKLENİYOR — Yusuf]**, #51'e eklenecek); not formu yedektir, analizde ikisi karşılaştırılır. **11 Aralık'a kadar
      kayda yazılmıyorsa not formu tek kaynaktır**: değerler, anketler gibi iki kişi tarafından ayrı ayrı girilip karşılaştırılır.
- [ ] Hata eşiği aşarsa yeniden kalibrasyon; **en fazla 2 tekrar.** Üçüncü denemede de aşarsa:
      » "Sistem bugün sizin gözünüzü yeterince doğru izleyemedi; bu sizinle değil, sistemle ilgili. Katkınız için teşekkür ederiz."
      Katılımcı **her iki koşuldan** dışlanır, nedeni not formuna yazılır. Yerine kimse alınmaz;
      A→B / B→A dengesi bozulursa raporda belirtilir.
      *Eşik: θ = atan((k/2) / 45 cm), k = seçilen ızgarada tuşun kısa kenarı (ön kayıt Bölüm 5). Değeri: ___° (ızgara seçilince
      yazılır; yazılmadan K oturumu başlamaz).*

### 4.4b Serbest deneme (2 dk)

Kalibrasyon kabul edilince (sonuç ekranı → **Devam**) `?deney` sayfasında **Serbest deneme** düğmesine basılır (#52). Klavye
A koşulundaki gibidir (Tamamla ve aday listesi yok), kayıt tutulmaz, ekranda "Serbest deneme · Ölçülmüyor" ve geçen süre
görünür. Süre dolunca deneme kendiliğinden bitmez; deneyi yürüten **Denemeyi bitir**'e basar, ardından katılımcı kodu girilip
**Deneyi başlat**'a geçilir. Yeniden kalibrasyon gerekmez.

Amaç: Bakarak seçmeye alışmanın birinci blokta olmasını önlemek. Yoksa ilk blok yavaş çıkar ve sıra etkisi büyür. Deneme
yalnızca **iki koşulda ortak olan** becerileri çalıştırır: grup ve harf seçmek, Sil. Kısaltma ve aday listesi burada
gösterilmez, çünkü bu B koşuluna fazladan alıştırma vermek olur.

» "Şimdi iki dakika serbestçe deneyin. Önce 'evet' kelimesini harf harf yazın, sonra bir harfi Sil ile silin. Kalan sürede
istediğiniz harflere bakabilirsiniz."

- [ ] Kelimeler (`evet`, gerekirse `tamam`) deney ve alıştırma cümlelerinde geçmez (17 Kasım'da kontrol edildi).
- [ ] Süre 2 dakikayı geçmez; katılımcı erken bitirirse bekletilmez.
- [ ] Süre 2:00'ı gösterince **Denemeyi bitir**'e basıldı.

### 4.5 Blok 1 (8–10 dk)

- [ ] Durum çubuğuna katılımcı kodu yazıldı (`K..`), **Deneyi başlat**.
- [ ] Sistemin gösterdiği koşul (A ya da B) not formuna yazıldı. Deneyi yürüten koşulu **seçmez**.
- [ ] İlk iki cümle alıştırmadır:
      » "İlk iki cümle alıştırma, ölçülmüyor. Sorunuz olursa şimdi sorun."
- [ ] Ölçülen 10 cümle boyunca deneyi yürüten **yalnızca** Bölüm 5'teki cümleleri kullanır.

### 4.6 Mola ve yeniden kalibrasyon (2–3 dk)

» "Bu bölüm bitti. İki dakika gözlerinizi dinlendirin, isterseniz su için."

- [ ] **Blok 1 B ise:** SUS-TR şimdi doldurulur.
      » "Bu formdaki ifadeler az önce kullandığınız, kısaltma ve aday listesiyle yazdığınız sistem hakkında. İlk aklınıza
      gelen yanıtı işaretleyin; emin değilseniz ortadaki seçeneği işaretleyin."
- [ ] Yeniden kalibrasyon (4.4'teki kurallarla), ardından **Bloğu başlat**.

### 4.7 Blok 2 (8–10 dk)

- [ ] 4.5'teki gibi; alıştırma cümleleri yine söylenir.

### 4.8 Anketler (3–4 dk)

- [ ] **Blok 2 B ise:** SUS-TR (4.6'daki metinle).
- [ ] Kısa anket (k1–k5), herkes için oturumun en sonunda:
      » "Bu ifadeler bugünkü oturumun tamamı hakkında. A sistemi harf harf yazdığınız, B sistemi kısaltma ve aday listesiyle
      yazdığınız sistem."
- [ ] Formlarda boş madde kalmadığı katılımcıyla birlikte kontrol edildi (tek bir SUS maddesi boş kalırsa o kişinin SUS puanı
      hiç hesaplanmaz; `study.load_survey`).
- [ ] İsteğe bağlı açık uçlu soru soruldu, yanıt not formuna yazıldı.

### 4.9 Kapanış (1 dk)

» "Teşekkür ederiz. Verileriniz yalnızca kodunuzla saklanıyor. Lütfen bütün ekip testini bitirene kadar kullandığınız
cümleleri ve oturumu diğer ekip üyeleriyle konuşmayın."

---

## 5. Oturum sırasında müdahale kuralları

Deneyi yürüten katılımcının yerine karar vermez ve ipucu vermez. Yalnızca şu cümleler kullanılır:

| Durum | Ne yapılır / söylenir |
|---|---|
| Katılımcı "hangi harfe bakmalıyım?" diye sorar | » "Ekrandaki cümleyi yazmaya çalışın; nasıl yazacağınız size kalmış." |
| B'de doğru cümle listede yok, katılımcı takıldı | » "Bir kelimeyi açık yazıp yeniden deneyebilirsiniz." (Eğitimde söylenen kural; başka ipucu yok.) |
| Bir cümle **3 dakikada** bitmedi | **Atla.** » "Bu cümleyi geçiyoruz, sorun değil." Not formuna yazılır. (Analizde atlanan cümleler ayrıca sayılır ve 180 sn verilmiş hâliyle duyarlılık analizi yapılır; ön kayıt Bölüm 3.3.) |
| Katılımcı gözünün yorulduğunu söyler | Cümle bitince kısa mola verilir; süre not formuna yazılır. |
| Kamera yüzü kaybediyor, imleç kayıyor | Cümle bitince yeniden kalibrasyon; olay not formuna yazılır. |
| Yazılım çöker ya da bağlantı kopar | Arayüz yeniden bağlanır, deney kaldığı yerden sürer (yarım cümle baştan başlar). Saat ve olay not formuna yazılır. |
| Katılımcı rahatsızlık duyar ya da bırakmak ister | Oturum hemen durdurulur, gerekçe sorulmaz. Onamını geri çekerse verisi silinir. |

---

## 6. Oturumdan sonra (10 dk)

- [ ] `data/sessions/<kod>/` altında kayıt dosyası var ve boş değil.
- [ ] Anket, demografi ve **kalibrasyon** (not formundaki her deneme; şablon `data/study/kalibrasyon_sablonu.csv`) değerleri
      **iki kez** girildi: önce `..._giris1.csv`, en az bir saat sonra kâğıda yeniden bakarak `..._giris2.csv`. Mümkünse ikinci
      girişi başka bir ekip üyesi yapar. İki dosya karşılaştırıldı, her fark kâğıttan düzeltildi, ardından `anket.csv` /
      `katilimcilar.csv` / `kalibrasyon.csv` olarak kaydedildi:
      `python -m gaze_aac.evaluation.double_entry anket_giris1.csv anket_giris2.csv --key katilimci`
      `python -m gaze_aac.evaluation.double_entry kalibrasyon_giris1.csv kalibrasyon_giris2.csv --key katilimci,kalibrasyon,deneme`
      (PR #67; "Fark yok" yazana kadar.)
- [ ] Kâğıt formlar kodla etiketlenip kilitli bir yerde saklandı.
- [ ] Not formundaki olağan dışı her durum (atlama, çökme, yeniden kalibrasyon, dışlama) aynı gün ekip kanalına yazıldı.
- [ ] Dışlama kararları **ön kayıttaki kurallara göre** verildi; kural dışında hiçbir katılımcı ya da cümle çıkarılmadı.

---

## 7. Deneyci not formu (her katılımcı için)

| Alan | Değer |
|---|---|
| Katılımcı kodu | K__ |
| Tarih, başlangıç–bitiş saati | |
| Deneyi yürüten | Polat (K oturumu Polat'ınsa: yürüten ekip üyesi) |
| Deney cümlelerini önceden gördü mü? (evet / hayır / emin değil) | |
| Gözlük / lens | |
| Model dosyası (GGUF) | |
| Ekran genişliği (cm) ve kaynağı (`.env` / inç sorusu), θ (°), k (cm) | |
| Kalibrasyon 1: her deneme için ortalama / yatay / dikey hata (°), kabul edilen deneme | |
| Blok 1 koşulu (A/B) | |
| Kalibrasyon 2: her deneme için ortalama / yatay / dikey hata (°), kabul edilen deneme | |
| Blok 2 koşulu (A/B) | |
| Atlanan cümleler (blok, sıra, neden) | |
| Molalar, çökmeler, yeniden kalibrasyonlar (saat, ne oldu) | |
| Dışlandı mı? Nedeni | |
| Açık uçlu yanıt | |
| Diğer notlar | |

---

## Açık noktalar

- **[EKİPLE — Taha]** Sağlayıcı `llamacpp` olarak kararlaştırıldı (20 Kasım). Hangi ince ayar sürümünün (GGUF) kullanılacağı ince ayar
  koşusundan sonra netleşecek; o sürüm bütün oturumlarda sabit kalır.
- **[BEKLENİYOR — Yusuf]** Kalibrasyon ekranı ve derece cinsinden hata #51'de geldi; sonucun kayda yazılması (K4a) bekleniyor
  (deneme başına bir satır özet yeterli). **Son tarih 11 Aralık:** gelmezse not formu tek kaynak olur (4.4) ve K oturumları onu
  beklemez.
- 25 Kasım fare provası: Bölüm 8'e göre **prova cümle setiyle** yapılır. 4.4 atlanır (`GAZE_SOURCE=mouse`), geri kalan adımlar ve
  süreler bu yönergeyle denenir; prova `P` koduyla
  yapılır. Okunacak metinler provada **yüksek sesle** okunur; takılınan ya da katılımcının soru sorduğu her yer not edilip
  metin düzeltilir. Eğitim metnindeki üç arayüz sorusu (4.3) da burada cevaplanır.

---

## 8. Prova ve pilot (`P` kodu, prova cümle seti)

Katılımcılar ekip üyeleri olduğu için prova ve pilot da bir ekip üyesiyle yapılır. Asıl deney cümleleri provada kullanılırsa o kişi
kendi K oturumundan önce ölçülecek cümleleri görür. Bu yüzden prova ve pilotta **ayrı bir set** kullanılır:
`data/study/prova_sentences.json` (aynı yapı: 2+2 alıştırma, 2×10 ölçülen; derlemin eğitim kısmından, asıl cümlelerle 4+ harfli
ortak kelimesi yok, uzunlukları eşleşik; `backend/scripts/make_rehearsal_sentences.py`).

**Provadan önce** (sunucuyu yeniden başlatmak gerekmez; dosya her deneyin başında okunur):

```bash
cp data/study/prova_sentences.json data/study/sentences.json
```

- [ ] Durum çubuğuna `P` kodu yazıldı (`P01`, `P02`…). **Prova hiçbir zaman `K` koduyla yapılmaz.**
- [ ] Ekrandaki ilk alıştırma cümlesi prova setinden (A: "Rica ederim.", B: "Dişim ağrıyor."). Değilse dur, dosyayı kontrol et.

**Provadan hemen sonra:**

```bash
git restore data/study/sentences.json
```

- [ ] Bölüm 3'teki "asıl cümle dosyası yerinde" kontrolü yapıldı (`git status` boş, özet `55630ed3d54f`).
- [ ] Provada takılınan yerler, süreler ve 4.3'teki üç arayüz sorusunun cevabı not edildi; yönerge gerekiyorsa düzeltildi.

### 8.1 Ölçüm günü: önce ızgara, sonra θ (kurallar ölçümden önce yazıldı: 5 ve 9 Aralık)

Amaç: Deneyden önce ızgarayı (tuş boyutu, PR #28) ve ekranla dışlama eşiğini (θ) gerçek ölçümle seçmek. İki karar birbirine
bağlı: ızgara k'yı, k da θ'yı belirler. Bu yüzden ikisi **aynı gün, bu sırayla** yapılır. Bu günde **cümle yazılmaz**, deney
cümleleri ve sonuç ölçütleri (WPM, düzeltme, SUS) görülmez. Kişi başı yaklaşık 20 dakika, dört ekip üyesi `P01`–`P04`.

Düzen asıl oturumdaki gibi (3. bölümdeki kontrol listesi): dizüstünün kendi kamerası, bantla işaretli **45 cm** (18 Aralık kararı), kitaplardan çene dayanağı, `GAZE_SOURCE=webcam`, `.env`'de cetvelle ölçülmüş `SCREEN_WIDTH_CM`.

**Malzeme:** demo dizüstü (şarjda), mezura, maskeleme bandı, 3–5 kitap ve bir havlu, basılı iki tablo ve kalem. Dil modeli
gerekmez. `backend/.env`: `GAZE_SOURCE=webcam`, `SCREEN_DISTANCE_CM=45`, `SCREEN_WIDTH_CM=` (görüntü alanı, cetvelle). Ölçülen
kişi formu dolduramaz; formu başka biri tutar. Yüz ve ekran fotoğrafı çekilmez, yalnızca form fotoğraflanır.

**Adım 1 — Izgara (#28'deki kural, Berkay + Yusuf).** `?bakis&alan=uygulama` (4×3, ana uygulamanın tuş alanı) ile kişi başı
10 deneme. Gerekirse `?bakis&izgara=6x2&alan=uygulama` ile 10 deneme daha.

| Kod | 4×3 doğru / 10 | 6×2 doğru / 10 (gerekirse) |
|---|---|---|
| P01 | | |
| P02 | | |
| P03 | | |
| P04 | | |

Kural: 4×3'te **herkes** en az 8/10 ise ızgara değişmez; değilse 6×2'ye geçilir ve `layout.ts`'i Yusuf çevirir. Seçilen ızgarada
tuşun kısa kenarı (k) deney ekranında cetvelle ölçülür ve θ = atan((k/2)/45 cm) hesaplanır. (`?bakis` kalibrasyon hatasını
ölçmez, `validate: false`; hata Adım 2'de ölçülür.)

**Adım 2 — θ ve ekran (bu yönergenin 5 Aralık kuralı).** Adım 1'de seçilen ızgarayla `?deney` sayfasında kalibrasyon. Asıl
kuraldaki gibi kişi başı **en fazla 3 deneme** (ilk + 2 tekrar). Tek düzen: demo dizüstü (21 Aralık: harici monitör yok).

| Kod | Düzen | k (cm) | θ (°) | Deneme 1: ort / yatay / dikey (°) | Deneme 2 | Deneme 3 | θ'nın altına indi mi? |
|---|---|---|---|---|---|---|---|
| P01 | | | | | | | |
| P02 | | | | | | | |
| P03 | | | | | | | |
| P04 | | | | | | | |

Kural:

1. Dizüstünde 4 kişiden **en az 3'ü** 3 deneme içinde θ'nın altına iniyorsa: kalibrasyon dışlama kuralı K oturumlarında aynen
   uygulanır.
2. İnemiyorsa (21 Aralık, monitör adımının yerine): K oturumlarında **kimse dışlanmaz**. Kişi başı kabul edilen kalibrasyon hatası
   (derece ve ekranda cm) sonuçların yanında verilir, raporun sınırlılıklarında yazılır ve bu tablo rapora girer.
3. Bu iki kuraldan başkası uygulanmaz; sonuç görüldükten sonra kural değiştirilmez.

Neden "en az 3": 4 kişiden 2'si dışlanırsa A→B ve B→A sıralarından birer kişi kalabilir; bu durumda karşılaştırma anlamını yitirir.
Izgara doğruluğu ve kalibrasyon hatası sonuç ölçütü değildir. Bu yüzden ızgarayı, ekranı ve eşiği bunlara göre seçmek koşulların
karşılaştırmasını doğrudan etkilemez, ama kimin katılabileceğini belirler. İki tablo, kararlarla birlikte rapora girer.

