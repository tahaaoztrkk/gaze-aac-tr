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
  features/keyboard/ layout.ts: 12 hücrelik ızgara, iki adımlı harf seçimi (grup → harf), S4 etiket satırı
  features/study/    useStudy (plan akışı), normalize.ts (sunucudaki normalize_sentence'ın eşi)
  features/gaze/     Tarayıcıda MediaPipe: camera, landmarker, useFaceTracking, features.ts
                     (features.py'nin birebir eşi), gazeLinear.ts, dwellTrial.ts (?bakis D denemesi),
                     browserGaze.ts + useWebcamGaze.ts (TEK bakış motoru: ?bakis, ana sayfa, ?deney)
  types/             messages.generated.ts (ÜRETİLİR, elle düzenlenmez), messages.ts

data/corpus/aac_sentences.jsonl   ~3.200 cümle (2.907 + 11 Aralık'ta 300 kısa), 6 kategori (repoda); çoğu
                                  yapay zekâyla taslaklandı, hepsini Taha okudu (rapor 3.1.6)
data/study/                       Kullanıcı testi cümleleri (sentences.json) ve anket şablonları
data/processed/, data/sessions/, models/, results/*   Repoya girmez (.gitignore)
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
ile aynı yoldan geçer. Kullanıcı "Tamamla"yı seçince `expand` gider,
`ExpansionService` sağlayıcıdan aday alır, her adayın kısaltmasını yeniden
hesaplayıp girilenle karşılaştırır (geri kontrol), `top_k`'dan az geçerli
aday kalırsa `EXPANDER_MAX_REFILLS` kadar yeniden ister ve `candidates` döner.
Seslendirme tarayıcıda yapılır; `speak` mesajı yalnızca kayıt içindir.

**Ana uygulama, kamera modu (`GAZE_SOURCE=webcam`; K1-a, projenin kalıcı yolu).**
App kaynağı `ready.gaze_source`'tan seçer (K5); sunucu bu ayarı yalnızca
bildirir. MediaPipe FaceLandmarker tarayıcıda koşar (`features/gaze/`),
`irisFeatures` (12 özniteliğin ilk 8'i + göz başına x·y çarpımı) çıkar.
`useWebcamGaze` tam ekran kalibrasyonu yürütür (9 nokta baş sabit + 4 baş
pozunda 5'er nokta), `browserGaze.ts` modeli kurar (StandardScaler + Ridge,
köşe düzeltmesi, kırpış kapısı, baş aralığı, iki noktalı ortalama) ve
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
denetimi, medyan) + `browserGaze.ts` (model, köşe düzeltmesi, doğrulama, θ).
Kalibrasyon ekranı da ortaktır (`CalibrationScreen`, `GazeHoldBanner`).
Kalibrasyonla ilgili her düzeltme yalnızca bu dosyalarda yapılır; `?bakis`'te
test edilir ve ana sayfaya ve `?deney`'e kendiliğinden geçer. Kopya yazılmaz.
Sayfalara özgü olanlar kendi dosyalarında: `?bakis` tam ekran ızgara, imleç,
One Euro (sunucusuz olduğu için), D dwell denemesi; doğrulama
kapalı (`validate: false`). Ana uygulama: klavye, sunucuya `gaze`, doğrulama
açık. (Önceden `GazeLive.tsx` kendi kopya kalibrasyonunu taşıyordu; ana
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
PR #28 (`docs/gaze-protokol`).
Yusuf'un PR #28 cevabına göre (4 Aralık): uyuşmazlık ölçekte değil, tuş
boyutunda (`browserGaze.ts`/`useWebcamGaze.ts` dokunulmaz); bunun yerine
`?bakis`'in TEST ızgarası `&alan=uygulama` ile ana uygulamanın tuş alanına
(`GRID_AREA`) daraltılabilir (`dwellTrial.ts` `parseArea`/`gazeToTile`; alan
dışı bakış hiçbir hücreye düşmez) ve `&izgara=6x2` denenebilir (θ ≈ 2,6° vs
4×3'ün ≈ 1,9°). Karar henüz verilmedi: `?bakis&alan=uygulama` (4×3) kişi
başı 10 denemede ≥ 8/10 ise ızgara değişmez; değilse 6×2'ye geçilir (bkz.
PR #28'deki tam gerekçe).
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
- **Cümle normalleştirme:** `study/protocol.py:normalize_sentence` ile
  `frontend/src/features/study/normalize.ts` aynı kuralı uygular.
- **Simülasyon kuralları:** varsayılan deneme sınırı yok (`MAX_ROUNDS = 0`,
  20 Kasım ön kayıt kararı); ilk-1/ilk-5/MRR yalnızca ilk denemeden ölçülür.
  Simülasyon KSR'si (harf başına bir seçim) ile kullanıcı testi KSR'si (harf
  başına iki seçim + boşluk + seslendir) farklı tanımlıdır, aynı tabloda
  karşılaştırılmaz.

## Veri ve gizlilik kuralları

- **Test kümesi Ocak'a kadar açılmaz.** `test.jsonl` yalnızca sızıntı
  denetiminde okunur; simülasyon varsayılan olarak doğrulama kümesinde ölçer.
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
