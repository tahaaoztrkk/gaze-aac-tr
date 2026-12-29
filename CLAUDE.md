# CLAUDE.md

Bu dosya, bu repoda çalışan Claude (ve diğer kod asistanları) için yazıldı.
Kullanıcı belgeleri `README.md` ve `docs/` altındadır; burası kodun bugünkü
haliyle nasıl birbirine bağlandığını ve neye dokunurken dikkat edileceğini
özetler. Kod ile bu dosya çelişirse kod doğrudur; bu dosyayı düzeltin.

## Proje ne yapıyor

Konuşma ve hareket yeteneğini kaybetmiş kullanıcılar için göz takibiyle
Türkçe iletişim (AAC) sistemi. Kullanıcı bakışıyla kısaltma girer (`s i`),
dil modeli aday cümleler üretir ("Su istiyorum."), kullanıcı birini seçer ve
cümle tarayıcıda seslendirilir.

Araştırma sorusu: Türkçe eklemeli bir dil olduğu için baş harf kısaltması
İngilizcedeki kadar bilgi taşımaz. Dört kısaltma şeması (S1–S4) ve sağlayıcılar
(n-gram, sıfır atış LLM, QLoRA ince ayarlı LLM) çevrimdışı simülasyonla ve
A/B kullanıcı testiyle karşılaştırılır. Ön kayıtlı hipotezler
`docs/hipotezler.md` içindedir.

## Dizin haritası

```
backend/src/gaze_aac/
  main.py            FastAPI fabrikası; açılışta sağlayıcıyı bir kez kurar (app.state.expansion)
  config.py          Bütün ayarlar (pydantic-settings, backend/.env); veri yolları da burada
  api/
    ws.py            /ws WebSocket: mesaj yönlendirme + kullanıcı testi kaydı
    session.py       Bağlantı başına durum (kalibrasyon, filtre, dwell); iş mantığı içermez
    routes/          HTTP: GET /health, GET /schemes, POST /expand, POST /expand/abbreviate
  schemas/           Pydantic sözleşmeleri: messages.py (WS, tek doğruluk kaynağı), expansion, gaze, study
  gaze/              landmarks (MediaPipe, tembel import), features (12 boyut), calibration
                     (GazeMapper: StandardScaler + Ridge, 1. derece), filters (One Euro), dwell
  nlp/
    schemes.py       S1–S4 şemaları, Türkçe küçük harf, kısaltma kanonikleştirme
    morphology.py    Zemberek ile S4 ek etiketleri (NEG PAST FUT PROG Q 1S 2S PLUR)
    expander.py      ExpansionService: sağlayıcı çağrısı, geri kontrol, ek istek, süre ölçümü;
                     ana uygulamada dilbilgisi süzgeci ve derlem önerisi (simülasyonda yok)
    plausibility.py  Zemberek ile bozuk aday süzgeci (tanınmayan kelime, yüklemsiz cümle)
    phrasebook.py    Eğitim kümesinde kısaltması birebir uyan hazır cümleler
    prompts.py       İstem şablonu; eğitim ve çıkarım AYNI fonksiyonu kullanır
    providers/       mock, ngram, hf_local (transformers+peft), llamacpp (llama-server /completion),
                     openai_compatible
    finetune.py      QLoRA eğitimi (Unsloth ya da PEFT), --dry-run sızıntı denetimi
  data/              corpus.py (derlem, grup bazlı bölme, eğitim çiftleri), build_corpus.py (CLI)
  evaluation/        metrics (KSR, ilk-k, MRR, WPM), simulate (şema × sağlayıcı × bağlam),
                     study (kullanıcı testi ayrıntısı), study_descriptive (rapordaki betimsel tablo:
                     katılımcı başına A/B, 180 sn duyarlılık), gaze_accuracy (?olcum kayıtlarından derece hatası)
  study/             protocol.py (katılımcı kodundan A/B sırası ve plan), recorder.py (JSONL oturum kaydı)
backend/scripts/     export_schema.py, export_feature_fixture.py, download_model.py
backend/tests/       pytest (Zemberek'i yüklediği için ~1,5 dk sürer)

frontend/src/
  main.tsx           URL'e göre sayfa seçer: varsayılan App, ?bakis GazeLive, ?olcum GazeMeasure, ?kamera CameraCheck
  App.tsx            Uygulama kabuğu; bütün durum burada (klavye modu, kısaltma, şema, deney)
  hooks/             useGazeSession (WS durumu), useGazeSource (fare ya da kamera; kamera kontrollerini döndürür)
  lib/               ws.ts (yeniden bağlanan GazeSocket), speech.ts (Web Speech API, tr-TR)
  components/        TargetTile, CandidateList, StatusBar, StudyPanel, GazeCursor,
                     CalibrationScreen (kamera modunda kalibrasyon + GazeHoldBanner)
  features/keyboard/ layout.ts: 12 hücrelik 6×2 ızgara (eylemler alt satırın son 4 hücresi), iki adımlı
                     harf seçimi (grup → harf), S4 etiket ekranı
  features/study/    useStudy (plan akışı), normalize.ts (sunucudaki normalize_sentence'ın eşi)
  features/gaze/     Tarayıcıda MediaPipe: camera, landmarker, useFaceTracking, features.ts
                     (features.py'nin birebir eşi), gazeLinear.ts, dwellTrial.ts (?bakis D denemesi),
                     browserGaze.ts + useWebcamGaze.ts (TEK bakış motoru: ?bakis, ana sayfa, ?deney),
                     calibrationDump.ts (?bakis "Sayıları indir"), faceCoords.ts + FaceCompare.tsx
                     (?kamera'da yüz koordinatı karşılaştırması)
  types/             messages.generated.ts (ÜRETİLİR, elle düzenlenmez), messages.ts

data/corpus/aac_sentences.jsonl   ~3.200 cümle (2.907 + 11 Aralık'ta 300 kısa), 6 kategori (repoda); çoğu
                                  yapay zekâyla taslaklandı, hepsini Taha okudu (rapor 3.1.6)
data/study/                       Kullanıcı testi cümleleri (sentences.json) ve anket şablonları
data/processed/, data/sessions/, models/, results/*   Repoya girmez (.gitignore)
results/onkayit-v1/               Çalışma A'nın tek test koşusunun çıktıları (26–28 Aralık; repoda, rapordaki
                                  4.1 tabloları bunlardan üretilir; koşu kaydı hipotezler.md günlüğünde)
docs/                             architecture, setup, ws-protocol (+ ws-schema.json), hipotezler, yönergeler
notebooks/qlora_colab.ipynb       Colab'da ince ayar ve GGUF dışa aktarma
notebooks/test_kosusu_colab.ipynb Çalışma A test koşusu: kilitten önce süre denemesi, sonra bir kez
report/                           rapor.docx: bölüm şablonundan Word rapor (İngilizce; tek kaynak, aynı anda tek kişi
                                  düzenler, PR'la girer; CI LibreOffice ile önizleme PDF'i üretir; kurallar report/README.md)
```

## Veri akışı

**Ana uygulama, fare modu (`GAZE_SOURCE=mouse`, varsayılan).** `useGazeSource` fare konumunu
30 Hz'de normalize koordinat olarak `gaze_sample` mesajıyla yollar. Sunucuda
`GazeSession.process_gaze` One Euro filtresinden geçirir, `DwellDetector`
arayüzün bildirdiği hedeflere (`targets`) göre dwell ilerlemesi ve seçim
üretir; sunucu `gaze`, `dwell_progress`, `selection` döner. Tıklama `select`
ile aynı yoldan geçer. Klavyenin kenar tuşları ekran kenarına kadar seçilir
(`layout.ts` `toDwellTargets`, 26 Aralık): alt satırın seçim alanı ekranın
dibine, sol ve sağ sütununki yanlara uzatılarak gönderilir, çizim değişmez.
Önceden ızgaranın altındaki şeride düşen bakış hiçbir tuşu seçmiyor, alt satırda
seçim 6–11 sn takılıyordu (#74'ün D testleri). `?bakis`'in `gazeToTile`'ı aynı
kuralı uygular. Kullanıcı "Tamamla"yı seçince `expand` gider,
`ExpansionService` sağlayıcıdan aday alır, her adayın kısaltmasını yeniden
hesaplayıp girilenle karşılaştırır (geri kontrol), `top_k`'dan az geçerli
aday kalırsa `EXPANDER_MAX_REFILLS` kadar yeniden ister ve `candidates` döner.
Seslendirme tarayıcıda yapılır; `speak` mesajı yalnızca kayıt içindir.

**Ana uygulama, kamera modu (`GAZE_SOURCE=webcam`; K1-a, projenin kalıcı yolu).**
App kaynağı `ready.gaze_source`'tan seçer (K5); sunucu bu ayarı yalnızca
bildirir. MediaPipe FaceLandmarker tarayıcıda koşar (`features/gaze/`),
`irisFeatures` 14 sayı çıkarır (0–9 eski öznitelikler, 10–13 irisin göz
köşelerine göre konumu); model bunlardan `BALANCED_SPEC`'tekileri kullanır.
`useWebcamGaze` tam ekran kalibrasyonu yürütür (9 nokta baş sabit + 4 baş
pozunda 5'er nokta + 5 ince ayar + 6 doğrulama noktası, ~90 sn),
`browserGaze.ts` modeli kurar (StandardScaler + Ridge, ince
ayar, kırpış kapısı, baş aralığı, Boşluk ile iki noktalı ortalama) ve
tahmin edilen nokta 5 karelik medyandan geçip mevcut `gaze` mesajıyla gider.
Protokol değişmedi. Yumuşatma `?bakis`'teki sırayla yapılır: medyan tarayıcıda
(`useWebcamGaze`), One Euro sunucuda (`GazeSmoother`; sunucuda medyan yok,
One Euro tarayıcıda ikinci kez yapılmaz).
Kırpışta, yüz yokken, baş aralık dışındayken ya da pencere boyutu
kalibrasyondakinden farklıyken örnek gönderilmez ve neden ekrana yazılır.
Kısayollar: Boşluk ortala, K yeniden kalibre et, Esc süren akışı bırak,
sonuç ekranında Enter kabul et.

**Tek bakış motoru (3 Aralık).** `?bakis` (`GazeLive.tsx`), ana sayfa ve
`?deney` AYNI motoru kullanır: `useWebcamGaze.ts` (kalibrasyon akışı,
zamanlamalar, baş pozu turları, Boşluk ile ortalama, kırpış/baş/pencere
denetimi, medyan) + `browserGaze.ts` (model, ince ayar, doğrulama, θ).
Kalibrasyon ekranı da ortaktır (`CalibrationScreen`, `GazeHoldBanner`).
Kalibrasyonla ilgili her düzeltme yalnızca bu dosyalarda yapılır; `?bakis`'te
test edilir ve ana sayfaya ve `?deney`'e kendiliğinden geçer. Kopya yazılmaz.
Sayfalara özgü olanlar kendi dosyalarında: `?bakis` tam ekran ızgara, imleç,
One Euro (sunucusuz olduğu için), D dwell denemesi, E eski model imleci,
"Sayıları indir". Ana uygulama: klavye, sunucuya `gaze`. Doğrulama ikisinde de
açık (`?bakis`'te 8 Aralık'tan beri).
(Önceden `GazeLive.tsx` kendi kopya kalibrasyonunu taşıyordu; ana
uygulama onun ayrı bir yeniden yazımını kullanıyordu ve `?bakis`'teki
düzeltmeler ana uygulamaya geçmiyordu.)

**Kalibrasyon doğrulaması.** Model kurulunca modele girmeyen 6 doğrulama
noktası (`VALIDATION_POINTS`, kalibrasyon noktalarına denk gelmez) gösterilir;
`validationError` kare başına açısal hatanın ortalamasını (ön kayıt ölçütü),
yatay/dikey ayrımını ve nokta başına hatayı `gaze_accuracy.py` ile aynı
yöntemle hesaplar (cm/px = `SCREEN_WIDTH_CM` / `window.screen.width`). Sonuç
ekranı hatayı θ ile karşılaştırır: θ = atan((k/2)/mesafe), k = tuşun kısa
kenarı (`layout.ts` `KEY_SIZE`'dan hesaplanır; ön kayıt k'nın deney ekranında
cetvelle doğrulanmasını ister). Deneme sayacı son kabulden beri sayar (en
fazla 3: ilk + 2 yeniden); karar deneyi yürütenindir, arayüz zorlamaz.
Ekran genişliği: tarayıcı fiziksel boyutu bilemez, sayfa komut da
çalıştıramaz. `backend/.env`'de `SCREEN_WIDTH_CM` (cetvelle) yazılıysa
`ready.screen_width_cm` ile gelir ve soru çıkmaz. Yoksa `null` gelir;
kalibrasyondan önce `ScreenSizeDialog` köşegeni (inç) açılır listeden sorar,
genişlik en-boy oranından hesaplanır ve `localStorage`'da saklanır
(`features/gaze/screenSize.ts`). "Bilmiyorum" yardımı tarayıcıdan tespit
edilen işletim sistemine göre kopyalanabilir komut (Windows PowerShell WMI,
Linux EDID `/sys/class/drm/*/edid` + od/awk, kurulum gerekmez; ikisi de
köşegeni inç yazar) ya da menü yolu (macOS: Bu Mac Hakkında) gösterir;
sekmeler yalnızca Windows / macOS / Linux. Kurulum ve sonuç ekranında "Ekran: 16″ (siz seçtiniz)"
yazar. Windows'tan sunucu tarafında otomatik okuma (eski `gaze/display.py`)
kaldırıldı: sunucu başka bilgisayardaysa yanlış ekranı ölçüyordu. Mesafe
`ready.screen_distance_cm` (45 cm, 18 Aralık kararıyla; yönergeyle sabit).

Eksikler: doğrulama sonucu yalnızca ekranda; deney kaydına girmesi K4a
(`calibration_sample.purpose: "validate"`) ile olacak. Kalibrasyon tarayıcı
belleğinde olduğu için adres değişince (sayfa yenilenir) silinir; bu yüzden
oturum baştan `?deney` adresiyle açılır ve serbest deneme de orada yapılır
(aşağıda, Kullanıcı testi).
İlk gerçek kamera denemesinde (26 Kasım, Yusuf) zincir uçtan uca çalıştı ama
imleç dikeyde kayıyor (ör. "j k l m" yerine hemen altındaki "Boşluk"). Bu,
10–13 Kasım ölçümlerindeki dikey hatayla uyumlu; ayrıca ana uygulamada ızgara
ekranın yalnızca alt %62'sini kapladığı için (`layout.ts` `GRID_AREA`) tuşlar
tam ekran `?bakis` ızgarasından ~%40 alçak. Izgara kararı ve θ bunu hesaba
katmalı. 27 Kasım'da aynı titreme `?bakis`'te de görüldü (alt sırada, ham y
aralığı -0,10–1,52'ye kadar büyüyor). Muhtemel sebep `relativeIris`'teki
`relY`'nin göz kapağı açıklığına bölünmesi: payda birkaç piksel ve aşağı
bakınca küçülüyor. Berkay'a bırakıldı (öneri: göz genişliğine bölen ek
öznitelik, `irisFeatures` içinde).
2 Aralık'ta doğrulama ekranıyla ilk ölçüm (Yusuf, art arda 3 kalibrasyon,
θ = 1,9°): ortalama 1,9 / 2,8 / 2,6°, yatay 1,3 / 1,1 / 1,5°, dikey
1,2 / 2,5 / 1,8°. Sınırın altına yalnızca ilk deneme indi (kıl payı); hata
farkını dikey belirliyor ve yeniden kalibrasyon iyileştirmedi (yorgunluk ya da
baş pozu kayması olabilir). Berkay'ın #44'ü (kalibrasyon sonunda baş pozunu
son ölçümle düzeltme) eski `GazeLive.tsx` kopyasına yazılmıştı; tek motora
geçildikten sonra çakıştığı için kapatıldı ve `useWebcamGaze.ts`'in `calibrate`
akışına taşındı: baş pozu turlarından sonra, model kurulur kurulmaz
`RECENTER_POINTS`'e bakılarak `recenter()` ile aynı ölçüm+düzeltme bir kez
daha, otomatik uygulanır (üç sayfaya birden geçer). Ana uygulamada son baş
pozu turu "aşağı" ve hemen ardından doğrulama geliyor; bu adım onu telafi
eder, ama dikey hatanın kendisini (ızgara/tuş boyutu kararı) çözmez — bkz.
PR #28 (`docs/gaze-protokol`). **Bu otomatik adım 23 Aralık'ta kaldırıldı**, bkz.
"Kalibrasyon değişiklikleri (22–24 Aralık)".
Yusuf'un PR #28 cevabına göre (4 Aralık): uyuşmazlık ölçekte değil, tuş
boyutunda (`browserGaze.ts`/`useWebcamGaze.ts` dokunulmaz); bunun yerine
`?bakis`'in TEST ızgarası `&alan=uygulama` ile ana uygulamanın tuş alanına
(`GRID_AREA`) daraltılabilir (`dwellTrial.ts` `parseArea`/`gazeToTile`; alanın
üstündeki bakış hiçbir hücreye düşmez, altı ve yanları 26 Aralık'tan beri kenardaki
hücreye sayılır) ve `&izgara=6x2` denenebilir (θ ≈ 2,6° vs
4×3'ün ≈ 1,9°). Karar henüz verilmedi: `?bakis&alan=uygulama` (4×3) kişi
başı 10 denemede ≥ 8/10 ise ızgara değişmez; değilse 6×2'ye geçilir (bkz.
PR #28'deki tam gerekçe).
22–23 Aralık'ta kalibrasyon belirgin değişti; ne yapıldığı, ölçümler ve açık
konular aşağıda "Kalibrasyon değişiklikleri (22–24 Aralık)" bölümündedir.
6 Aralık kararı (Berkay + Yusuf, `docs/oneri-canli-bakis-mesaji.md` K1–K5):
K1-a bu projenin kalıcı yoludur. K1-b (`gaze_features` mesajı, eşlemenin
sunucudaki `GazeMapper`'a geçmesi) yapılmadı, raporda gelecek çalışma olarak
geçer. Sunucudaki `calibration_sample` / `calibration_fit` ve `GazeMapper`
hiçbir sayfadan çağrılmıyor (ölü kod); testleri geçtiği için deneyden sonra
temizlenecek. Öznitelik vektörü deney kaydına yazılmaz (K2g). Baş aralık
dışı ve kırpış istemcide çözüldü (K3): o karelerde örnek gönderilmez, bu
bekleme deneme süresine girer ama kayıtta ayrıca görünmez (raporda sınırlama
olarak yazılacak). Doğrulama sonucunun kayda girmesi (K4a) Polat'ın cevabına
bağlı. `?bakis` sayfası sunucusuz, ortak motorla çalışan bir deneme aracı
olarak durur.

**Kullanıcı testi (`?deney`).** `study_start` → sunucu katılımcı kodundan
(K01, K02…; tek AB, çift BA) planı kurar ve `study_plan` döner →
arayüz her cümle için `trial_start` / `trial_end` yollar. Her olay
`data/sessions/<kod>/<tarih-saat>_<oturum>.jsonl` dosyasına satır tamponlu
yazılır.
Serbest deneme (yönerge 4.4b): `?deney`'de deney başlamadan "Serbest deneme"
düğmesi (`StudyControls`; kamera modunda yalnızca kalibrasyon kabul
edildikten sonra, fare modunda her zaman; `features/study/freePractice.ts`).
Durum `App.tsx`'te (`practiceStartedAt`), `useStudy`'ye dokunmaz. Klavye A
koşulundaki gibidir (`lettersOnly`: Tamamla, aday listesi yok, şema kilitli;
harf, Boşluk, Sil, Seslendir var). Sunucuya `study_start` gitmez, kayıt
dosyası açılmaz (`speak` gelse de `session.recorder` yok). Ekranda
"Serbest deneme · Ölçülmüyor" etiketi ve geçen süre / 2:00; süre dolunca
kendiliğinden bitmez, yürüten "Denemeyi bitir"e basar (klavye ve söylenenler
temizlenir). Sayfa değişmediği için kalibrasyon korunur.
Kullanıcı testi 4 kişilik ekiple yapıldığı için rapordaki analiz
betimseldir: `python -m gaze_aac.evaluation.study_descriptive --survey <anket.csv>`
(ön kayıt Bölüm 3.3). `gaze_aac.evaluation.study` cümle ayrıntısını ve p
değerlerini üretir; o p değerleri rapora konmaz.

**Model hattı.** `aac_sentences.jsonl` → `build_corpus` (tekrar ayıklama,
grup bazlı %80/%10/%10 bölme, `split` alanı dolu cümleler o kümede sabit) →
`data/processed/{train,val,test,training_pairs}.jsonl` → `finetune` (Colab) →
adaptör → `hf_local` ya da GGUF'a çevrilip `llamacpp` (demo bilgisayarı,
`llama-server --parallel 5`, `backend/scripts/llama_server.ps1`). GGUF'u
llama-server yükler; backend yalnızca `LLAMACPP_MODEL` (varsayılan
`turkish-gemma-aac-v3-Q4_K_M.gguf`, eski sürümler `-v2-` ve sürümsüz)
ile yüklü dosyayı açılışta `/props`'tan denetler ve uyuşmazlıkta uyarır.
Test kümesi koşusu (Çalışma A, kilitten sonra bir kez) llama.cpp ile değil,
Colab'da `hf_local` ve ışın aramasıyla yapılır, çünkü llama.cpp paralel
isteklerde tekrarlanabilir sonuç vermiyor. Defter:
`notebooks/test_kosusu_colab.ipynb`. Her koşul ayrı bir `simulate.py` çağrısıdır
(`--contexts without|with`), sıra ön kayıttadır.

## Kalibrasyon değişiklikleri (22–24 Aralık)

Durum: `feat/kalibrasyon-teshis` dalında, PR olarak **ekip incelemesi bekliyor**. Motor ortak olduğu için değişiklikler `?bakis`, ana sayfa ve `?deney`'in
üçünü birden etkiler. Backend, WS protokolü, `features.py` ve `features.ts`
değişmedi. Berkay'ın `fix/kalibrasyon-otomatik-ortalama-kaldir` dalı aşağıdaki
1. maddenin aynısını yapar; ikisi `useWebcamGaze.ts`'te çakışır, biri seçilmeli.

### Sorun neydi

İmleç dikeyde kayıyordu ve aynı kişide hata testten teste 2° ile 12° arasında
değişiyordu. İki sebep bulundu:

1. **Otomatik ortalama güvenilmezdi.** Kalibrasyon sonunda iki noktaya bakılıp
   eksen başına kazanç + kayma yeniden çözülüyordu (PR #44'ten). İki noktadan
   çözülen kazanç, tek noktadaki küçük hatayı bütün ekrana yayıyor.
2. **Dikey bakış göz bebeğinden çok göz kapağından okunuyordu.** Göz açıklığının
   hedef y ile korelasyonu −0,90…−0,97; `irisStableY` ise kapakların ORTASINA göre
   ölçtüğü için o da kapakla oynuyor. Kullanıcı aynı noktaya bakarken gözünü
   açınca imleç yukarı, kısınca aşağı gidiyordu (Yusuf'un gözlemi; hesapla
   ~16 cm ve ~17 cm, tuş satırı 6×2'de 6,3 cm).

### Ne değişti

| # | Değişiklik | Nerede |
|---|---|---|
| 1 | Kalibrasyon sonundaki otomatik `recenter()` kaldırıldı. Boşluk ile elle ortalama aynen duruyor. | `useWebcamGaze.ts` `calibrate` |
| 2 | Yerine 5 noktalı **ince ayar**: `FINE_TUNE_POINTS`'teki ortalama kayma kadar bütün tahminler kaydırılır, kazanca DOKUNULMAZ. En az 4 noktada geçerli kare yoksa uygulanmaz. Noktalar doğrulama noktalarından ayrıdır, yoksa hata olduğundan düşük görünür. | `browserGaze.ts` `fineTune` |
| 3 | "Aşağı" pozundan sonra "Başını düzelt" yazısı: en az 3 sn, baş ya da mesafe hâlâ sapıksa en çok 8 sn beklenir. | `useWebcamGaze.ts` `HEAD_SETTLE_MS`, `HEAD_SETTLE_MAX_MS` |
| 4 | **Dengeli karma model** (`BALANCED_SPEC`): irisin göz köşelerine göre konumu (`cornerIris`, sütun 10–13) + yaw + pitch + 0,35 ağırlıkla göz açıklığı. | `gazeLinear.ts` |
| 5 | Ridge cezası `ALPHA` 1 → 30. | `gazeLinear.ts` |
| 6 | Eski model (`LEGACY_SPEC`) aynı örneklerden ayrıca kurulur; tahmine girmez, yalnızca kıyas içindir. Kendisi de ince ayar ve `ALPHA = 30` kullanır, yani 22 Aralık'taki sürümün birebir aynısı değildir. | `useWebcamGaze.ts` `legacyRef` |
| 7 | Oturuş uyarısı: yüz boyu ilk 9 noktaya göre ±%8 değişirse (yaklaştın / uzaklaştın); ince ayar ve doğrulamada baş yaw 0,04 / pitch 0,03'ten çok saparsa. Yalnızca uyarır, tahmini durdurmaz. Başta yanlış mesafede oturmayı YAKALAMAZ. | `browserGaze.ts` `postureWarning` |
| 8 | Kamera doğrudan 1280×720 açılır (`CAMERA_SIZE`). Önce 640×480 açılıp `applyConstraints` ile büyütme isteniyordu, her zaman uygulanmıyordu. | `camera.ts`, `useFaceTracking.ts` |
| 9 | Ekrandaki mesafe tahmini en-boy oranını hesaba katar; 16:9'da 4/3 kat büyük çıkıyordu (45 cm'de ~58 cm). Kalibrasyona girmez. | `distance.ts` |
| 10 | D denemesine çıkış kilidi: bakış seçilen hücreden çıkmadan o hücre yeniden seçilmez (sunucudaki `DwellDetector` ile aynı kural). Yeni hedef kilitli hücrenin kendisiyse kilit kalkar. | `dwellTrial.ts` |
| 11 | (24 Aralık) Yeni modelde kenarlara esnetme ("köşe düzeltmesi") kaldırıldı; yalnızca `LEGACY_SPEC`'te duruyor. Sebep ve sayılar aşağıda, (f). | `browserGaze.ts` `fit`, `gazeLinear.ts` `stretchToEdges` |

Teşhis araçları (tahmini değiştirmez):

- **Sonuç ekranı** (`CalibrationScreen.tsx`): aynı doğrulama karelerinde eski ve
  yeni modelin hatası, ince ayarsız/ince ayarlı hata, kaydırma miktarı, baş farkı,
  gerçek kamera boyutu ve fps. `RecenterDetails` ve `lastRecenter` 22 Aralık'tan
  kaldı; otomatik adım kapalıyken `check.recenter` hep `null`, ekranda çıkmaz.
- **`?bakis` → "Sayıları indir"** (`calibrationDump.ts`): kare başına 32 sayı (12
  öznitelik + yalnızca gözlere ait 10 noktanın x, y'si). Görüntü ve 478 noktalı ağ
  yoktur; kendiliğinden kaydedilmez, sunucuya gitmez. **Bu dosyalar repoya konmaz.**
- **`?bakis` → D kaydı** (`dwell-trial@2`, `calibrationDump.ts` `TrialRow`): K4'ten
  sonra eklendi. Seçimlere ek olarak kare başına hedef, hücre, imleç konumu ve aynı
  32 sayı; yalnızca kullanıcı indirirse dosyaya yazılır, **repoya konmaz**. Zaman (`t`)
  kalibrasyon dökümüyle aynı saattir. Ana uygulama bu sayıları hesaplamaz ve göndermez.
- **`?bakis` → E tuşu:** eski modelin imlecini kesik çizgili daire olarak gösterir
  (D sırasında gizli). Göz sabitken kapağı açıp kısarak iki model karşılaştırılır.
- **`?kamera` → yüz koordinatları** (`faceCoords.ts`, `FaceCompare.tsx`): merkez iki
  dış göz köşesinin ortası, birim yaklaşık mm (dış köşeler arası 90 mm sayılır).
  R referans alır, C o anki farkı sütun olarak ekler. Hiçbir şey kaydetmez.

`irisFeatures().values` düzeni: 0–7 FEATURE_NAMES'in ilk sekizi (1 ve 3
`irisStableY` ile değiştirilmiş), 8–9 göz başına x·y çarpımı, 10–13 `cornerIris`.
Kırpış kapısı (4, 5) ve baş denetimi (6, 7) dizinle okur: **sırayı değiştirmeyin,
yeni öznitelik sona eklenir.**

### Ölçümler

Koşullar: aynı dizüstü (16,2″, 35,9 cm), kamera 1280×720, 45 cm hedef mesafe.
**fps:** 23 Aralık testleri ~30 fps (dosyası duran Y, Z, K3 ve K4'te ölçülü; ötekilerde Yusuf'un beyanı),
24 Aralık testleri (1-6) ~20 fps. 22 Aralık'ın dosyası duran iki kaydı da ~20 fps. Günler arasında ışık,
kod sürümü ve ızgara da değişti; bu yüzden iki günün farkı fps'in etkisi diye okunamaz.
Hata, modele girmeyen 6 doğrulama noktasının ortalamasıdır. Sınır θ: 4×3 için
2,7°, 6×2 için 3,7° (`&alan=uygulama` ile), düz `?bakis`'te 4,3° (tuşlar tam ekran
olduğu için klavyeyi temsil etmez). D: 700 ms ile 10 seçim, ölçüt ≥ 8/10.

**a) Otomatik ortalama neden kaldırıldı** (Yusuf; iki sütun aynı kareler):

| Ölçüm | ortalamasız | ortalamayla | |
|---|---|---|---|
| 22 Ara, A | 4,6° | 7,2° | reddedilmişti |
| 22 Ara, B | 6,6° | 5,7° | uygulandı |
| 22 Ara, C | 3,8° | 5,5° | uygulandı |
| 23 Ara, sabah | 3,7° | 2,8° | uygulandı |
| 23 Ara, test 1 | 2,8° | 4,0° | uygulandı |
| 23 Ara, test 2 | 4,2° | 5,7° | uygulandı |
| 23 Ara, test 3 | 2,9° | 6,6° | reddedilmişti |

7 ölçümün 5'inde kötüleştirdi ya da uygulansaydı kötüleştirecekti. 22 Aralık'ta
`?deney`'de görülen 12,2°'lik ölçümün sebebi bilinmiyor (teşhis satırı yoktu).

**b) Ara sürümler** (Yusuf, gözlüklü; Y: otomatik ortalama kapalı, eski model;
Z: + ince ayar, `ALPHA = 30`, çıkış kilidi):

| Test | Izgara | Hata / θ | D | Not |
|---|---|---|---|---|
| Y1 | 4×3 | 6,1° / 2,7° | 0/10 | D dosyası yok, Yusuf'un beyanı |
| Y2 | 6×2 | 2,2° / 3,7° | 8/10 | |
| Y3 (40 cm) | 6×2 | 3,5° / 3,7° | 7/10 | mesafe yanlıştı |
| Y3 (tekrar) | 6×2 | 3,4° / 3,7° | 8/10 | tekrar kararı sonuçtan sonra |
| Y4 | 4×3 | 2,1° / 2,7° | 7/10 | önceki 2 kalibrasyon baş bozulduğu için atıldı |
| Z1 | 6×2 | 4,4° / 3,7° | 9/10 | ince ayarsız 5,6° |
| Z2 | 6×2 | 5,3° / 3,7° | 9/10 | ince ayarsız 4,1°: ince ayar bozdu |

Z2'de ince ayarın bozması, sorunun kapakta olduğunu düşündürdü ve 4. maddeye götürdü.

**c) Göz sabitken kapak/kaş/baş oynatma** (Yusuf, `?kamera`; ölçülen kayma 8
kayıttaki modellere verilerek hesaplandı, + aşağı):

| Hareket | Köşeye göre dikey | Eski model | Yalnız köşe | Dengeli karma |
|---|---|---|---|---|
| Hafif kısma (%20) | −0,09 mm | +17 cm | +2 cm | +6 cm |
| Kocaman açma 1 | −0,61 mm | −16 cm | +13 cm | +4 cm |
| Kocaman açma 2 | −0,37 mm | −18 cm | +9 cm | +1 cm |
| Kocaman açma 3 | −0,28 mm | −18 cm | +7 cm | −1 cm |

Kaş kaldırma (0,01 mm) ve başı eğme (0,00 mm) köşeye göre ölçümü oynatmadı. Gözün
%45 ve %67 kapandığı kısmalar kırpış eşiğini (~%23) aştığı için imleç kaymaz, durur.
Yalnız köşe modeli de kapaktan bağımsız DEĞİL: göz kocaman açılınca MediaPipe irisi
aşağıda buluyor. Göz açıklığı ters yöne ittiği için ikisi birbirini dengeliyor; 0,35
ağırlık bu dengeye ve (d)'deki hataya bakılarak seçildi.

**d) Çevrimdışı karşılaştırma** (Yusuf'un 8 kaydı: Y'ler, 22 Ara C, Z1, Z2; hepsi
`ALPHA = 30`). İnce ayar kaydı olmayan 6 dosyada kaydırma, ölçülen nokta dışındaki 5
doğrulama noktasından hesaplandı; canlıdaki kazanç daha az olabilir.

| Model | ince ayarsız | ince ayarla |
|---|---|---|
| Eski | 3,5° | 3,2° |
| Yalnız köşe | 4,4° | 3,0° |
| **Dengeli karma** | 3,9° | **2,5°** (8 kaydın 7'sinde eskiden iyi) |

Yeni model ince ayara bağımlıdır; o adım atlanırsa eskisinden kötüdür.

**e) Son sürümle canlı testler** (eski ve yeni model aynı kareler):

| Test | Kişi | Izgara | Eski | **Yeni** / θ | D |
|---|---|---|---|---|---|
| K1 | Yusuf | 6×2 | 6,3° | **3,5°** / 3,7° | 7/10 |
| K2 (`K1-2`) | Yusuf | 6×2 | 3,5° | **2,9°** / 3,7° | 9/10 |
| K3 | Yusuf | 6×2 | 3,9° | **2,2°** / 3,7° | 10/10 |
| K4 | Yusuf | 6×2 | 1,95° | **1,92°** / 3,7° | 7/10 |
| Taha-1 | Taha | 4×3 | 2,6° | **1,8°** / 2,7° | 9/10 |

Beş testin dördünde yeni model daha iyi, K4'te ikisi aynı (dikeyde eski biraz iyi:
1,5° / 1,6°). Beşinde de ince ayar hatayı düşürdü (K1 5,1→3,5°, K2 4,6→2,9°,
K3 3,3→2,2°, K4 2,7→1,9°, Taha 2,9→1,8°). Önceden konan kural (Yusuf'un 3 testinin en az
2'sinde hata < θ VE D ≥ 8/10) K2 ve K3 ile sağlandı. K4 sonradan eklenen testtir;
önceden konan ölçütü (hata < 3,7° VE D ≥ 8/10) D yüzünden geçemedi. K3 sayaçta 2. deneme; ilk
kalibrasyonun neden bırakıldığı kayıtlı değil. K1, K2 ve Taha-1'in ham dosyaları
bu yazıldığında bulunamadı; sayıları inceleme sırasında dosyalardan okunmuştu. E testinde Yusuf, eski modelin imlecinin belirgin daha çok
kaçtığını gözledi (sayı yok). K1'de kaçırılan üç tuşun üçü de üst satırdaydı ve
alttaki seçildi; K4'te ise tersi oldu, kaçan üçü de alt satırdaydı ve tam üstündeki
seçildi (kayma yönü testten teste değişiyor). K1'de göz açıklığı kalibrasyon boyunca %13 azalmıştı, K2'de sabitti.

**f) 24 Aralık: kenarlara esnetme** (Yusuf, 20 fps; esnetme AÇIK sürümle ölçüldü):

| Test | Tuş alanı (4×3) | Eski | Yeni / θ | D |
|---|---|---|---|---|
| 1 | tam ekran (adres yanlıştı, ızgara kararına sayılmaz) | 2,9° | 1,6° / 4,3° | 10/10 |
| 2 | uygulama | 2,7° | 1,7° / 2,7° | 8/10 |

Test 2'de sağ alt tuş 11 sn sürdü: imleç ekranın dibine (y = 1,00) yapıştı, tuş alanı
ise 0,98'de bitiyor. Esnetme tahmini %11-19 büyütüyordu. Aynı kareler esnetmesiz yeniden
hesaplanınca doğrulama hatası ince ayarlı 6 kaydın 6'sında düştü: 1,6→1,2 · 1,7→1,1 ·
2,2→2,0 (K3) · 1,9→1,6 (K4) · 3,5→2,8 (Z1) · 3,4→3,2 (Z2). İnce ayar kaydı olmayan Y2 ve
Y4'te arttı (2,2→2,4 · 0,8→1,1). 8 seçenek aynı kayıtlarda denendi, yani canlıdaki kazanç
daha az olabilir. Sağ sütundaki aşağı kayma azaldı ama bitmedi (hesapla ekranın %13 ve
%19'u → %11 ve %14'ü; yarım tuş %10).

**Esnetmesiz sürümün ilk canlı testi** (24 Aralık, test 3; Yusuf, 4×3, `alan=uygulama`, 20 fps):
hata **2,4°** / 2,7°, D **9/10** (önceden konan kural: ızgara kararına bu sayılır). Eski model
3,4°; aynı kareler esnetmeyle yeniden hesaplanınca 3,4°. Kaçan tek seçim sağ sütunda, ortadan
alta (8→12, 1'den sayınca). Sol alt tuş 6,4 sn sürdü: karelerin yarısında (61/123) imleç tuş alanının altındaki
boşluktaydı, orada hiçbir tuş seçilmez. Aşağı kayma eğilimi sürüyor (10 hedefin 8'inde).

**Tekrar** (test 4; aynı kişi ve koşullar, ızgara kararında test 3'ün yerine geçmez): hata **2,1°** / 2,7°,
D **9/10**. Eski model 2,7°, esnetmeyle yeniden hesap 2,3°. Kaçan yine orta satırdan alta (7→11,
1'den sayınca). Alttaki tuş (11) 5,9 sn sürdü, karelerin 83/118'i alttaki boşluktaydı. Alt boşlukta
takılma `alan=uygulama` ile yapılan üç testin (2, 3, 4) üçünde de görüldü. İmleç D'de iki testte de
ortalama ekranın ~%6'sı kadar aşağıda; sebebi bilinmiyor, sabit kaydırma eklenmedi.

**Test 5 ve 6** (aynı kişi ve koşullar; Yusuf'un isteğiyle tekrar, karar yine test 3'e dayanır): 5'te hata
**2,2°**, D **8/10** (ekranda "Deneme 4": öncesinde kabul edilmeyen 3 kalibrasyon var, sebebi yazılmadı);
6'da **2,3°**, D **9/10**. 5'te kaçan iki seçim bir ÜST satıra gitti (11→7, 12→8, 1'den sayınca), D'de ortalama
kayma %3 yukarı; 6'da bir alt satıra (1→5), %3,5 aşağı. Yani kayma yönü kalibrasyondan kalibrasyona
değişiyor, sabit kaydırma doğru çözüm değil. Esnetmesiz sürümün dört testi (3-6): hata 2,1-2,4°, toplam
35/40; beş hatanın beşi de satır hatası. 3 ve 4'te görülen alt boşlukta uzun takılma 5 ve 6'da olmadı.
Aynı karelerde esnetmeli → esnetmesiz: 3,4→2,4 · 2,3→2,1 · **2,1→2,2 (kötüleşti)** · 2,6→2,3; ortalama 2,6° → 2,2°.

### Denenip eklenmeyenler (çevrimdışı)

- **Kazancı da çözen 5 noktalı düzeltme:** iki kayıtta hatayı belirgin artırdı.
- **`stableY × pitch`** (Berkay'ın önerisi): 3,93° → 3,87°, fark ihmal edilebilir.
- **İki gözün dikey farkı:** 3,93° → 3,98°; var olan iki sütunun doğrusal birleşimi,
  doğrusal modele yeni bilgi katmaz.
- **Roll, eski `relY`, iki gözün ortalaması, ince ayar noktalarını eğitime katmak:**
  tutarlı kazanç yok ya da belirgin kötü.
- **640×480'e dönmek:** yüz karede büyür ama daha az pikselle görünür (~267 → ~178 px).

### Bilinen sınırlar ve açık konular

- Kanıt az: tek dizüstü; esnetmesiz son sürüm yalnızca Yusuf'ta, 4 testte (3-6) denendi. Taha'nın testi
  esnetmenin kaldırılmasından öncedir, tekrarlanmalı. Ağırlık ve `ALPHA` yalnızca
  Yusuf'un gözlüklü kayıtlarıyla seçildi.
- **Kalibrasyondan sonraki dikey kayma açık sorun.** K4'te hata 1,9° iken D 7/10
  çıktı: doğrulama hatasının düşük olması tek başına yetmiyor. O D dosyası bakış konumunu
  ve göz açıklığını yazmadığı için sebebi görülemedi; kayıt bunun için genişletildi.
- Hafif kısmada ~6 cm kayma sürüyor (tek ölçüm); kapak zamanla düşünce imleç
  yanlış satıra geçebilir.
- Fiziksel sınır: 9 noktada ekranın %80'i, köşeye göre dikeyde yalnızca ~0,7 mm'dir
  (1–2 piksel); 0,1 mm ≈ 2,3 cm.
- **Izgara 6×2 (28 Aralık ekip kararı).** Ana klavye 6 sütun × 2 satır; 12 hücre, harf grupları ve
  `SUFFIX_TAGS` sırası aynı, eylemler alt satırın son 4 hücresi. Kuralın 4×3 adımı
  (`?bakis&alan=uygulama`, herkes) tamamlanmadan geçildi; ölçümler ve bu sapma ön kayıt günlüğüne yazılır.
  6×2'de tuşun kısa kenarı eni (pencerenin %15,2'si); ana uygulamadaki tuş `?bakis&izgara=6x2&alan=uygulama`
  hücresinden aralık (`GAP`) kadar dar olduğu için `?deney`'deki θ `?bakis`'tekinden biraz küçüktür.
- Sağ-sol hata farkı kayıttan kayda yön değiştiriyor; karar için kullanılmamalı.
- Gözlüksüz ölçüm yapılmadı, gözlüğün etkisi bilinmiyor.
- Klavyenin altındaki ince boşluğa (y > 0,98) düşen bakış hiçbir tuşu seçmiyordu; 26 Aralık'ta
  kenar tuşlarının seçim alanı ekran kenarına uzatıldı (`toDwellTargets`, `gazeToTile`).
- Ana sayfa ve `?deney` son sürümle kamerayla denenmedi.
- Çıkış kilidinden önceki D sonuçları (Y ve öncesi) sonrakilerle bire bir karşılaştırılmaz.
- `npm run lint` ESLint ayar dosyası bulamadığı için çalışmıyor (bu dalla ilgisi yok).

### İnceleyecekler için

1. `cd frontend && npm install && npm run typecheck && npm test` (130 test geçmeli).
2. `npm run dev`, sonra `http://localhost:5173/?bakis&alan=uygulama&izgara=4x3`
   (ya da `6x2`). Cetvelle 45 cm; kalibrasyonda göz doğal, baş sabit.
3. Sonuç ekranında θ'nın 2,7° (4×3) ya da 3,7° (6×2) olduğunu ve "İnce ayar:
   uygulandı" yazdığını denetleyin. Ekran görüntüsü alın, "Sayıları indir"e basın.
4. Devam edip D ile 10 seçim yapın (bu sırada Boşluk'a basmayın), sonra E ile kapak
   testini yapın. Sonucu beğenmediğiniz için tekrarlamayın; tekrarın sebebini yazın.
5. Koda bakarken öncelik: `gazeLinear.ts` (`cornerIris`, `BALANCED_SPEC`,
   `fitLinear`), `browserGaze.ts` (`fineTune`, `postureWarning`),
   `useWebcamGaze.ts` (`calibrate`).

Karar bekleyenler: dengeli karma + ince ayar `main`'e girsin mi,
`LEGACY_SPEC` kıyası ve teşhis satırları deneyden önce kaldırılsın mı (ızgara: 6×2, 28 Aralık).

## Çalıştırma ve test

Backend (`backend/` içinden, sanal ortam etkin):

```bash
pip install -e ".[dev]"            # [gaze] MediaPipe/OpenCV, [llm] torch/transformers/peft
cp .env.example .env               # Windows: copy
uvicorn gaze_aac.main:app --reload --port 8010
pytest                             # ~348 test
ruff check src tests && ruff format src tests
mypy src                           # strict
python -m gaze_aac.data.build_corpus
python -m gaze_aac.evaluation.simulate --providers mock ngram --schemes S1 S2 S3 S4
python scripts/export_schema.py    # messages.py değişince
```

Frontend (`frontend/` içinden):

```bash
cp .env.example .env
npm install
npm run dev          # http://127.0.0.1:5173, Vite /ws'i BACKEND_PORT'a (8010) vekiller
npm test             # vitest: features.ts == features.py, dwellTrial
npm run typecheck && npm run lint
```

Varsayılan kurulum hiçbir model indirmez: `GAZE_SOURCE=mouse`,
`EXPANDER_PROVIDER=mock`. Port 8010'dur çünkü Windows'ta 8000 sık sık
rezerve edilir. Ayrıntılı kurulum, ince ayar ve llama.cpp adımları
`docs/setup.md` içindedir.

## Bozulmaması gereken sözleşmeler

- **WS mesajları:** tek tanım `schemas/messages.py`. Değiştiren aynı PR'da
  `python backend/scripts/export_schema.py` çalıştırır (üretir:
  `frontend/src/types/messages.generated.ts`, `docs/ws-schema.json`) ve
  `docs/ws-protocol.md`'yi günceller.
- **Öznitelik vektörü:** 12 boyut, sıra sabit (`FEATURE_NAMES`). Sıra
  değişirse eğitilmiş kalibrasyonlar geçersizleşir. `features.py` ile
  `features.ts` birebir aynı kalmalı; ikisi de
  `frontend/src/features/gaze/__fixtures__/features.json`'a karşı test edilir.
  `features.py` bilerek değişirse `scripts/export_feature_fixture.py`
  yeniden çalıştırılır ve `features.ts` aynı şekilde güncellenir.
- **İstem:** eğitim ve çıkarım `nlp/prompts.py`'deki aynı fonksiyondan üretilir.
  İstemi değiştirmek eğitilmiş adaptörleri bozar.
- **S4 etiketleri:** 8 etiket, sabit sırayla yazılır; backend `SUFFIX_TAGS`
  ile frontend `layout.ts` aynı küme ve sırada. Zemberek'ten önceki ya da
  12 etiketli S4 sonuçları ve modelleri yenileriyle karşılaştırılamaz.
- **Aday kutucukları:** beş aday üst alanda tek satırda, yan yana durur
  (`CandidateList.tsx`, 26 Aralık). Kutucuğun kısa kenarı harf tuşununkinden
  (`KEY_SIZE`) küçük olmamalı: θ tuştan hesaplandığı için daha küçük aday, θ'yı
  geçen kalibrasyonda bile kayar (kamerayla denemede yanlış cümle seçildi). Ölçüm
  (Playwright, 1280×720'den 1920×1080'e 7 pencere boyutu, `?deney`'de hedef cümle
  görünürken): aday / tuş kısa kenar oranı 1,13–1,36; önceki alt alta ya da
  2 sütun × 3 satır düzende aynı koşulda 0,24–0,40'tı. 6×2'de (28 Aralık) tuşun kısa
  kenarı eni oldu ve ~%33 büyüdü; hedef cümle adayların üstünde ayrı satırdayken oran
  0,83–1,02'ye düştü. Bu yüzden deneyde hedef cümle sol sütunun (kısaltmanın) başında durur
  ve sol sütun dardır (`.composer`, pencerenin %16'sı): 8 pencere boyutunda (1280×720–1920×1200)
  oran `?deney`'de ve ana sayfada 1,04–1,07. Beş adayın eni en az beş tuş eni (%76) olmalı;
  sol sütun genişletilirse ya da üst alana satır eklenirse bu oran yeniden ölçülür. Yanıt süresi
  bu yüzden aday listesinin altında değil, durum çubuğundadır (`yanıt: … ms`).
- **Cümle normalleştirme:** `study/protocol.py:normalize_sentence` ile
  `frontend/src/features/study/normalize.ts` aynı kuralı uygular.
- **Simülasyon kuralları:** varsayılan deneme sınırı yok (`MAX_ROUNDS = 0`,
  20 Kasım ön kayıt kararı); ilk-1/ilk-5/MRR yalnızca ilk denemeden ölçülür.
  Simülasyon KSR'si (harf başına bir seçim) ile kullanıcı testi KSR'si (harf
  başına iki seçim + boşluk + seslendir) farklı tanımlıdır, aynı tabloda
  karşılaştırılmaz.

## Veri ve gizlilik kuralları

- **Test kümesi ön kayıt kilidine (`onkayit-v1`) kadar açılmaz**, sonra bir kez
  çalıştırılır (en geç 29 Aralık; `docs/hipotezler.md` 3.2). `test.jsonl` o zamana kadar yalnızca sızıntı
  denetiminde okunur; simülasyon varsayılan olarak doğrulama kümesinde ölçer. Koşu 26–28 Aralık'ta
  yapıldı (`results/onkayit-v1/`); test kümesi yeniden koşulmaz, ayar, istem ya da model değişirse
  yeni sonuç ek analizdir.
- Deney cümleleri (`data/study/sentences.json`) derleme eklenmez ve testler
  başladıktan sonra değiştirilmez; bir test bunu denetler, her kayıt dosyanın
  özetini taşır.
- Derleme cümle eklerken doğal Türkçe olmasına dikkat edin; aynı anlamdaki
  cümleler `group` ile bağlanır, bağlam (`context`) hedef cümleyi içermez.
- KVKK: kamera görüntüsü ve 478 noktalı yüz ağı hiçbir yere yazılmaz. Kayda
  yalnızca ekran konumu ve (en fazla 32 sayılık) öznitelik vektörü girer.
  `data/sessions/` repoya girmez.
- API anahtarları yalnızca `backend/.env` içinde durur.

## Kod kuralları

- Yorumlar, docstring'ler, hata mesajları ve belgeler Türkçedir; tanımlayıcılar
  İngilizce. Rapor (`report/`) İngilizcedir.
- Python 3.10+, ruff (satır 100), mypy strict. Ağır bağımlılıklar (mediapipe,
  torch, transformers) işlev içinde import edilir; testler ve simülasyon
  onlarsız koşmalı.
- Ayarlar kodda sabit değer olarak yazılmaz, `config.py` üzerinden gelir.
- Yeni şema: `AbbreviationScheme`'den türetip `register` ile kaydedin;
  simülasyon ve API otomatik görür. Yeni sağlayıcı: `ExpansionProvider`
  protokolünü uygulayıp `expander.build_provider`'a ve `config.ExpanderProvider`'a ekleyin.
- `main`'e doğrudan push yok, PR açılır. Dal adları: `feat/...`, `fix/...`,
  `docs/...`.
