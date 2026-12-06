<!-- Berkay, Yusuf ile paylaştı — 8 Kasım 2026, 20 Kasım'da karar belgesine çevrildi -->

# Karar belgesi: canlı bakış protokolü, tuş boyutu ve ızgara

Durum: **Berkay (Kişi 1) ve Yusuf (Kişi 3) birlikte dolduracak.** Her kararda
öneri ve seçenekler var; "Karar" satırı toplantıda yazılır. Kararlar
kesinleşince `schemas/messages.py`, üretilen TypeScript tipleri ve
`ws-protocol.md` aynı PR'da güncellenir.

## 1. Bugünkü durum (20 Kasım)

- Kamera tarayıcıda çalışıyor (`?kamera`, #24). 12 öznitelik TypeScript'te
  ve Python'la birebir aynı (#26).
- `?bakis` tarayıcıda kalibre edip bakılan yeri gösteriyor; **D** ile 10
  denemelik dwell oturumu var (#26).
- Sunucudaki kalibrasyon modeli ölçümlere göre düzeltildi (#27): 1. derece,
  baş öznitelikleri yalnızca kalibrasyonda baş oynadıysa, kırpışlar eleniyor.
  `in_calibrated_pose()` başın kalibrasyon aralığında olup olmadığını söylüyor.
- **Eksik:** kamera arayüze bağlı değil. `ws.py` öznitelik almıyor
  (`session.map_features` hiç çağrılmıyor). `App.tsx` kaynağı `'mouse'`
  olarak sabit tutuyor. Kalibrasyon ekranı yok.

## 2. Protokol kararları

### K1. Kamera modu arayüze nasıl bağlanacak?

Tarayıcıda yalnızca öznitelik var; öznitelikten ekrana eşleyen bir model
gerekiyor.

| Seçenek | Ne yapılır | Artı | Eksi |
|---|---|---|---|
| **a. Kestirme** | `?bakis`'teki tarayıcı içi model App'e taşınır, tahmin mevcut `gaze` mesajıyla gider | Protokol değişmez; en hızlı uçtan uca | Model iki yerde (tarayıcı ve sunucu); deney kaydına öznitelik girmez |
| **b. Kalıcı: `gaze_features`** | Tarayıcı 12 sayı gönderir, eşlemeyi sunucu yapar | Tek model (#27), kayıtta öznitelik, mimariye uygun | Şema, ws ve kalibrasyon ekranı birlikte değişir |
| c. Mevcut `gaze`'i genişletmek | `point` ya da `features` | Tek mesaj tipi | "Tam olarak biri dolu" denetimi; fare yolu değişir |

**Öneri:** Bu hafta (a) ile gözle uçtan uca bir cümle yazılsın. Gelecek
hafta (b)'ye geçilsin. (c) yapılmasın.

Önerilen mesaj (b için):

```json
{"type":"gaze_features","features":[0.48,0.52,0.47,0.51,0.31,0.30,0.01,-0.04,0.02,0.21,0.01,0.01],"t":12.340,"confidence":0.93}
```

Sunucu `map_features` → `process_gaze` yapar. `gaze`, `dwell_progress` ve
`selection` hiç değişmez.

**Karar (6 Aralık, Berkay + Yusuf):** (a) bu projenin kalıcı yolu. (b)
yapılmadı, raporda future work olarak geçer. CLAUDE.md'deki "Kalıcı yol
(K1-b) … karar bekliyor" cümlesi ve `useGazeSource.ts`'teki ilgili yorum
Yusuf tarafından düzeltilecek.

### K2. `gaze_features` ayrıntıları (K1-b seçilirse)

| # | Konu | Öneri |
|---|---|---|
| 2a | Alanlar | `features`: tam 12 sayı, `FEATURE_NAMES` sırası (model sütun seçer, istemci hep 12 gönderir). `t`: `performance.now()/1000`. `confidence`: göz açıklığından |
| 2b | Yüz yokken | Mesaj gönderilmez |
| 2c | Kırpış | Gönderilir. Sunucu `confidence < 0.3` olanı eşlemeye sokmaz, imleci yerinde tutar, dwell sıfırlanmaz |
| 2d | Kalibrasyondan önce | İstemci göndermez. Gelirse sunucu bir kez `error{code:"not_calibrated"}` döner, sonrakileri atar |
| 2e | Yanlış boy | `error{code:"bad_features"}` (model 12 değilse zaten hata veriyor) |
| 2f | Hız | Kare başına bir mesaj (~30 Hz), kuyruk yok |
| 2g | Kayıt | Deney kaydındaki `gaze` olayına öznitelik vektörü de yazılsın; görüntü yine yazılmaz |

**Karar (6 Aralık, Berkay + Yusuf):** K1-b seçilmediği için `gaze_features`
mesajı eklenmedi; bu madde kapandı. Var olan `calibration_sample`/
`calibration_fit` sunucu mesajları (GazeMapper için, bugün hiçbir sayfadan
çağrılmıyor) deneyden önce silinmeyecek — testler geçiyor, şu an bir zararı
yok, risk almaya değmez; deneyden sonra temizlenecek. 2g (öznitelik vektörü
deney kaydına yazılsın mı?): **hayır** — (a) yolunda zaten yazılmıyor, KVKK
tarafı en sade haliyle kalıyor.

### K3. Baş kalibrasyon aralığının dışına çıkınca

`?bakis`'te imleç donuyor ve "başın uzaklaştı" yazıyor. Sunucuda
`in_calibrated_pose()` hazır. **Öneri:** sunucu `gaze` mesajına isteğe bağlı
`hold: "head" | "blink" | null` alanı eklesin. Arayüz imleci soluklaştırıp
nedeni yazar, dwell ilerlemez. Kullanıcıya "ortadaki noktaya bak" ile tek
noktalı düzeltme önerilir (`?bakis`'teki Boşluk).

**Karar (6 Aralık, Berkay + Yusuf):** Sunucu mesajına `hold` alanı eklenmedi;
ihtiyaç tamamen istemcide karşılandı (`browserGaze.ts`'in `estimate()`'i
`hold` döndürüyor, `useWebcamGaze.ts` o karede sunucuya örnek göndermiyor,
`GazeHoldBanner` nedeni ekranda yazıyor). Eksik: sunucu, kullanıcının baş/
kırpış yüzünden ne zaman beklediğini bilmiyor; bu süre deneme süresine
giriyor ama kayıtta görünmüyor. Deneyi engellemiyor (analiz betimsel);
raporda bir cümleyle belirtilecek.

### K4. Kalibrasyon mesajları

| # | Konu | Öneri |
|---|---|---|
| 4a | Doğrulama noktaları | `calibration_sample.purpose: "fit" \| "validate"` (varsayılan `fit`). Rapordaki hata yalnızca `validate` örneklerinden. Bugün hata eğitim örnekleriyle ölçülüyor, bu ezberi ölçer |
| 4b | Yeniden kalibrasyon | `calibration_start` mesajı: sunucu eski örnekleri siler (`reset_calibration()` bugün hiç çağrılmıyor; ikinci kalibrasyon eskisinin üstüne ekleniyor) |
| 4c | Baş pozlu turlar | Kalibrasyon ekranı `?bakis` gibi: 9 nokta baş sabit + 4 baş pozunda (sağ, sol, yukarı, aşağı) 5'er nokta. Turlar olmazsa sunucu baş özniteliklerini kullanmaz, model yine çalışır ama baş oynayınca hata büyür |
| 4d | Ekran | Kalibrasyon ve klavye aynı pencere boyutunda (tam ekran) |

**Karar (6 Aralık, Berkay + Yusuf):** 4a/4c/4d'nin niyeti istemcide çözüldü
(doğrulama noktaları `VALIDATION_POINTS` modele girmiyor; baş pozlu turlar
`HEAD_POSES` var; kalibrasyon `requestFullscreen()` ile tam ekran ve
pencere boyutu `sameWindow()` ile denetleniyor). 4b otomatik: her
`calibrate()` çağrısı modeli sıfırdan kuruyor. Ama 4a'nın asıl sorusu —
doğrulama sonucu deney kaydına girsin mi? — hâlâ açık: **istemcide çözüldü,
kayda yazılması Polat'ın cevabına bağlı** ("not formu yeterli mi, kayda mı
girmeli?", Görev 6a). Sunucu tarafında yeni bir kalibrasyon mesajı
eklenmedi (K1-a seçildiği için gerekmedi).

### K5. Bakış kaynağını kim seçer?

**Öneri:** Arayüz `ready.gaze_source` değerine göre seçsin. Tek ayar
sunucunun `.env`'indeki `GAZE_SOURCE` olsun. `App.tsx` bugün `'mouse'`
olarak sabit.

**Karar (6 Aralık, Berkay + Yusuf):** Öneri aynen uygulandı — sunucu
`ready.gaze_source` (backend `.env` `GAZE_SOURCE`) döner, `App.tsx`/
`useGazeSource.ts` buna göre `mouse`/`webcam` seçer.

## 3. Tuş boyutu ve ızgara (ölçüm sonuçlarına göre)

Ölçüm: `docs/olcum-yonergesi-goz.md`. 20 Kasım'da yazılan ilk karar kuralı
(aşağıdaki güncel kuralla değiştirildi), 2–4 Aralık ölçümleri ve Yusuf'un
incelemesiyle geçersiz kaldı.

**2 Aralık ölçümü (Yusuf, doğrulama ekranıyla, art arda 3 kalibrasyon,
θ = 1,9°):** ortalama hata 1,9 / 2,8 / 2,6°; yatay 1,3 / 1,1 / 1,5°; dikey
1,2 / 2,5 / 1,8°. Sınırın altına yalnızca ilk deneme indi (kıl payı); hata
farkını **dikey** belirliyor, yeniden kalibrasyon iyileştirmedi.

**Yusuf'un incelemesi (4 Aralık, "?bakis dikey kayma — ızgara uyuşmazlığı"
cevabı):**

- Doğru olan: ana uygulamada tuşlar `?bakis`'tekinden ~%40 alçak (4×3, alt
  %62'de), aynı açısal hata alçak tuşta komşu satıra taşıyor (26 Kasım'daki
  "j k l m" yerine "Boşluk" bununla uyumlu).
- Yanlış olan: uyuşmazlık **ölçekte değil, tuş boyutunda**. Kalibrasyon ana
  uygulamada da tam ekran yapılıyor, model tahmini ve tuşlar aynı pencere
  çerçevesinde; eşlenecek iki ayrı koordinat yok. Bu yüzden `browserGaze.ts`/
  `useWebcamGaze.ts`'e bir rescale adımı eklemek (8 Kasım taslağının
  seçenek 2'si) **yanlış tahmini bozar** (ekran ortasına bakış ikinci sıraya
  kayar) ve tek motor olduğu için `?bakis`'i de etkiler — ayrı tutulamaz.
  Eski karar kuralındaki "4×3'te `?bakis` ≥ 8/10" ölçütü de tam ekran
  tuşlarla ölçülüyordu (ana uygulamadakinden ~%60 yüksek), yani fazla
  iyimserdi.
- Eksik olan: θ zaten tuş boyutunu içeriyor (θ = atan((k/2)/60); 16″ 16:9'da
  4×3 alt %62'de k ≈ 4,0 cm → θ ≈ 1,9°). Ölçülen hata (1,9/2,8/2,6°) θ'dan
  büyük — sorun "bir satır kayması" değil, hatanın tuştan büyük olması.
  Dikey hatanın kendisi (ve dakikalar içindeki kayması) ayrı bir sorun,
  ızgara kararı bunu çözmez, yalnızca tolere eder.

**Güncel karar kuralı (Yusuf'un önerisi, PR #28):**

1. `browserGaze.ts`/`useWebcamGaze.ts`'e dokunulmaz: ölçekleme yok,
   kalibrasyon tam ekran kalır.
2. `?bakis`'te yalnızca TEST ızgarası değişir: `&alan=uygulama` eklenince
   ızgara ana uygulamanın tuş alanına (`layout.ts` `GRID_AREA`) daralır,
   `&izgara=6x2` ile 6×2 de denenebilir (uygulandı — bkz. `dwellTrial.ts`
   `parseArea`/`gazeToTile`, `GazeLive.tsx`, commit `178c281`).
3. Denenecek: `?bakis&alan=uygulama` (4×3) ve
   `?bakis&izgara=6x2&alan=uygulama`, kişi başı 10 deneme.
4. 6×2 neden: hata dikeyde büyük olduğu için tuşu daraltıp uzatmak alanı
   doğru yöne verir; 16″/60 cm'de 4×3 → θ ≈ 1,9°, 6×2 → θ ≈ 2,6°. 12 hücre
   aynı kalır (7 grup + Boşluk + 4 eylem), harf grupları ve `SUFFIX_TAGS`
   sırası değişmez. (Alternatif: 4×3'ü alt %72'ye büyütmek → θ ≈ 2,2°; üstteki
   aday alanı daralır.)
5. **Karar kuralı:** `?bakis&alan=uygulama` (4×3) herkeste ≥ 8/10 ise ızgara
   **değişmez**. Değilse 6×2'ye geçilir: `layout.ts`'i Yusuf çevirir
   (eylemler alt satırın son 4 hücresi), Taha'ya haber verilir, tuşun kısa
   kenarı (k) deney ekranında cetvelle ölçülür, θ Polat'a iletilir.

Seçilen düzenin şemalara etkisi (S1–S4'te tuş sayısı, grup adımı) Yusuf'un
kararı.

**Bugünkü sıra (Yusuf, 6 Aralık):** K1–K5'in hiçbiri deneyi engellemiyor;
tek engel bu madde. Sıra önemli — #57 baş pozu düzeltmesini içeriyor ve
ölçümü etkiliyor, bu yüzden #58'den önce birleştirilmeli:

1. PR #57 birleştirilir (baş pozu/post-cal düzeltmesi).
2. PR #58 birleştirilir (`&alan=uygulama`, `&izgara=6x2`).
3. Herkes `?bakis&alan=uygulama` ile 10 deneme yapar.
4. Sonuca göre 4×3'te kalınır ya da 6×2'ye geçilir (6×2 olursa `layout.ts`'i
   Yusuf yazar, S4 satırı için Taha'ya sorulur).
5. Tuş cetvelle ölçülür, θ Polat'a iletilir.

| Ölçüm | Değer |
|---|---|
| `?bakis&alan=uygulama` (4×3), kişi başına doğru / 10 | |
| `?bakis&izgara=6x2&alan=uygulama`, kişi başına doğru / 10 (gerekirse) | |
| Seçilen düzen ve tuş boyutu (cm, cetvelle ölçülmüş) | |

**Karar:** ______________________ *(deneme tamamlanınca doldurulacak)*

## 4. Kim ne yapacak

### Berkay

- [x] MediaPipe tarayıcıda (`?kamera`)
- [x] 12 öznitelik TypeScript'te, Python'la eşitlik testi (#26)
- [x] Sunucu modeli: 1. derece, koşullu baş pozu, kırpış filtresi (#27)
- [x] `?bakis` dwell denemesi ve `?olcum` analiz betiği (#26, #27)
- [ ] 3 kişilik ölçüm (biri gözlüklü, 60 cm, tam ekran); özet sayılar
- [ ] K1–K5 ve tuş boyutu kararı Yusuf'la

### Yusuf

- [ ] K1-a: `?bakis` eşlemesini App'e bağlamak, `gaze` ile göndermek
- [ ] Kalibrasyon ekranı (K4: 9 nokta + baş pozlu turlar + doğrulama noktaları, tam ekran)
- [ ] K1-b ve K2–K5: şema, `export_schema.py`'deki `CLIENT_MODELS`, üretilen tipler, `ws-protocol.md`, `ws.py`, `App.tsx` (gelecek hafta)
- [ ] Seçilen ızgaraya göre klavye düzeni
