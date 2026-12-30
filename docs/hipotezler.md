# Ön Kayıt: Hipotezler, Ölçütler ve Analiz Planı

**Sorumlu:** Polat Elmas (Kişi 4 — deney ve yazım)
**Durum:** TASLAK. Ekip onayından sonra `main`'e birleştirilir ve `onkayit-v1` etiketi konur.
**Kayıt tarihi:** `onkayit-v1` etiketli commit'in tarihi.

> **Kural:** `onkayit-v1` etiketinden sonra 1–5. bölümler değiştirilmez. Her değişiklik en alttaki
> **Değişiklik günlüğü**ne tarih, gerekçe ve "veri görülmeden önce mi, sonra mı" bilgisiyle eklenir.
> Raporda ön kayıtlı analizler ile keşif amaçlı analizler ayrı başlıklarda verilir.

Bu dosya kodu tanımlamaz, kodun **neyi kanıt sayacağını** önceden sabitler. Ölçütlerin hesaplandığı yerler:
`backend/src/gaze_aac/evaluation/metrics.py`, `simulate.py`, `study.py` ve `study/protocol.py`.
Kod ile bu dosya ayrışırsa, veri toplanmadan önce biri düzeltilir.

İşaretler: **[EKİPLE]** ekipte anlaşılacak nokta ·
**[DOĞRULANACAK]** kaynağı henüz açılıp kontrol edilmedi.

---

## 0. Kapsam

İki ayrı çalışma vardır; her birinin **tek bir birincil hipotezi** vardır.

| | Çalışma A — Çevrimdışı simülasyon | Çalışma B — Kullanıcı testi |
|---|---|---|
| Soru | Türkçede hangi kısaltma şeması en iyi tuş tasarrufu–doğruluk dengesini verir? | Kısaltma sistemi, harf harf göz klavyesine göre yazma hızını artırır mı? |
| Gözlem birimi | Cümle | Katılımcı |
| Tasarım | 4 şema × 3 model × bağlamlı/bağlamsız = 24 koşul, aynı cümlelerle eşleştirilmiş; testler bunların 6'sını kullanır, koşu sırası 3.2'de | Denek içi, 2 koşul (A harf harf, B kısaltma), karşıt dengelemeli |
| Örneklem | Ayrılmış test kümesi: 295 cümle (doğrulama 291, eğitim 2.321; 11 Kasım derlemi). 11 Aralık'ta 300 kısa cümle eklendi (test 325, doğrulama 321, eğitim 2.561; PR #64); birincil sonuç yine ilk 295 cümleden, bkz. 3.2 | Proje ekibinin 4 üyesi (K01–K04); hipotez testi yok, betimsel |
| Kod | `python -m gaze_aac.evaluation.simulate` | `python -m gaze_aac.evaluation.study` |

---

## 1. Hipotezler

### 1.1 Çalışma A — Simülasyon

**H-A1 (birincil):** İnce ayarlı model, bağlamsız koşulda, **S4** (baş harf + ek sınıfı etiketi), **S1**'e (yalnızca baş harf)
göre cümle başına **daha az toplam seçim** gerektirir.

Gerekçe: Projenin özgün iddiası budur. Türkçede baş harf ekleri kaybettiği için S4'ün kısaltması başta daha uzun olsa da
düzeltme turları azaldığından toplamda daha az seçim gerekir.

> **Teknik plandaki ifade düzeltildi.** Planda (ve `schemes.py`'deki açıklamada) "S4 daha az tasarruf etse de toplam seçimi düşürür"
> deniyor. KSR toplam seçimden hesaplandığı için toplam seçim azalırsa KSR **artar**; ifade bu hâliyle kendiyle çelişir.
> Tutarlı hâli iki ölçütle kurulur: **nominal tasarruf** (`metrics.theoretical_savings`: her genişletme ilk denemede doğru
> olsaydı) ve **gerçekleşen KSR** (geri dönüşler dahil). Hipotez: S4'ün nominal tasarrufu S1'inkinden düşük, gerçekleşen
> KSR'si yüksek.

**Karar (Polat, 8 Kasım):** Birincil hipotez H-A1'dir. Değerlendirilen alternatifler: (a) yönsüz "şemalar arasında ilk-1
doğrulukta fark vardır"; (b) birincil hipotezi yalnızca Çalışma B'ye koymak. (b) seçilmedi: kullanıcı testi prototipin zamanında
hazır olmasına bağlı ve yalnızca 4 kişilik ekiple yapılacağı için hipotez testine uygun değil (Bölüm 3.4); o zaman projenin ön
kayıtlı birincil sonucu kalmaz. H-A1 tutmazsa bu da raporlanacak bir bulgudur.

**İkincil hipotezler (Holm düzeltmesiyle tek aile):**
- **H-A2:** S1 dört şema içinde en yüksek nominal tasarrufu, ama en düşük ilk-1 doğruluğu verir.
- **H-A3:** İnce ayarlı Turkish-Gemma, ince ayarsız (sıfır atış) Turkish-Gemma'dan daha yüksek ilk-1 doğruluk verir (S1, bağlamsız).
- **H-A4:** Diyalog bağlamı ilk-1 doğruluğu artırır (ince ayarlı model, S1).
  > Bağlam: 11 Kasım derlemindeki doğrulama ve test cümlelerinin **her** birinin `context` alanı var (11 Aralık'ta eklenen
  > 300 cümlede bağlam yok; bağlamlı koşul o 30 test cümlesinde bağlamsız koşulla aynıdır) (karşı tarafın o cümleden hemen önce
  > söylediği cümle; PR #19). Bu yüzden bağlamlı ve bağlamsız koşullar aynı cümlelerde, eşleştirilmiş ölçülür.
  > Bağlamlar üç türden karışık: cevabı güçlü ima eden, yalnızca konuyu veren ve genel ("Bir şey ister misin?").
  > **Sınırlılık:** Bağlamlar gerçek diyaloglardan kaydedilmedi, her cümle için ayrıca yazıldı. H-A4 "doğal diyalog
  > bağlamının" değil, "bu şekilde yazılmış bağlamın" etkisini ölçer. Bağlamın etkisi yalnızca bağlamla eğitilmiş
  > modelde (5 Aralık yeniden eğitimi) anlamlıdır; n-gram bağlamı kullanmaz.

**Yalnızca betimsel:** büyük API modeli (üst sınır; model adı, sürümü ve sorgu tarihi kaydedilir), n-gram (alt sınır), gecikme
ölçüleri, MRR. T9 (harf grubu) varyantı **keşif amaçlıdır**, ön kayıtlı değildir.

### 1.2 Çalışma B — Kullanıcı testi

> **Örneklem (karar, 20 Kasım):** Çalışma B yalnızca proje ekibinin 4 üyesiyle yapılır. 4 kişiyle eşleştirilmiş test ancak
> d_z ≈ 2,1 ve üstü etkileri yakalayabildiği için (Bölüm 3.4) **Çalışma B'de hipotez testi yapılmaz.** Aşağıdaki H-B1–H-B3
> beklenen yönlerdir; sonuçlar betimsel olarak raporlanır ve hiçbiri "doğrulandı" ya da "reddedildi" diye yazılmaz.
> Çalışma B'nin amacı sistemin gözle uçtan uca çalıştığını göstermek ve beklenen yönler hakkında ilk bulguyu vermektir;
> projenin birincil sonucu Çalışma A'dan (H-A1) gelir.

**H-B1 (beklenen yön):** B koşulunda (kısaltma + aday listesi) yazma hızı (`wpm`), A koşuluna (harf harf) göre **daha yüksektir**.
Plandaki "en az %30 artış" **beklenen etki** olarak yazılır; her katılımcının B/A oranı ayrı ayrı verilir.

**Diğer beklenen yönler:**
- **H-B2:** B koşulunun SUS puanı 68'in üstündedir.
- **H-B3:** B koşulunda cümle başına düzeltme sayısı (`duzeltme` = Sil + Geri) A'dan düşüktür.

**Yalnızca betimsel:** `study.py`'nin `karsilastirma.csv`'de p değeri verdiği ölçüler (`wpm`, `ksr`, `sure_s`, `secim`,
`duzeltme`, `yanlis_cikti`) dahil **hiçbir p değeri raporlanmaz**; raporda betimsel tablo olarak verilir. (`sure_s` ile `wpm` aynı şeyi ölçer; ikisini
ayrı "anlamlı bulgu" saymak çoklu karşılaştırma hatası olur.) Ayrıca: B koşulunda ilk-1 / ilk-5, kalibrasyon hatası, kısa anket
maddeleri (`k1`–`k5`), 2019 Türkçe webcam klavyesiyle (6,63 kelime/dk) dolaylı kıyas. Bu son kıyas **farklı düzenekle**
(gözlüğe takılı kamera) elde edildiği için kanıt değil bağlamdır.

**Kullanıcı testinin şeması: S1** (`data/study/sentences.json`, `"scheme": "S1"`). Simülasyon sonuçlarına bakılarak
değiştirilmez; "en iyi çıkanı seçtiniz" eleştirisini bu önler.

---

## 2. Ölçütlerin kesin tanımları

### 2.1 İki ayrı KSR (repodaki tanımlar)

| | Simülasyon KSR'si | Kullanıcı testi KSR'si |
|---|---|---|
| Formül | (1 − toplam_seçim / toplam_harf) × 100 | (1 − seçim / harf_harf_en_az_seçim) × 100 |
| Payda | `character_count`: boşluksuz harf sayısı, harf başına 1 seçim | `letter_by_letter_selections`: harf başına 2 seçim (grup + harf), kelime aralarında 1 Boşluk, sonda 1 Seslendir |
| Pay | Kısaltmanın seçimleri + açık yazılan kelimelerin fazladan harfleri + 1 aday seçimi | Arayüzdeki bütün seçimler (dwell ya da tıklama) |
| Sayılmayan | "Tamamla" ve "Seslendir" seçimleri (bütün şemalarda aynı olduğu için karşılaştırmayı etkilemez, mutlak KSR'yi yükseltir) | — |

İki KSR aynı tabloda karşılaştırılmaz (`docs/setup.md` de bunu söylüyor). H-A1'in ölçütü simülasyondaki **cümle başına toplam seçim**dir.

**Örnek — "Yarın hastaneye gitmek istemiyorum." (31 harf; arayüzde harf harf en az 66 seçim).** Değerler repodaki kodla (11 Kasım, Zemberek etiketleri, 8 etiket) hesaplandı:

| Şema | Kısaltma (`abbreviate`) | Kısaltma seçimi | Simülasyon KSR'si, ilk aday doğruysa |
|---|---|---|---|
| S1 | `y h g i` | 4 | %83,9 |
| S2 | `ya ha gi is` | 8 | %71,0 |
| S3 | `yn he gk im` | 8 | %71,0 |
| S4 | `y h g i-NEG+PROG+1S` | 7 | %74,2 |

**S4 etiket kümesi (karar verildi, PR #18 ve #20):** Simülasyon ve arayüz aynı **8 etiketi** kullanır: NEG, PAST, FUT, PROG,
Q, 1S, 2S, PLUR. Hal ekleri (DAT, LOC, ABL, ACC) arayüz ızgarasına sığmadığı için çıkarıldı. Bir kelimeye birden çok etiket
seçilebilir; etiketler hep `SUFFIX_TAGS` sırasında yazılır, geri kontrol sıraya bakmaz. Etiketler Zemberek'in bağlamlı
çözümlemesinden gelir (`nlp/morphology.py`); Zemberek'in tanımadığı kelimelerde kural tablosuna dönülür.
**S4'ün model sonuçları 5 Aralık'taki yeniden eğitimden önce rapora girmez:** şu anki model eski (12 etiketli, kural tabanlı)
S4 çiftleriyle eğitildi. Sınırlılık: hal ekleri etiketlenmediği için S4 Türkçedeki ek kaybının yalnızca bir kısmını telafi eder.

### 2.2 Simülasyondaki kullanıcı modeli (`simulate.simulate_case`)

Tur 1'de tam kısaltma girilir. Doğru cümle ilk 5 adayda yoksa sonraki her turda **cümlenin başından bir kelime daha açık
yazılır**. Tur sınırı yoktur (`max_rounds = 0`): doğru cümle bulunana ya da bütün kelimeler açık yazılana kadar devam
edilir.

**Maliyet kuralları (karar verildi, PR #20):**
- Bulunan cümle: o ana kadar girilen seçimler (kısaltma + açık yazılan kelimelerin fazladan harfleri) + 1 aday seçimi.
- Bulunamayan cümle: son denemeye kadar girilen seçimler **boşa gitmiş** sayılır ve cümle baştan harf harf yazılır
  (maliyet = girilen seçimler + harf sayısı). Son denemede bütün kelimeler açık yazılmışsa cümle zaten yazılmıştır; maliyet
  = girilen seçimler + 1 (seslendirme).
- Bu kurallar altında bir cümlenin KSR'si negatif olabilir (kısaltma denemesi harf harf yazmaktan pahalıya gelmiş demektir).
  Negatif değerler kırpılmaz, olduğu gibi raporlanır.

**Tur sınırı (karar verildi, Taha, 20 Kasım, PR #29):** Önceki 5 turluk sınır (`max_rounds = 5`), 4 kelimeden uzun
cümlelerde (doğrulama kümesinin %32'si) bütün kelimeler açılmadan denemeyi kesiyor ve cümleyi baştan harf harf yazdırıyordu.
n-gram ile doğrulama kümesinde bu kural tek başına KSR'yi yaklaşık 20 puan değiştirdi (S1: %−12,9 → %9,3); yani sonucu
modelden çok kural belirliyordu. Sınır kaldırıldı. Bu durumda "bulunamayan cümle" kuralının ilk maddesi (boşa giden
seçimler + harf harf yazım) yalnızca `--max-rounds N` ile sınır konduğunda devreye girer; ana analizde her cümle ya
bulunur ya da bütün kelimeleri açık yazılıp seslendirilir. Parametre bu dosyayla birlikte dondurulur.

**Doğru cümle eşleşmesi:** `tokenize` ile normalleştirme (Türkçe küçük harf, noktalama yok, tek boşluk) sonrası birebir eşleşme.
Simülasyon ve kullanıcı testi aynı kuralı kullanır (`protocol.normalize_sentence`). Anlamca yakın cümle doğru sayılmaz.

**Üretim belirlenimci olmalı:** Aynı girdi her koşuda aynı adayları vermeli (ışın araması ya da sabit tohum). CSV'nin yanına
commit hash, model/adaptör sürümü ve kütüphane sürümleri yazılır.

### 2.3 Doğruluk

- **İlk-1 / ilk-5 / MRR:** Yalnızca **ilk denemede** (tam kısaltmayla, kelime açık yazılmadan) doğru cümlenin 1. sırada /
  ilk 5'te olduğu cümlelerin oranı (karar verildi, PR #20; `CaseResult.first_rank`).
- **Bulunma oranı:** Herhangi bir denemede bulunan cümlelerin oranı (CSV'de `bulunan`). Betimseldir; sonraki denemelerin
  maliyeti KSR'ye yansır.
- Geri kontrol (kısaltması uyuşmayan adayı atma) ve bir ek istek (`EXPANDER_MAX_REFILLS=1`) bütün koşullarda aynı uygulanır.
  Dilbilgisi süzgeci (`plausibility.py`) ve derlem önerileri yalnızca etkileşimli sistemdedir; simülasyonda kullanılmaz
  (`simulate.py`, 23 Aralık düzeltmesi: önceki "morfolojik filtre" ifadesi kodla uyuşmuyordu).

### 2.4 Kullanıcı testi ölçütleri (`study.py`)

- **`wpm`** = (karakter − 1) / saniye × 60 / 5. Karakter: noktalamasız hedefin boşluk dahil uzunluğu. Süre: ilk seçimden doğru
  seslendirmeye kadar (hedefi okuma süresi girmez). Tanım, metin girişi literatüründeki standart WPM tanımıdır
  (Wobbrock, 2007, "Measures of Text Entry Performance", Denklem 3.1; künye ve sayfalar 47–74, bölüm PDF'inden doğrulandı,
  PR #38). Tek fark: noktalama sayılmaz, çünkü arayüzde noktalama tuşu yoktur. "5 karakter = 1 kelime" uzlaşımı Türkçede de kullanılır, aksi hâlde İngilizce çalışmalarla karşılaştırılamaz;
  sınırlılık olarak yazılır.
- **Görev:** Kopyalama. Hedef cümle gösterilir; cümle ancak hedefle eşleşen seslendirmeyle biter (tam düzeltme koşulu).
  Düzeltme maliyeti böylece WPM'in içindedir.
- **`duzeltme`:** Sil + Geri seçimleri. **`yanlis_cikti`:** hedefle eşleşmeyen seslendirme.
- **Kalibrasyon hatası:** Kalibrasyon modeline **girmeyen** doğrulama noktalarında (ızgaraya denk gelmeyen 4–8 nokta) ölçülen
  ortalama açısal hata, derece. Kalibrasyonun kendi eğitim noktalarındaki hata kullanılmaz: o, modelin noktaları ezberleyip
  ezberlemediğini ölçer, gerçek hatayı değil.
  **[EKİPLE — Berkay, Yusuf]** `fit_calibration` şu an hatayı eğitim noktalarından hesaplıyor (Berkay'ın notu,
  `docs/oneri-canli-bakis-mesaji.md`). Dışlama kuralı (Bölüm 5) ancak `calibration_sample` mesajına `purpose: "fit" | "validate"`
  alanı eklenip `mean_error_deg` yalnızca doğrulama noktalarından hesaplandığında uygulanabilir. Kalibrasyon ekranı bu ayrımla
  yazılmadan hiçbir K oturumu başlamaz.
  **Karşılandı (26 Aralık):** Hata, #51'den (4 Aralık) beri tarayıcıda, modele girmeyen 6 doğrulama noktasında
  (`VALIDATION_POINTS`) hesaplanıyor. Sunucudaki `fit_calibration` hiçbir sayfadan çağrılmıyor (K1-a, 6 Aralık).
- **SUS:** `study.sus_score` (tek maddeler yanıt − 1, çift maddeler 5 − yanıt, × 2,5). Geçerlik çalışması yapılmış Türkçe sürüm
  kullanılır; kendi çevirimiz kullanılmaz: SUS-TR (Demirkol ve Şeneler, 2018, *Uşak Üniversitesi Sosyal Bilimler Dergisi*
  11(3), 237–253). 10 maddesi 10 Kasım'da yayımlanan Tablo A2 ile karakter karakter karşılaştırıldı ve birebir aynı;
  `data/study/anket_formu.md`.

---

## 3. Analiz planı

### 3.1 Genel

- Hipotez testleri yalnızca **Çalışma A**'da yapılır; Çalışma B betimseldir (Bölüm 1.2).
- α = 0,05, **çift yönlü**. Birincil hipotez (H-A1) düzeltmesiz; ikinciller (H-A2–H-A4) tek aile olarak **Holm** düzeltmesiyle.
- Her testte etki büyüklüğü ve %95 güven aralığı raporlanır.

### 3.2 Çalışma A

Aynı cümleler bütün koşullarda kullanıldığı için karşılaştırmalar **eşleştirilmiş**tir. Veri ikili (doğru/yanlış) ya da sayım
olduğu için Shapiro-Wilk/t-testi kullanılmaz.

| Hipotez | Veri | Test | Etki büyüklüğü |
|---|---|---|---|
| H-A1 | Cümle başına toplam seçim, S4 vs S1 | Wilcoxon işaretli sıralar | Eşleştirilmiş sıra-iki serili korelasyon; medyan fark, bootstrap %95 GA |
| H-A2, H-A3, H-A4 | İlk denemede ilk-1 doğru/yanlış | Kesin McNemar | Oran farkı, %95 GA |

**Testlerin ayrıntısı (23 Aralık, Polat; test kümesi açılmadan ve analiz kodu yazılırken):**
- **Küme:** H-A1 gibi **H-A2–H-A4 de ilk 295 test cümlesinde** test edilir (gerekçe aşağıda, "Derlem genişlemesi"). 325 cümle
  ve yalnızca yeni 30 cümle betimsel tabloda verilir, test edilmez.
- **H-A2:** İnce ayarlı model, bağlamsız. S1'in ilk-1'i S2, S3 ve S4'le ayrı ayrı kesin McNemar ile karşılaştırılır (3 test).
  H-A2, üç karşılaştırmanın üçünde de S1 daha düşük ve düzeltilmiş p < 0,05 ise desteklenir. "En yüksek nominal tasarruf"
  kısmı koddan hesaplanır (`theoretical_savings`), test edilmez.
- **H-A3:** S1, bağlamsız; sıfır atış ile ince ayarlı. **H-A4:** İnce ayarlı, S1; bağlamsız ile bağlamlı.
- **Holm ailesi:** H-A2'nin 3 testi + H-A3 + H-A4 = **5 p değeri**.
- **Wilcoxon (H-A1):** Farkı sıfır olan cümleler testten çıkarılır (`zero_method="wilcox"`, scipy varsayılanı); sayıları
  raporlanır. Etki büyüklüğü sıfır olmayan farkların sıralarından hesaplanır.
- **Güven aralıkları:** Medyan fark (H-A1) ve oran farkı (H-A2–H-A4) için aynı yüzdelik bootstrap: cümleler üzerinden
  10.000 yeniden örnekleme, tohum 42.
- **Kod:** `python -m gaze_aac.evaluation.hypotheses_a` (`backend/src/gaze_aac/evaluation/hypotheses_a.py`). Kilit
  commit'inde bulunur; birincil küme `--primary-corpus` ile commit `4795668`'deki derlemden kurulur ve
  `--expect-primary 295` ile denetlenir.

Bootstrap: cümleler üzerinden 10.000 yeniden örnekleme, sabit tohum. Eşleştirilmiş testler `simulate.py`'nin özet CSV'nin
yanına yazdığı **cümle başına** dosyayı (`<out>_cumleler.csv`; `cumle_no`, `secim`, `ilk_sira`, `ilk1`, `ilk5`,
`bulunan_tur`) kullanır (PR #29). `cumle_no` değerlendirme dosyasındaki satır sırasıdır ve bütün koşullarda aynıdır.

**Hangi küme:** Simülasyon şu an doğrulama kümesinde (291 cümle) ölçüyor. 15 Aralık sonuçları doğrulama kümesinden gelir. Kod ve model
dondurulduktan sonra (commit hash kaydedilir) ayrılmış test kümesi (295 cümle) **bir kez** çalıştırılır; rapordaki asıl
sayılar odur (onaylandı, Taha, 20 Kasım). **Zaman (21 Aralık):** son savunma 31 Aralık'ta olduğu için "Ocak'ta" yerine: ön kayıt kilitlendikten (`onkayit-v1`) sonra, kilit commit'indeki kod ve modellerle, savunmadan önce (en geç 29 Aralık) bir kez, Taha çalıştırır; çalıştırma komutu ve çıktının özeti değişiklik günlüğüne yazılır. Sonrasında hiçbir ayar, istem ya da model değişmez; değişirse yeni sonuç ek analiz sayılır.

**Test koşusunun ortamı ve sırası (25 Aralık, Taha; test kümesi açılmadan):** Test kümesi Colab'da, T4 GPU'da,
`notebooks/test_kosusu_colab.ipynb` defteriyle (`ASAMA = "test"`) ve kilit commit'indeki kodla koşulur. Bütün koşullar aynı
GPU türünde ve aynı kütüphane sürümleriyle koşulur. Defter bir fark görürse durur.
- **Modeller:**
  - Sıfır atış: `ytu-ce-cosmos/Turkish-Gemma-9b-v0.1` (revizyon `1bbe9f19a26a`), 4 bit (`hf_local`).
  - İnce ayarlı: aynı taban model ve v3 LoRA adaptörü (`hf_local+lora`). Eğitim commit'i `7cc4f977233e`, en iyi epoch 1
    (`checkpoint-945`), `adapter_model.safetensors` özeti `b4f3a37a6621`.
  - Çalışma B'deki GGUF (`9cc22f483602`), bu adaptörün taban modelle birleştirilip Q4_K_M'e nicelenmiş hâlidir.
  - Çalışma A'da llama.cpp kullanılmaz, çünkü paralel isteklerde aynı girdiye farklı aday veriyor: aynı 30 doğrulama cümlesi
    iki koşuda 7 ve 4 isabet verdi.
- **Ortam (kilitten önceki deneme, 25 Aralık):** Tesla T4, CUDA 13.0, Python 3.13, torch 2.14.1, transformers 5.24.1, peft
  0.22.0, bitsandbytes 0.51.0, accelerate 1.16.0. Test aşamasında son dört kütüphane bu sürümlere sabitlenir.
- **Üretim:** Işın araması (`--decoding beam`, 5 ışın), aday sayısı 5, en çok 24 belirteç, `max_rounds = 0`,
  `EXPANDER_MAX_REFILLS=1`. Ek istek örnekleme yapar, ama tohumu sabittir. Kilitten önceki denemede aynı girdi aynı sonucu
  verdi (8/8 cümle).
- **Koşu sırası:**
  1. Bigram, 4 şema × 2 bağlam.
  2. Testlerin kullandığı 6 koşul: ince ayarlı S1, S4, S2 ve S3 bağlamsız; ince ayarlı S1 bağlamlı; sıfır atış S1 bağlamsız.
  3. Zaman kalırsa betimsel tablonun kalan 10 koşulu, bu sırayla: ince ayarlı S2, S3, S4 bağlamlı; sıfır atış S1 bağlamlı;
     sıfır atış S2, S3, S4 bağlamsız; sıfır atış S2, S3, S4 bağlamlı.

  Testlerin kullandığı 6 koşul her durumda tamamlanır. 29 Aralık'a kadar bitmeyen betimsel koşullar Tablo 4.1'de
  "koşulamadı" diye yazılır. Hiçbir koşul sonuca bakılarak atlanmaz ya da yinelenmez.

  Gerekçe: Kilitten önceki denemede T4'te bir istek ince ayarlı modelde 7,9 sn, sıfır atışta 6,6 sn sürdü. Yani bir koşul
  yaklaşık 2,5–3 saat, 6 test koşulu yaklaşık 16 saat, 16 model koşulunun hepsi ise yaklaşık 42 saat sürüyor. Savunma 31
  Aralık'ta.
- **Bağlantı koparsa:** Biten koşullar yeniden koşulmaz, yarım kalan koşul baştan koşulur. Üretim belirlenimci olduğu için
  sonuç değişmez. Kopmalar değişiklik günlüğüne yazılır.
- **Kayıt:**
  - `komutlar.jsonl`: her koşulun komutu, süresi, GPU'su, kütüphane sürümleri ve indirdiği taban model revizyonu.
  - `kosu_bilgisi.json`: commit, test kümesi özeti, adaptör ve taban model özeti, çıktı dosyalarının özetleri.

**Derlem genişlemesi (11 Aralık, PR #64):** 300 sık kullanılan kısa cümle (1–4 kelime) eklendi ve kümeleri sabitlendi: 240 eğitim,
30 doğrulama, 30 test. Eski 2.907 cümlenin hiçbiri küme değiştirmedi. Bu cümleler ön kayıt yazıldıktan **sonra** ve doğrulama
sonuçlarının bir kısmı görüldükten sonra seçildiği için (sık söylenen, kısa cümleler; amaç anlamca garip önerileri azaltmak) birincil
H-A1 testi ön kayıttaki **ilk 295 test cümlesinde** yapılır. Tanım: #64'ten önceki derlemde (`data/corpus/aac_sentences.jsonl`, commit `4795668`)
de bulunan test cümleleri; yeni 300 cümle dosyanın sonuna eklendi (satır 2.908–3.207). 325 cümlenin tamamı ve yalnızca yeni 30 cümle ek olarak raporlanır.
Doğrulama karşılaştırmaları (v2 / v3) eski 291 doğrulama cümlesinde yapılır.
23 Aralık'taki v2/v3 karşılaştırması bu kurala tam uymadı. Karşılaştırma doğrulama kümesinin ilk 100 cümlesinde (70 eski,
30 yeni kısa cümle) ve demo dizüstünde llama.cpp ile yapıldı. Yalnızca eski 70 cümlede ilk-1: bağlamlı v2 9, v3 7;
bağlamsız v2 3, v3 2. İlk-5: bağlamlı 12 ve 11; bağlamsız 4 ve 5. Sonuç değişmiyor: fark anlamlı değil ve model bu
karşılaştırmaya göre seçilmedi.

### 3.3 Çalışma B

**Hipotez testi yapılmaz** (4 katılımcı; Bölüm 3.4). Raporlananlar:

- **Katılımcı başına tablo:** Her katılımcı için A ve B koşullarının ortalama `wpm`'i, B/A oranı, `duzeltme`, atlanan cümle sayısı
  ve SUS puanı. 4 kişide ortalama tek başına yanıltıcı olabileceği için her satır ayrı verilir.
- **Özet:** Koşul başına ortalama, en küçük ve en büyük değer; 4 katılımcıdan kaçında B'nin A'dan hızlı olduğu.
- **H-B2:** SUS puanları tek tek ve ortalaması; 68 yalnızca karşılaştırma noktası olarak verilir.
- **Atlanan cümleler:** Atlanan cümleler ana tabloda ortalamaya girmez. Atlamalar daha çok yavaş koşulda (büyük olasılıkla A)
  olacağı için bu, o koşulun hızını olduğundan iyi gösterir. Bu yüzden `wpm` bir kez de atlanan her cümleye **180 sn** (atlama
  sınırı) verilmiş hâliyle hesaplanır; iki tablo birlikte verilir ve koşul başına atlama sayısı yazılır.
- **Bakış boşluğu (K3, 7 Aralık):** Kamera modunda tarayıcı, kırpışta ya da baş kalibrasyon aralığının dışındayken bakış örneği
  göndermez. Bu bekleme deneme süresine (dolayısıyla `wpm`'e) girer ama kayıtta etiketi yoktur. Kayıttaki ~30 Hz'lik `gaze`
  olaylarında **200 ms'den uzun** aralıklar, `wpm`'in süre penceresi içinde (ilk seçimden cümlenin bitişine) toplanır ve koşul
  başına deneme süresinin **yüzdesi** olarak katılımcı tablosuna yazılır (`bosluk_yuzde_A/B`). Bu değer bir üst sınırdır: boşluğun
  sebebi (kırpış, baş, yüz bulunamadı, kare kaybı) ayrılamaz. `wpm` bu süreden **düzeltilmez**, çünkü kırpış ve baş hareketi
  sistemin gerçek kullanımının parçasıdır; yalnızca raporlanır ve sınırlılıklarda yorumlanır. Denemede hiç bakış örneği yoksa
  (fare modu, tıklama) değer boş kalır.
- `study.py`'nin ürettiği p değerleri ve etki büyüklükleri rapora konmaz.

### 3.4 Güç

Eşleştirilmiş t-testi, α = 0,05, çift yönlü, %80 güç için tespit edilebilecek en küçük etki (scipy ile hesaplandı):

| n | 15 | 12 | 10 | 4 (ekip içi pilot) |
|---|---|---|---|---|
| En küçük d_z | 0,78 | 0,89 | 1,00 | 2,13 |

Çalışma B 4 kişiyle yapılacağı için (20 Kasım kararı) en küçük tespit edilebilir etki d_z ≈ 2,13; bu, gerçekçi bir etki
büyüklüğü değildir. Bu yüzden Çalışma B'de hipotez testi yapılmaz (Bölüm 1.2 ve 3.3). Tablo, kararın gerekçesi olarak korunur.

---

## 4. Deney tasarımı (`study/protocol.py`)

- **Koşullar:** A harf harf (aynı arayüz, aynı ızgara, dil modeli yok), B kısaltma + aday listesi (S1). Dwell süresi iki koşulda da
  **700 ms** (`DWELL_MS`), hedef boyutu, kamera (dizüstünün kendi kamerası) ve baş sabitleme düzeni aynı (21 Aralık; `docs/oturum-yonergesi.md` 3).
- **B'nin aday listesi (karar, 1 Aralık):** Adayları yalnızca ince ayarlı model üretir. Ana uygulamadaki derlem önerileri
  (`phrasebook.py`, eğitim kümesinden en fazla 2 hazır cümle listenin başına) deney ve provalarda **kapalıdır**:
  `EXPANDER_PHRASEBOOK_SLOTS=0`. Gerekçe: deney cümleleri bilerek derlemin dışında tutulduğu için bu yerler deneyde hiçbir
  zaman doğru cümleyi veremez; açık kalsa B'yi sistematik olarak yavaşlatır ve ölçülen şey modelin değil önerilerin etkisi
  olur. Dilbilgisi süzgeci (`plausibility.py`) ve model olasılığıyla sıralama (#45–#47) sistemin parçası olarak **açıktır**;
  ayarları ve yüklü model dosyası (`LLAMACPP_MODEL`) her oturumun not formuna yazılır ve oturumlar arasında değişmez.
- **B'nin modeli (karar, 20 Aralık):** v3 (genişletilmiş derlemle ince ayar) ölçüm gününden önce eğitilmiş ve demo bilgisayarında
  çalışıyorsa v3, değilse v2 (`turkish-gemma-aac-v2-Q4_K_M.gguf`) kullanılır. Seçimi Taha yapar; dosya adı ve SHA-256 özetinin ilk
  12 hanesi kilit commit'inde bu satıra yazılır. K oturumları v3'ü beklemez; oturumlar başladıktan sonra model değişmez.
  Seçilen model: v3, `turkish-gemma-aac-v3-Q4_K_M.gguf` (özet: `9cc22f483602`).
- **Katılımcılar:** Proje ekibinin 4 üyesi, `K01`–`K04`. Kodlar oturumdan önce kurayla dağıtılır.
- **Sıra:** Katılımcı kodundan çıkar: tek numara A→B, çift numara B→A; yani 2 kişi A→B, 2 kişi B→A. Deneyi yürüten seçmez.
  Dışlanan ekip üyesinin yerine kimse alınmaz; denge bozulursa raporlanır.
- **Deneyi yürüten:** Oturumları Polat yürütür. Oturumu yürüten kişi hedef cümleleri ekranda gördüğü için **Polat'ın kendi K
  oturumu ilk yapılır** ve cümleleri zaten hazırlamış olan Taha yürütür; böylece cümleleri önceden gören kişi sayısı artmaz.
- **Prova ve pilot:** Fare provası, kamera provası ve 1 kişilik pilot `P` koduyla ve **ayrı bir cümle setiyle**
  (`data/study/prova_sentences.json`; `backend/scripts/make_rehearsal_sentences.py`) yapılır. Bu set derlemin eğitim kısmından,
  asıl cümlelerle 4+ harfli ortak kelimesi olmadan ve uzunluk bakımından eşleştirilerek seçildi. Asıl cümle dosyasının özeti
  `55630ed3d54f`; her K oturumundan önce bu özet kontrol edilir.
  Okunacak metinler sabittir (`docs/oturum-yonergesi.md`).
- **Ekip içi testin bilinen yanlılıkları (sınırlılık olarak raporlanır):** Katılımcılar sistemi geliştirdi; arayüzü, şemaları ve
  derlemi tanıyor. Deney cümlelerini (`data/study/sentences.json`) önceden görmüş olabilirler; bu özellikle B koşulunda adayları
  tanımayı kolaylaştırır. Ekip üyeleri kendi oturumlarından önce bu dosyayı açmaz ve cümleleri konuşmaz; kimin önceden
  gördüğü not formuna yazılır.
- **Serbest deneme:** Kalibrasyondan sonra, iki koşulda ortak olan becerilerle (grup/harf seçme, Sil) 2 dakikalık deneme; deney
  cümlelerinde geçmeyen bir kelimeyle.
- **Cümle setleri:** 1. blok hep 1. seti, 2. blok hep 2. seti alır; böylece her koşul katılımcıların yarısında bir seti görür.
  Her koşul 2 alıştırma cümlesiyle açılır, ardından 10 ölçülen cümle gelir.
- **Set dengesi (kontrol edildi):** 1. set 39 kelime / 248 karakter, 2. set 38 kelime / 249 karakter.
- **Sızıntı:** Deney cümleleri ve yakın biçimleri derlemde yok; `build_corpus` bunu her derlemede kontrol ediyor (PR #17).
  Test kümesinde de eğitimdeki bir cümlenin yakın biçimi bulunmaz (anlam grupları birlikte sabitlenir, PR #14).
- **Oturum:** onam ve demografi → 5 dk eğitim → kalibrasyon → 2 dk serbest deneme → blok 1 → 2 dk mola (blok 1 B ise SUS-TR
  burada) → yeniden kalibrasyon → blok 2 → blok 2 B ise SUS-TR, sonra k1–k5. 40–45 dk (`docs/oturum-yonergesi.md` 1).
- **Kod:** `sentences.json`'un özeti (`materials`) her kayda yazılır; katılımcılar arasında değişirse `check_sessions` uyarır.
  Bu dosya `onkayit-v1`'den sonra değiştirilmez.

---

## 5. Katılım ve dışlama kuralları (veri görülmeden önce yazıldı)

**Örneklem:** Yalnızca proje ekibi (danışmanla 20 Kasım'da kararlaştırıldı). Dışarıdan katılımcı eklenmesi danışmanla yeniden
görüşülür ve bu dosyaya değişiklik günlüğüyle işlenir. Her katılımcıdan aydınlatılmış onam formu alınır; onam imzalanmadan hiçbir
kayıt başlamaz.

**Katılım:** 18 yaş ve üzeri; anadili Türkçe; normal ya da düzeltilmiş görme; bilinen nörolojik ya da göz hareketi bozukluğu yok;
aydınlatılmış onam formunu imzalamış.

**Gözlük (karar, 8 Kasım):** Gözlüklü katılımcılar alınır; durum `katilimcilar.csv`'deki `gozluk_lens` sütununa yazılır ve
betimsel raporlanır. Gerekçe: dışlamak örneklemi daraltır. Gözlük camı yansımasının MediaPipe iris tespitini bozup bozmadığı
**[DOĞRULANACAK]**; ölçmedik.

**Kalibrasyon:** Doğrulama hatası eşiği aşarsa en fazla **2 kez** yeniden kalibrasyon yapılır. Üçüncüde de aşarsa katılımcı **her
iki koşuldan** dışlanır (denek içi tasarımda tek koşulda tutulamaz).

**Eşik (karar, 21 Kasım; 8 Kasım'daki sabit 2,5°'nin yerine; mesafe 18 Aralık'ta 45 cm'e güncellendi, aşağıdaki değişiklik günlüğüne bakın):** Eşik, kullanılan ızgaradaki bir tuşun boyutundan türetilir:

> **θ = atan( (k / 2) / 45 cm )**, k = tuşun kısa kenarı (cm), deney ekranında cetvelle ölçülür.

Izgara, Berkay ve Yusuf'un karar belgesindeki ölçüm kuralıyla seçilir (`docs/oneri-canli-bakis-mesaji.md`, Bölüm 3; PR #28).
θ 0,1°'ye yuvarlanır ve ızgara seçilince değişiklik günlüğüne "formülden hesaplandı" diye yazılır; bu bir sapma sayılmaz.
Izgara seçilip θ yazılmadan hiçbir K oturumu başlamaz.
Gerekçe: Katılımcı, sistemi kullanamadığı için dışlanmalı; kullanılabilirliği de tuşun boyutu belirler. Bakış hatası tuşun yarı
boyunu aşınca bakış ortalamada tuşun dışına düşer ve ölçülen WPM sistemi değil kalibrasyonu yansıtır. Sabit 2,5° bu ilişkiyi yok
sayıyordu: 4×3 ızgarada (tuşun yarı yüksekliği ≈ 1,9 cm) formül 60 cm'de ≈ 1,8°, 45 cm'de ≈ 2,4° verir; ekip ölçümleri 60 cm'de
1,8–4,5° idi (Taha, 13 Kasım; tek kişi). Daha büyük tuşlar seçilirse eşik kendiliğinden gevşer.
**Mesafe eşiği ekranda gevşetmez (20 Aralık):** Hata da θ da aynı mesafeyle dereceye çevrilir; küçük açılarda kural, ekrandaki
bakış hatasının tuşun yarı boyundan (k/2) küçük olmasına denktir ve mesafeden bağımsızdır. 45 cm'de θ'nın derece olarak büyümesi
tek başına kimseyi içeri almaz; 45 cm'deki iyileşme ancak takibin kendisi iyileştiyse (yüz kamerada daha büyük) gerçektir. Bu
yüzden kalibrasyon hatası raporda derecenin yanında ekrandaki santimetre olarak da verilir.
**Not (28 Kasım, açık soru):** k, deneyin yapılacağı ekranda **ana uygulamadaki** tuştan ölçülür, `?bakis`'ten değil: ana
uygulamada ızgara ekranın alt %62'sini kapladığı için (`layout.ts`, `GRID_AREA`; PR #42) tuş yüksekliği ekran yüksekliğinin
≈ 0,199'u, `?bakis`'te 1/3'ü. 16:9 ekranda hesapla (ölçülmedi), 60 cm → 45 cm: 14" → θ ≈ 1,7° → 2,2°, 15,6" → ≈ 1,8° → 2,5°,
24" → ≈ 2,8° → 3,8°. Yukarıdaki 1,9 cm örneği 15,6" ekrandaki ana uygulamayla uyumlu. Eşik ekip ölçümlerinin alt ucunda kaldığı için ön kayıt, ekran / ızgara
alanı ya da kural ekiple konuşulmadan kilitlenmez.
**Nasıl karar verilecek (5 Aralık):** Ekran ve eşik, ölçümden önce yazılmış bir kuralla seçilir: dört ekip üyesinin `P` kodlu
kalibrasyon provası ve karar kuralı `docs/oturum-yonergesi.md` Bölüm 8.1'de. 9 Aralık: aynı gün önce ızgara (PR #28'in
4×3 / 6×2 kuralı), sonra seçilen ızgarayla θ sınanır; ızgara k'yı, k da θ'yı belirlediği için sıra budur. Yusuf'un 2 Aralık ölçümünde (dizüstü, θ = 1,9°)
3 denemenin 2'si eşiği aştı; hatanın çoğu dikeydi (PR #51).
**Düzen ve yedek kural (21 Aralık, ölçümden önce):** Harici kamera, çene desteği ve harici monitör bulunamadı. Ölçüm günü ve
K oturumları **demo dizüstünün kendi kamerasıyla** ve basit bir baş sabitleme düzeniyle yapılır (tekerleksiz sandalye, bantla
işaretlenmiş 45 cm, kitaplardan çene dayanağı; ayrıntı `docs/oturum-yonergesi.md` 3). Monitör olmadığı için 8.1'deki
"dizüstü tutmazsa monitör" adımı düşer. Yerine: dizüstünde 4 kişiden en az 3'ü θ'nın altına inerse yukarıdaki dışlama kuralı K
oturumlarında aynen uygulanır. İnemezse K oturumlarında **kimse dışlanmaz**; kişi başı kabul edilen kalibrasyon hatası (derece ve
ekranda cm) sonuçların yanında verilir ve raporun sınırlılıklarında yazılır. Gerekçe: Çalışma B dört ekip üyesiyle betimseldir;
iki kişi dışlanırsa A→B ve B→A sıralarından birer kişi kalır ve geriye karşılaştırılacak bir şey kalmaz.
`study.py` dışlamayı şu an uygulamıyor; analizden önce eklenecek ya da elle uygulanıp gerekçesiyle raporlanacak.

**Diğer kurallar:**
- Teknik arıza (çökme, kamera kopması) nedeniyle bir blokta ölçülen cümlelerin yarısından fazlası tamamlanamazsa katılımcı dışlanır;
  arıza kayıtla belgelenir.
- Bir cümle **3 dakikada** bitmezse deneyi yürüten onu atlar (`skipped`). Atlananlar ortalamaya girmez, ayrı sayılır.
- Onamını geri çeken katılımcının verisi silinir.
- **Uç değer temizliği yapılmaz.** Yukarıdakiler dışında hiçbir veri çıkarılmaz. Dışlanan katılımcı sayısı ve nedenleri raporlanır.
- Asıl oturumlar `K01`–`K04` kodlarıyla kaydedilir. Provalar (fareyle 25 Kasım, kamerayla 8 Aralık) ve denemeler `P` kodlarıyla
  kaydedilir; `study.py` yalnızca `K` kodlarını okuduğu için analize girmez. Prova yapan ekip üyesi sonra kendi `K` oturumuna da
  katılır; provadaki alıştırma etkisi sınırlılık olarak yazılır.

**Veri koruma:** Kamera görüntüsü ve 478 noktalı yüz ağı yazılmaz; yalnızca zaman damgaları, bakış tahminleri (ekran konumu) ve
seçim olayları kaydedilir. Öznitelik vektörü tarayıcıda kalır, kayda yazılmaz (K2g, 6 Aralık). `data/sessions/` repoya girmez.
Ad–kod eşleşmesi repoda değil, ayrı ve şifreli bir dosyada durur.
Tam yüz ağını (478 nokta) kaydeden `?olcum` sayfası yalnızca **ekip içi** göz takibi ölçümleri (17 Kasım raporu) içindir;
katılımcılarla kullanılmaz ve kayıtları repoya girmez.

---

## Değişiklik günlüğü

| Tarih | Bölüm | Değişiklik | Gerekçe | Veri görülmeden önce mi? |
|---|---|---|---|---|
| 2026-11-08 | 1.1, 5 | İlk taslak; birincil hipotez (H-A1), kalibrasyon eşiği (2,5°) ve gözlük kuralı kararlaştırıldı | — | Evet (veri yok) |
| 2026-11-11 | 0, 1.1, 2.1–2.4, 3.2, 4, 5 | PR #14–#20 sonrası güncelleme: S4'te 8 etiket ve Zemberek; bulunamayan cümlenin maliyeti; ilk-1 yalnızca ilk denemeden; bağlam alanı; sızıntı denetimi; küme boyutları. Kalibrasyon hatası doğrulama noktalarından tanımlandı; `?olcum` ekip içiyle sınırlandı. | Kodda verilen kararları ön kayda işlemek; Berkay'ın eğitim noktası hatası notu; etik kurul durumu (askıda) eklendi | Evet (simülasyonun yalnızca n-gram doğrulama sonuçları görüldü; model ve test sonuçları görülmedi) |
| 2026-11-17 | 3.3, 4 | Atlanan cümleler için 180 sn duyarlılık analizi; dışlananın yerine eşit sıra kuralı; tek deneyi yürüten; 2 dk serbest deneme | Oturum yönergesi (PR #22) yazılırken çıkan tasarım kararları | Evet (katılımcı verisi yok) |
| 2026-11-20 | 5 | Etik kurul: "askıda" yerine "gerekmiyor" (danışman, 20 Kasım, sözlü; yazılı teyit istenecek) | Danışmanın kararı | Evet (katılımcı verisi yok) |
| 2026-11-20 | 1.1, 2.2, 3.2 | Tur sınırı kaldırıldı (`max_rounds = 0`); cümle başına CSV tanımlandı; test kümesinin Ocak'ta bir kez çalıştırılması onaylandı; 1.1'deki etik onay gerekçesi düzeltildi | Taha'nın kararları (PR #29) | Evet (yalnızca n-gram doğrulama sonuçları görüldü; karar o karşılaştırmaya dayanıyor. İnce ayarlı modelin ilk 20 cümlelik doğrulama koşusu karardan sonra yapıldı; test sonuçları görülmedi) |
| 2026-11-20 | 0, 1.1, 1.2, 3.3, 3.4, 4, 5 | Çalışma B yalnızca ekibin 4 üyesiyle; hipotez testi yerine katılımcı başına betimsel raporlama; sıra 2/2, yerine alma yok; ekip içi yanlılıklar sınırlılık olarak eklendi; etik kurul ifadeleri çıkarıldı | Danışmanla kararlaştırılan örneklem; 4 kişiyle test gücü yetersiz (d_z ≈ 2,13) | Evet (katılımcı verisi yok) |
| 2026-11-21 | 4, 5 | Kalibrasyon eşiği sabit 2,5° yerine tuş boyutundan türetiliyor (θ = atan((k/2)/60 cm)); Polat'ın K oturumu ilk ve Taha yürütür; prova ve pilot ayrı cümle setiyle (`prova_sentences.json`) | Ekip ölçümleri (1,8–4,5°) sabit eşiğin üstünde; ekip içi testte prova deney cümlelerini açığa çıkarırdı | Evet (katılımcı verisi yok; yalnızca ekibin göz takibi ölçümleri görüldü) |
| 2026-11-25 | 2.4 | Kilit öncesi düzeltme: SUS-TR kaynağı yazıldı (10 Kasım'da doğrulanmıştı); WPM tanımının kaynağı (Wobbrock, 2007) eklendi ve künyesi doğrulandı (s. 47–74); k'nin deney ekranındaki ana uygulama tuşundan ölçüleceği ve ekran boyutuna göre θ notu eklendi; kalibrasyon maddesindeki eskimiş tarih yerine "ayrım yazılmadan K oturumu başlamaz" | Kilitli belgede eskimiş bilgi kalmaması | Evet (katılımcı verisi yok); kural değişmedi |
| 2026-12-01 | 4 | B koşulunda derlem önerileri kapalı (`EXPANDER_PHRASEBOOK_SLOTS=0`); dilbilgisi süzgeci ve olasılık sıralaması açık, ayarlar oturumlar arasında sabit | #47–#48 aday listesinin ilk 2 yerini derlem cümlelerine ayırdı; deney cümleleri derlemde olmadığı için bu yerler deneyde hep yanlış olur | Evet (katılımcı verisi yok) |
| 2026-12-05 | 5 | Ekran ve θ kararının nasıl verileceği yazıldı: 4 kişilik kalibrasyon provası ve önceden yazılmış karar kuralı (yönerge 8.1) | #51 ölçümünde 3 denemenin 2'si θ = 1,9°'yi aştı | Evet (katılımcı verisi yok; kalibrasyon ölçümü sonuç ölçütü değil) |
| 2026-12-07 | 3.3 | Bakış boşluğu payı betimsel olarak eklendi (200 ms'den uzun `gaze` aralıkları, deneme süresinin yüzdesi); `wpm` düzeltilmez | K3 kararı (6 Aralık, PR #28): kırpış ve baş aralık dışı istemcide çözüldü, bekleme süresi deneme süresine giriyor ama kayıtta etiketsiz | Evet (katılımcı verisi yok) |
| 2026-12-09 | 5 | Ölçüm günü: önce ızgara (#28 kuralı), sonra θ (yönerge 8.1) aynı gün; kalibrasyon sonucu 11 Aralık'a kadar kayda yazılmazsa not formu tek kaynak, iki kişi ayrı girer | İki karar kuralı ayrı yazılmıştı ve biri diğerinin girdisi; K4a'nın sahibi yok | Evet (katılımcı verisi yok) |
| 2026-12-18 | 4, 5 | Göz–ekran mesafesi 60 cm'den **45 cm**'e düşürüldü (θ formülü ve `docs/oturum-yonergesi.md`, `docs/olcum-yonergesi-goz.md` buna göre güncellendi; kod: `backend/.env`, `SCREEN_DISTANCE_CM` varsayılanı, `?bakis` sabiti) | Ekibin 45 cm sabit kalibrasyon denemelerinde (F, H) dikey hata eşiğin altına iniyor; 60 cm'deki denemelerde (1,2,3,A,C) dikey hata sistematik olarak baskın çıkıyordu (bkz. proje içi dikey-hata notları) | Evet (katılımcı verisi yok; yalnızca ekibin kendi göz takibi ölçümleri görüldü) |
| 2026-12-20 | Özet, 3.2, 3.3 | Derleme 300 kısa cümle eklendi (PR #64; test 295 → 325); birincil H-A1 ilk 295 test cümlesinde, 325 ve yeni 30 ek olarak. Çalışma B modeli: v3 ölçüm gününden önce hazırsa v3, değilse v2; kilitte yazılır | Yeni cümleler ön kayıttan sonra ve bazı doğrulama sonuçları görüldükten sonra seçildi; birincil testi önceden tanımlı kümede tutmak seçim yanlılığını önler | Evet (test kümesi açılmadı; katılımcı verisi yok) |
| 2026-12-21 | 4, 5 | Harici kamera, çene desteği ve monitör yok: deney dizüstünün kendi kamerasıyla ve basit baş sabitleme düzeniyle yapılır; monitör adımı düştü, yerine "dizüstünde 3 kişi θ'nın altına inemezse kimse dışlanmaz, hata sonuçların yanında verilir" kuralı (ölçüm gününden önce yazıldı). | Ekipman eksikliği; monitör olmadan eski kuralın 2. adımı uygulanamıyor | Evet (ölçüm günü 23 Aralık) |
| 2026-12-21 | 3.2 | Test kümesi "Ocak'ta" değil, kilitten sonra ve savunmadan önce (en geç 29 Aralık) bir kez çalıştırılır; kilitteki kod ve modellerle, Taha. | Son savunma 31 Aralık; birincil sonuç (H-A1) savunmaya yetişmeli | Evet (test kümesi açılmadı) |
| 2026-12-23 | 1.1, 2.3 | İki ifade kodla eşitlendi: simülasyonda dilbilgisi süzgeci yok ("morfolojik filtre" yazıyordu), geri kontrol ve bir ek istek her koşulda aynı; 11 Aralık'ta eklenen 300 cümlede bağlam yok | Rapor yazılırken kodla karşılaştırıldı; yöntem değişmedi | Evet (test kümesi açılmadı) |
| 2026-12-23 | 3.2 | H-A2–H-A4 de ilk 295 test cümlesinde; H-A2 üç McNemar (S1–S2/S3/S4, ince ayarlı, bağlamsız); Holm ailesi 5 p değeri; Wilcoxon'da sıfır farklar çıkarılır; GA'lar yüzdelik bootstrap (10.000, tohum 42); analiz kodu `hypotheses_a.py` | Ön kayıt ikincil hipotezlerin kümesini ve H-A2'nin karşılaştırmalarını tanımlamıyordu; analiz kodu henüz yoktu | Evet (test kümesi açılmadı; kod doğrulama kümesi ve yapay veriyle sınandı) |
| 2026-12-23 | 4 | B'nin modeli yazıldı: v3, `turkish-gemma-aac-v3-Q4_K_M.gguf` (özet `9cc22f483602`). Seçim Taha'nın, 20 Aralık kuralıyla: v3 ölçüm gününden önce (13 Aralık) eğitildi ve demo dizüstünde çalışıyor. Bilgi için v2 ile karşılaştırma (doğrulama kümesinin ilk 100 cümlesi, S1, demo dizüstü): ilk-1 bağlamlı v3 7, v2 11; bağlamsız v3 2, v2 5 (100 cümlede; 100 cümlenin 30'u 11 Aralık'ta eklenen kısa cümleler; eski 70'te ilk-1 bağlamlı v3 7 / v2 9, bağlamsız v3 2 / v2 3); KSR bağlamlı %31,7 ve %30,0, bağlamsız %27,0 ve %27,1; eşli fark anlamlı değil (bağlamlı ilk-1, kesin McNemar p = 0,39) | Kilit commit'inde yazılması gereken bilgi. Model bu karşılaştırmaya göre seçilmedi; kural 20 Aralık'ta yazılmıştı | Evet (test kümesi açılmadı; yalnızca doğrulama kümesinin ilk 100 cümlesi) |
| 2026-12-24 | 4, 5 | İki ifade yönerge ve kodla eşitlendi: oturum akışı (2 dk serbest deneme, SUS-TR B bloğundan hemen sonra, k1–k5 en sonda, 40–45 dk; `docs/oturum-yonergesi.md` 1) ve kayıt içeriği (öznitelik vektörü kayda yazılmaz, K2g) | Rapor yazılırken yönerge ve kodla karşılaştırıldı; yöntem değişmedi | Evet (katılımcı verisi yok; test kümesi açılmadı) |
| 2026-12-26 | Özet, 3.2 | Test koşusunun ortamı, üretim ayarları ve sırası yazıldı (Colab T4, `hf_local`, ışın araması; önce 6 test koşulu, kalan 10 betimsel koşul zaman kalırsa). v2/v3 karşılaştırmasının hangi cümlelerde yapıldığı düzeltildi | Kilitten önceki denemede T4'te bir istek 6,6–7,9 sn sürdü: 6 test koşulu ~16 saat, 16 model koşulu ~42 saat, savunma 31 Aralık. llama.cpp paralel isteklerde tekrarlanabilir değil, ön kayıt ise belirlenimci üretim istiyor. Denemenin taban model revizyonu defter hatası yüzünden kaydedilemedi (#76'da düzeltildi), sonradan Hub'dan okundu: son değişiklik 2025-06-28, yani deneme bu sürümle yapıldı | Evet (test kümesi açılmadı; deneme yalnızca doğrulama kümesinden 21 cümleyle yapıldı) |
| 2026-12-26 | 2.4 | Kalibrasyon hatasındaki [EKİPLE] notunun karşılandığı yazıldı: hata #51'den beri modele girmeyen 6 doğrulama noktasında hesaplanıyor. | Kilitten önce açık not kalmasın. | Evet (katılımcı verisi yok; koşul 4 Aralık'tan beri karşılanıyordu) |
| 2026-12-26 | 4 | Dilbilgisi süzgecine (`plausibility.py`) bir kural eklendi: bütün kelimeleri tek harfli aday gösterilmez. | Provada model `d a` için kısaltmanın kendisini ("D a.") aday yazdı; geri kontrol açık yazılmış kelimeyi kabul ettiği için geçiyordu. Hata düzeltmesi; derlemde bu kurala takılan cümle yok. Süzgeç yalnızca etkileşimli sistemde çalışır, Çalışma A'nın simülasyonu değişmez. | Evet (katılımcı verisi yok; K oturumları başlamadı) |
| 2026-12-26 | 4 | Klavyenin kenar tuşlarının seçim alanı ekran kenarına kadar uzatıldı (PR #79): alt satır ekranın dibine, sol ve sağ sütun ekranın yanlarına kadar. Görünen tuş, `KEY_SIZE`, k ve θ değişmedi; aynı kural `?bakis` D denemesinde de uygulanır. | #74'ün D testlerinde alt satıra bakarken tahmin tuş alanının altındaki şeride düşüyor ve dwell sıfırlanıyordu (alt satırda 5,9–11,7 sn süren seçimler). Kenarın ötesinde başka hedef olmadığı için oraya düşen bakış ancak kenardaki tuşu kasteder. İki koşul aynı klavyeyi kullanır; ızgara kararı bu düzeltme olmadan verildi. | Evet (K oturumlarından önce; katılımcı verisi yok) |
| 2026-12-26 | 4 | B koşulundaki aday listesi tek satıra alındı (PR #81): beş aday yan yana, her kutucuğun kısa kenarı harf tuşununkinden küçük değil (önce %24–40'ı kadardı). Yanıt süresi durum çubuğuna taşındı. Harf tuşu, ızgara, 700 ms dwell ve 5 aday değişmedi. | Taha'nın 26 Aralık denemesinde dar aday kutucuklarında bakış komşu adaya geçiyordu; θ tuşun kısa kenarından hesaplandığı için adaylar en az o boyda olmalı. | Evet (K oturumlarından önce; katılımcı verisi yok) |
| 2026-12-28 | 3.2 | **Test koşusu (Çalışma A, bir kez).** Kod `onkayit-v1` (`e51584a69f71`), defter `notebooks/test_kosusu_colab.ipynb` (`ASAMA = "test"`), Colab, Tesla T4, CUDA 13.0, Python 3.13.18, torch 2.14.1, transformers 5.24.1, peft 0.22.0, bitsandbytes 0.51.0, accelerate 1.16.0 (yedi çağrının hepsinde aynı), iki Google hesabıyla. Test kümesi SHA-256 `824a062d5f8a`. Sıfır atış `ytu-ce-cosmos/Turkish-Gemma-9b-v0.1` @ `1bbe9f19a26a`; ince ayarlı: aynı taban + v3 adaptörü (`b4f3a37a6621`). Üretim ön kayıttaki gibi (ışın 5, aday 5, 24 belirteç, `max_rounds = 0`, `EXPANDER_MAX_REFILLS=1`). Koşular ön kayıttaki sırayla (başlangıç TSİ, süre): bigram, 8 koşul tek çağrıda (26 Ara 17.08, 5 dk); ince ayarlı S1 bağlamsız (26 Ara 17.13, 2 sa 26 dk), S4 bağlamsız (27 Ara 11.00, 2 sa 51 dk), S2 bağlamsız (27 Ara 15.52, 2 sa 11 dk), S3 bağlamsız (27 Ara 18.03, 2 sa 17 dk), S1 bağlamlı (27 Ara 22.43, 2 sa 14 dk); sıfır atış S1 bağlamsız (28 Ara 12.19, 2 sa 24 dk). Toplam 14,5 saat. Betimsel koşullardan ince ayarlı S2 bağlamlı 28 Ara 14.43'te başladı ve analiz hücresinden önce durduruldu; kalan 9'u başlatılmadı. 10 koşul Tablo 4.1'de "koşulamadı". Testler (28 Ara 15.23): `python -m gaze_aac.evaluation.hypotheses_a <7 cümle dosyası> --primary-corpus derlem_4795668.jsonl --expect-primary 295 --out hipotez_a`. Aynı komut bu cümle dosyalarıyla ve kilit koduyla yeniden koşulunca üç çıktı dosyası birebir aynı çıktı (28 Aralık). Bütün çıktılar, komutlar (`komutlar.jsonl`) ve özetler (`kosu_bilgisi.json`) `results/onkayit-v1/` altında. **Sonuç (295 cümle):** H-A1 desteklenmedi, fark ters yönde anlamlı (S1 17,51, S4 17,85 seçim; medyan fark +1 [0, 1]; r = 0,31; Wilcoxon p < 0,001). H-A2 desteklenmedi (S1–S2 ve S1–S3 Holm p < 0,001; S1–S4 Holm p = 0,0625). H-A3 desteklenmedi (ilk-1 %0,3 → %2,4; Holm p = 0,0625). H-A4 desteklendi (%2,4 → %7,8; Holm p = 0,003). | Ön kayıt 3.2 test koşusunun komutunun, çıktı özetinin ve bağlantı kopmalarının günlüğe yazılmasını istiyor. **Kopmalar:** Colab bağlantısı birkaç kez koptu. Taha'nın bildirdiği iki kopma (27 Aralık ~20.40 ve 28 Aralık ~01.00, TSİ, yaklaşık) kayıttaki iki boşluğa düşüyor: ince ayarlı S3 bağlamsız ile S1 bağlamlı arası ve ince ayarlı S1 bağlamlı ile sıfır atış S1 arası. 26–27 Aralık'ta da kesintiler oldu ve bir kez iki hesabın da GPU hakkı bitti; bunların saati kayıtlı değil. `komutlar.jsonl` yalnızca biten çağrıları yazar; kayıttaki 7 çağrının her biri bir kez, tek parça ve çıkış kodu 0 ile görünüyor. Yani kopma yüzünden yarım kalan her koşul baştan koşulmuştur. | Hayır: test kümesi bu koşuda açıldı, satır sonuçlardan sonra yazıldı. Hiçbir kural değişmedi. |
| 2026-12-28 | 4, 5 | **Klavye 6×2 (PR #85).** Üst satırda altı harf grubu; alt satırda yedinci grup (u ü v y z), Boşluk ve dört eylem (Tamamla, Sil, Seslendir, Geri). Harfler üst satırda açılır; S4'ün sekiz etiketi eylemlerden önceki sekiz hücrede (üstte altı, altta iki). A koşulunda Tamamla'nın hücresi boş kalır, öbür eylemler kaymaz. Deneyde hedef cümle sol sütunun başına alındı, sol sütun pencerenin %22'sinden %16'sına daraldı; yönergenin eğitim metninde "ekranın üstünde" → "ekranın sol üstünde". `GRID_AREA`, kalibrasyon, dwell süresi ve WS mesajları değişmedi. **Ölçüm günü Adım 1 (yönerge 8.1):** 4×3 tam ekran tuşlarla (`&alan=uygulama` olmadan) denendi ve Yusuf 7/10 alınca bırakıldı; 6×2 uygulamanın tuş alanında (`?bakis&izgara=6x2&alan=uygulama`) dört kişide ölçüldü: Yusuf 8, Berkay 9, Taha 9, Polat 8/10. | Bölüm 5'teki kural: 4×3 herkeste ≥ 8/10 ise ızgara değişmez, değilse 6×2'ye geçilir. Yusuf'un 7/10'u bu koşulu bozduğu için sonuç kuralın vereceği sonuçla aynı. **Yöntem sapması:** kural 4×3'ün uygulamanın tuş alanında ve dört kişide ölçülmesini istiyordu; ölçüm daha büyük tam ekran hücrelerle yapıldı ve ilk 7/10'da bırakıldı. Daha büyük hücrede 7/10 alan birinin uygulamanın daha küçük tuşunda ≥ 8/10 alması beklenmez. #74'teki 24–26 Aralık 4×3 testleri kişilerin kendi düzeninde yapıldığı için 26 Aralık'ta ön deneme sayılmıştı. Hedef cümlenin yeri: 6×2'de tuşun kısa kenarı büyüyünce, hedef cümle adayların üstündeyken aday kutucuğunun kısa kenarı tuşunkinin 0,83–1,02 katına düşüyordu (#81'in kuralı: tuştan küçük olmamalı); sol sütunda 1,04–1,07. | Evet (K oturumlarından önce; katılımcı verisi yok) |
| 2026-12-28 | 5 | **θ = 3,3°, formülden hesaplandı.** 6×2'de tuşun kısa kenarı enidir: pencerenin %15,2'si (`KEY_SIZE`). Deney dizüstünün (Lenovo) ekran eni cetvelle 34 cm; tam ekranda k = 0,152 × 34 cm = 5,17 cm, 45 cm'den θ = atan((5,17 / 2) / 45) = 3,29° → 3,3°. **Ölçüm günü Adım 2 (yönerge 8.1):** 6×2 ile dört kişinin de doğrulama hatası θ'nın altına indi (4/4); bu yüzden Bölüm 5'teki dışlama kuralı K oturumlarında aynen uygulanır. | Bölüm 5: ızgara seçilince θ formülden hesaplanır, 0,1°'ye yuvarlanır ve buraya yazılır; bu bir sapma sayılmaz ve hiçbir K oturumu bundan önce başlamaz. Ön kayıt k'nın deney ekranında cetvelle ölçülmesini istiyor: cetvelle ekran eni ölçüldü, k ondan ve `KEY_SIZE` oranından hesaplandı (tam ekranda tuşun eni ekran eninin sabit bir oranıdır; 1 mm'lik okuma hatası 34 cm'de %0,3, 5 cm'de %2). | Evet (K oturumlarından önce; katılımcı verisi yok) |
| 2026-12-29 | 5 | **28 Aralık θ satırındaki Adım 2 sonucunun düzeltmesi.** O satırdaki "dört kişinin de doğrulama hatası θ'nın altına indi (4/4)" cümlesinin yazıldığında dayanağı yoktu: 28 Aralık'ta yalnızca Taha'nın hatası okunup kaydedildi (ortalama 1,4°, yatay 1,2°, dikey 0,7°; ilk deneme). Yusuf, Berkay ve Polat 28 Aralık'ta kalibre oldu ama hata değerlerine bakılmadı. Üçü 29 Aralık'ta aynı dizüstünde (Lenovo LOQ; ekran eni 34,0 cm, `backend/.env`; kamera 1280×720, 30 fps) `?deney`'de 6×2 ile yeniden kalibre oldu. Değerler sonuç ekranının fotoğraflarından okundu (ortalama / yatay / dikey): Berkay 3,3 / 1,6 / 2,7°, Yusuf 1,9 / 1,2 / 1,2°, Polat 3,0 / 1,6 / 2,3°. Dördü de θ = 3,3°'nin altında (4/4); Bölüm 5'teki dışlama kuralı K oturumlarında aynen uygulanır. Berkay'ın hatası ekranda θ ile aynı görünüyor; ekran yuvarlanmamış değerleri karşılaştırır (`CalibrationScreen.tsx`, `meanDeg <= thetaDeg`) ve "Sınırın altında" dedi, yani fark en çok ~0,04°. Kural Berkay olmadan da sağlanıyor (Taha, Yusuf, Polat: 3/4). **Deneme sayısı:** sonuç ekranındaki sayaç, son kabul edilen kalibrasyondan ya da sayfanın açılışından beri başlatılan her kalibrasyonu sayar, kişiyi bilmez. Ekranda Berkay "Deneme 3/3" (önceki iki denemenin değeri ve kime ait olduğu kayıtlı değil), Yusuf "Deneme 4/3" (arada sonuç kabul edilmediği ve sayfa yenilenmediği için sayaç Berkay'ın denemelerinden devam etti), Polat "Deneme 2/3" (ilk denemenin değeri kayıtlı değil). **k cetvelle:** 29 Aralık'ta tuşun eni ekranda cetvelle 5,2 cm ölçüldü (hesap 5,17 cm); θ = atan(2,6 / 45) = 3,31° → 3,3°, değişmedi. **Zaman:** fotoğraflar 29 Aralık 16.49 (Berkay, Yusuf) ve 20.19'da (Polat) iletildi, ölçümlerin kendi saati kayıtlı değil. Rapor 3.3.7 ve 4.4.2 aynı PR'da (#84) düzeltildi. | Önceki satır üç kişinin sonucu okunmadan yazılmıştı. **Yöntem sapması:** yönerge 8.1 Adım 2'yi Adım 1 ile aynı gün istiyor; üç kişinin ölçümü ertesi güne kaldı. Kalibrasyon hatası sonuç ölçütü değil. | Evet. Satır 29 Aralık 20.25'te (TSİ) yazıldı; ölçümler ilk K oturumundan önce yapıldı: Polat'ın sonucu 20.19'da iletildi, 20.23'te ekipte oturum formları henüz yoktu ve hiçbir K oturumu başlamamıştı. |
| 2026-12-29 | 4, 5 | **18 Aralık mesafe satırının düzeltmesi ve denemelerin sayıları.** O satırdaki "45 cm sabit kalibrasyon denemelerinde (F, H) dikey hata eşiğin altına iniyor" ifadesi sayılarla desteklenmiyor. Sayılar (Berkay'ın kayıtlarından, 29 Aralık; derece arayüzün gösterdiği, cm = 60 × tan(derece)): 60 cm'de 1, 2, 3, A (gözlüklü), C (gözlüksüz) ortalama 9,5 / 6,0 / 7,1 / 7,3 / 11,9° (10,04 / 6,31 / 7,47 / 7,69 / 12,64 cm), dikey 9,4 / 5,3 / 7,0 / 6,6 / 11,9° (9,93 / 5,57 / 7,37 / 6,94 / 12,64 cm), yatay 1,1 / 1,6 / 0,8 / 2,4 / 0,8° (1,15 / 1,68 / 0,84 / 2,51 / 0,84 cm); 45 cm'de F, G, H ortalama 3,9 / 3,0 / 3,0° (4,09 / 3,14 / 3,14 cm), dikey 2,6 / — / 2,2° (2,72 / — / 2,30 cm), yatay 2,5 / — / 1,6° (2,62 / — / 1,68 cm); G'de yalnız ortalama not edilmiş, kırılım kayıp. **Kodun mesafesi:** 18 Aralık 17:30'a kadar (`5429f0f`) kod ekrandaki hatayı dereceye 60 cm ile çeviriyordu, 45 cm'deki F, G, H'de de. Bu yüzden iki mesafe ekranda cm ile karşılaştırılır (Bölüm 5, 20 Aralık notu); 45 cm'deki gerçek açı atan(cm / 45)'tir: dikey F 3,5°, H 2,9°. **Eşik:** O tarihteki eşik 4×3'ün yarım tuşuydu (≈ 1,9 cm; 45 cm'de ≈ 2,4°, Bölüm 5). Dikey hata F'de 2,72 cm, H'de 2,30 cm; ikisi de eşiğin üstünde. Yalnızca 60 cm'le hesaplanmış dereceyle H (2,2° < 2,4°) altında görünüyordu. Doğru olan, dikey hatanın 45 cm'de belirgin biçimde küçük olmasıdır (ekranda 5,57–12,64 cm'ye karşı 2,30 ve 2,72 cm); 45 cm kararı bununla geçerli kalır. Yatay hata 45 cm'de iyileşmedi. Rapor 4.4.2 aynı sayıları verir ve "eşiğin altında" demez. | 18 Aralık satırı denemelerin sayıları elde olmadan yazılmıştı; sayılar 29 Aralık'ta Berkay'dan geldi. | Evet. Mesafe kararı ve denemeler katılımcı verisinden önce. Bu satır 29 Aralık gecesi, K oturumları sürerken yazıldı; yalnızca ekibin 18 Aralık'tan önceki denemelerine dayanır ve hiçbir kuralı değiştirmez. |
| 2026-12-30 | 4, 5 | **Oturumlardaki sapmalar (29 Aralık).** Bütün oturumlar 29 Aralık akşamı kafede yapıldı; 30 Aralık'ta üniversitede bitirme planından vazgeçildi. Oturumlar sürerken ekip şunlara karar verdi: bir bloğun 10 ölçülen cümlesinden önce 5'i, sonra 3'ü yazılıp gerisi atlandı; bazı bloklar ve oturumlar erken bırakıldı; alıştırma cümleleri, serbest deneme, mola ve ikinci kalibrasyon yapılmadı. 3 dk kuralı her zaman uygulanmadı (biten bir cümle 285 sn sürdü; gerçek süresiyle sayılır). İlk oturum plandaki gibi cümleleri hazırlayan Taha'yla yapıldı; öbür oturumları tek kişi değil farklı ekip üyeleri yürüttü (Bölüm 4: "Oturumları Polat yürütür"). Bir oturumda kalibrasyon kabul edildikten sonra yazarken kaydı, B'de aday cümlelerle yazma çalışmadı ve oturum bırakıldı; bu oturumun (K04) kaydı deney dizüstünde yok. Sonuç: hiçbir katılımcı iki koşulu da yapmadı, A koşulunda biten cümle yok (rapor 4.2, Tablo 4.4). Yazarken imleç kayınca cümle bitince yeniden kalibrasyon yönergede serbest olduğu için sapma sayılmadı. | Oturumlar planlanan 40–45 dakikadan uzun sürdü; yazma uzadıkça kalibrasyon kaydı; katılımcıların gözleri yoruldu; aday cümlelerle yazma beklendiği gibi gitmedi | Hayır: oturumlar sürerken, önceki oturumların gidişi görülerek karar verildi |
