# Bitirme raporu (Word)

Rapor İngilizce yazılır ve bölümün resmî şablonundan kurulmuş **`rapor.docx`** dosyasıdır. Tek kaynak bu
dosyadır (1 Aralık kararı; LaTeX taslağı bu dosyaya taşındı, eski hâli git geçmişinde).

Şablon ve yazım kılavuzu: [Bilgisayar Mühendisliği, Bitirme Projesi sayfası](https://muhendislik.sivas.edu.tr/bilgisayar-muhendisligi-bolumu-bitirme-projesi)
("Computer-Engineering-Graduation-Project-Writing-Guide" ve "-Report"). Kılavuzda yazmayan konularda APA 7 geçerlidir.

## Nasıl çalışıyoruz

- `.docx` birleştirilemez: **aynı anda yalnızca bir kişi düzenler.** Düzenlemeye başlamadan ekip kanalına yaz, `main`'den
  dal aç (`docs/rapor-...`), işin bitince PR aç ve birleşmesini bekle. Sonraki kişi güncel `main`'den başlar.
- Gözden geçirme PR'da yapılır: CI'ın ürettiği PDF'e bakılır, yorumlar PR'a yazılır. Word'ün "Değişiklikleri İzle" özelliği
  gerekirse kullanılabilir, ama PR'dan önce kabul edilip kapatılmalı.
- Bölüm sahipleri: Yöntem, deney ve analiz → Polat; Sistem (3.1) → ilgili kısmın sahibi (Berkay, Yusuf, Taha);
  Model, derlem ve Çalışma A → Taha. Polat bütün raporun editörüdür.

## Bölüm yapısı (kılavuz 5.2)

1. INTRODUCTION (alt başlık yok, düz metin) · 2. LITERATURE REVIEW · 3. MATERIALS AND METHODS (3.1 System, 3.2 Study A,
3.3 Study B) · 4. FINDINGS AND DISCUSSION · 5. CONCLUSION AND RECOMMENDATIONS · REFERENCES · Ekler.

## Biçim kuralları (kılavuzdan, Word'de stiller hazır)

- Başlıklar yalnızca şablon stilleriyle: **Heading 1** (bölüm, BÜYÜK HARF), **Heading 2** (Her Kelimenin İlk Harfi Büyük),
  **Heading 3** (yalnızca ilk harf büyük). Numaralar stilden gelir, elle yazılmaz.
- Metin: Normal stil (Times New Roman 12, 1,5 satır). Üçüncü şahıs; "we", "I" kullanılmaz.
- Tablo başlığı tablonun **üstüne** "Table" stiliyle, şekil başlığı şeklin **altına** "Figure" stiliyle; numara bölüme göre
  (Table 3.1, Figure 4.2), sonda nokta yok. Listeler (LIST OF TABLES / FIGURES) bu stillerden kurulur.
- Denklem numarası sağda parantezle, metinde "Eq. 3.2".
- Kaynak gösterme yazar-yıl: (Wobbrock, 2007), (Demirkol and Şeneler, 2018), Cai et al. (2022). Kaynakça soyada göre
  alfabetik, örnekler kılavuzun 6.3 bölümünde; dergi ve kitap adı italik, kısaltılmaz.
- İçindekiler ve listeler alandır: kaydetmeden önce **Ctrl+A, F9** (ya da sağ tık → Alanı Güncelleştir).
- Bölümler tek numaralı sayfada başlar (bölüm sonları hazır). Ön sayfalar romen, Giriş'ten itibaren 1, 2, 3.
- Bitmemiş yerler **sarı vurgulu, kalın `[TODO: ...]`** ile işaretlenir. Teslimden önce PDF'te "TODO" araması sıfır olmalı.

## Bulgular: Çalışma A (test günü)

Sonuç sayıları rapora elle yazılmaz; tablolar, Şekil 4.1 ve giriş cümlesi sonuç dosyalarından üretilir. Test kümesi
kilitten sonra bir kez koşulduktan sonra (komutlar repo kökünden, sanal ortam etkin):

1. Simülasyon (Taha): `python -m gaze_aac.evaluation.simulate --corpus data/processed/test.jsonl ... --out results/test.csv`
   cümle başına `results/test_cumleler.csv` yazar. Modeller ayrı koşulduysa her koşunun `_cumleler.csv` dosyası 2. adıma
   birlikte verilir.
2. Ön kayıtlı testler:

   ```bash
   git show 4795668:data/corpus/aac_sentences.jsonl > results/derlem_4795668.jsonl
   python -m gaze_aac.evaluation.hypotheses_a results/test_cumleler.csv \
       --primary-corpus results/derlem_4795668.jsonl --expect-primary 295 --out results/hipotez_a
   ```

   İnce ayarlı model llama.cpp ile koşulduysa `--finetuned llamacpp` eklenir (model adı `saglayici` sütunundaki addır).
3. Rapora işleme (bir kez `pip install python-docx matplotlib`):

   ```bash
   python report/tools/bulgular_a.py results/hipotez_a --docx report/rapor.docx
   ```

   4.1'deki TODO'nun yerine giriş cümlesi, Tablo 4.1 (birincil kümede bütün koşullar), Tablo 4.2 (ön kayıtlı testler),
   Şekil 4.1 ve Tablo 4.3 (ince ayarlı, bağlamsız: 295 / 325 / 30 cümle) girer; yorum için iki TODO kalır. 2. adımda
   `--finetuned` ya da `--zeroshot` verildiyse burada da aynısı verilir (`--bigram` varsayılanı `ngram`). Betik TODO'yu
   bir kez değiştirir; yeniden üretmek için `rapor.docx` önceki commit'ten geri alınıp yeniden çalıştırılır.
4. `results/*.csv` repoya girmez. Rapordaki sayıların izi sürülebilsin diye test koşusunun çıktılarının
   (`hipotez_a.md`, `hipotez_a_testler.csv`, `hipotez_a_betimsel.csv`, cümle başına dosya) `git add -f` ile aynı PR'a
   eklenmesi önerilir; içlerinde kişisel veri yok, cümleler zaten derlemde.

**Yapıldı (28 Aralık).** Test koşusunun 27 çıktı dosyası ve Şekil 4.1'in PNG'si `results/onkayit-v1/` altında (koşu kaydı
`docs/hipotezler.md` günlüğünde). Rapora `python report/tools/bulgular_a.py results/onkayit-v1/hipotez_a --docx
report/rapor.docx` ile işlendi; 4.1'in iki yorum TODO'su ve 4.4.1'deki "Deviations after locking" aynı PR'da metinle
dolduruldu (sayılar aynı dosyalardan okundu). Bundan sonra yeniden üretmek gerekirse o metin elle korunur.

Prova: doğrulama kümesi çıktılarıyla `--deneme --out /tmp/deneme.docx`. Başlıklara ve şekle DENEME damgası basar, asıl
rapora yazmayı reddeder.

## Bulgular: Çalışma B (oturumlardan sonra)

1. Anket `data/sessions/anket.csv` olarak, kalibrasyon not formu çift girişle denetlenip `data/sessions/kalibrasyon.csv`
   olarak girilir (şablonlar `data/study/`).
2. Betimsel tablolar:

   ```bash
   python -m gaze_aac.evaluation.study_descriptive --survey data/sessions/anket.csv \
       --calibration data/sessions/kalibrasyon.csv
   ```

   `data/sessions/analiz/` altına `katilimci_tablosu.csv`, `kosul_ozeti.csv` ve `kalibrasyon_tablosu.csv` yazar.
3. Rapora işleme:

   ```bash
   python report/tools/bulgular_b.py data/sessions/analiz --survey data/sessions/anket.csv --docx report/rapor.docx
   ```

   4.2'deki TODO'nun yerine giriş cümlesi, Tablo 4.4 (kalibrasyon), Tablo 4.5 (katılımcı başına), Tablo 4.6 (koşul
   başına), Şekil 4.2 (katılımcı başına WPM) ve Tablo 4.7 (kısa maddeler) girer; yorum için TODO kalır. Ön kayda göre
   p değeri yoktur. `data/sessions/` repoya girmez; rapordaki tablolar bu dosyalardan üretilir.

Prova: yapay veriyle `--deneme --out /tmp/deneme.docx` (DENEME damgası, asıl rapora yazmaz).

## Kaynaklar

Bir kaynak, ekipten biri açıp kontrol ettikten sonra rapora girer; kim, ne zaman ve neye baktığı aşağıya yazılır.

| Kaynak | Kontrol eden, tarih | Neye bakıldı |
| --- | --- | --- |
| Demirkol and Şeneler (2018), SUS-TR | Polat, 10 Kasım | Maddeler PDF'teki Tablo A2 ile karşılaştırıldı; cilt 11, sayı 3 DergiPark'taki gibi (PDF başlığı "Yıl: XI, Sayı: Eylül-2018"); DOI 10.29217/uujss.495 |
| Wobbrock (2007), Measures of Text Entry Performance | Polat, 25 Kasım | Bölüm PDF'i (faculty.washington.edu/wobbrock/pubs/text-07.pdf): Denklem 3.1; kitap adı ve editörler (PDF s. 2), Morgan Kaufmann 2007 (s. 3); basılı sayfa 48 (PDF s. 5) – 74 (PDF s. 31), açılış sayfası numarasız, bölüm s. 47'de başlar |
| Cai et al. (2022), Context-Aware Abbreviation Expansion | Polat, 25 Kasım | ACL Anthology PDF (2022.naacl-main.91): başlık ve altı yazar s. 1; özet: 64B parametre, 10 karaktere kadar >%70 tam genişletme, KSR ~%77; sayfa 1261–1275; DOI 10.18653/v1/2022.naacl-main.91 |
| Cai et al. (2024), Using LLMs to accelerate communication for eye gaze typing users with ALS | Polat, 21 Aralık (Claude da okudu) | Yayıncı PDF'i: *Nature Communications* (2024) 15:9449, DOI 10.1038/s41467-024-53873-3; 16 yazar (ilk Shanqing Cai, son Michael P. Brenner); özet: çevrim dışı simülasyonda %57 daha fazla hareket tasarrufu, 19 kişilik AAC kullanmayan pilot (mobil), iki ALS'li göz kullanıcısında %29–60 hız artışı; giriş: AAC kullanmayanlarda genel hız akıllı klavyelere benzer; kısaltma: kelime baş harfleri + gerektiğinde ek harf/kelime; bir kullanıcı 10,4 ± 2,6 WPM, taban çizgisinden %28,8 hızlı |
| Lewis (2018), The System Usability Scale: Past, Present, and Future | Polat, 21 Aralık (Claude da okudu) | Yayıncının **çevrim içi ilk** PDF'i (30 Mart 2018), sayfalar 1–14 kendi numarasıyla; cilt/sayı/sayfa (34(7), 577–590) bu PDF'te yok, DBLP'den. Basılı s. 4: 68, Sauro–Lewis eğri not ölçeğinin dayandığı verinin ortalaması ve ölçeğin tam ortası (C), mutlak ölçekte D; basılı s. 11: o veri ~2011'e ait, yeni veritabanında ortalama 70,8. Raporda sayfa verilmiyor (aktarım, alıntı değil) |
| Oflazer (2014), Turkish and its challenges for language processing | Polat, 21 Aralık (Claude da okudu) | Yayıncı PDF'i: *Lang Resources & Evaluation* (2014) 48:639–653, DOI 10.1007/s10579-014-9267-2; sayı numarası (4) PDF'te yok, DBLP'den. Basılı s. 639 özet: zorlukların çoğu biçimbilimden ve biçimbilim–sözdizimi etkileşiminden; s. 641: kelimeler çok sayıda çekim ve yapım eki alır, örnek *yap+abil+ecek+se+k* "if we will be able to do (it)". Olumsuzluk ekine örnek yok; rapordaki "gelemeyeceğim" örneği bizim |
| Casiez, Roussel ve Vogel (2012), 1€ Filter | Claude, 23 Aralık (Polat'ın isteğiyle; karar Claude'un) | Makalenin HAL'deki açık PDF'i (core.ac.uk kopyası): başlık, üç yazar ve kurumları, "CHI'12, May 5–10, 2012, Austin, Texas, USA", s. 2527–2530, DOI 10.1145/2207676.2208639; filtrenin iki parametresi (en düşük kesme frekansı ve β), düşük hızda düşük kesme, hız arttıkça yüksek kesme. Yazarların sayfası ayara 1 Hz ve β = 0 ile başlamayı öneriyor; bizim `min_cutoff` 1 Hz. DBLP ve HAL sayfaları bot korumasıyla açılmadı |
| Google (2026), MediaPipe Face Landmarker kılavuzu | Claude, 23 Aralık (Polat'ın isteğiyle) | Resmî sayfa: "The model outputs an estimate of 478 3-dimensional face landmarks"; pakette yüz bulma (BlazeFace), yüz noktası ve blendshape modelleri; "Last updated 2026-12-18 UTC". Web kaynağı olduğu için erişim tarihiyle verildi. Kartynnik vd. (2019) eklenmedi: makaledeki ağ 468 nokta, bizim kullandığımız 478 noktalı modelin kaynağı değil |
| Zemberek-NLP (2019) ve Loodos (2023), zemberek-python | Claude, 23 Aralık (Polat'ın isteğiyle) | Zemberek-NLP README: "Latest version is 0.17.1 (July 23th 2019)", Apache 2.0, "Citing" bölümü akademik yayında bu siteye atıf istiyor. SSS: Zemberek-NLP eski Zemberek2 ile neredeyse hiç kod paylaşmıyor; bu yüzden Akın ve Akın (2007) kullanılmadı (eski sistemi anlatıyor). PyPI: zemberek-python 0.2.3, 2 Ocak 2023, Loodos, zemberek 0.17.1 tabanlı; port yazarları değişikliklerin doğruluğu "a bit" etkilediğini yazıyor (raporda 3.1.4'te belirtildi) |
| Dettmers vd. (2023), QLoRA | Claude, 23 Aralık (Polat'ın isteğiyle) | NeurIPS 2023 bildiri sayfası: dört yazar, "Advances in Neural Information Processing Systems 36 (NeurIPS 2023) Main Conference Track"; özet: donmuş 4 bitlik modelden LoRA'ya gradyan, NF4, çift niceleme, sayfalı iyileştiriciler (bizim ayarlar: NF4, çift niceleme, paged 8-bit AdamW). arXiv 2305.14314 |
| Hu vd. (2022), LoRA | Claude, 23 Aralık (Polat'ın isteğiyle) | ICLR 2022 poster sayfası: sekiz yazar (Lu Wang dahil); özet: önceden eğitilmiş ağırlıklar dondurulur, her katmana eğitilebilir düşük ranklı matrisler eklenir. arXiv 2106.09685 |
| YTU COSMOS (2025), Turkish-Gemma-9b-v0.1 | Claude, 23 Aralık (Polat'ın isteğiyle) | Hugging Face model kartı: Gemma-2-9b tabanlı; sürekli ön eğitim, SFT, DPO ve model birleştirmeyle geliştirildi. Yayın tarihi 18 Nisan 2025 (Featherless kaydı); erişim tarihiyle verildi |
| llama.cpp (2023) | Claude, 23 Aralık (Polat'ın isteğiyle) | GitHub: ggml-org/llama.cpp, "LLM inference in C/C++", MIT lisansı; ilk sürüm 10 Mart 2023 (Vikipedi). Demo dizüstündeki derleme numarası raporda [TODO (Taha)] |
| Cai et al. (2024), Giriş'teki ek iddialar | Claude, 23 Aralık (Polat'ın isteğiyle) | Aynı yayıncı PDF'i, s. 1 (giriş): ALS bedeni hareket ettirme yetisini bozar, yazma ve konuşmayı sınırlar; göz takibi çoğu zaman geriye kalan tek arayüzdür; göz ile yazma genellikle 10 WPM'nin altında, konuşma İngilizcede 190 WPM'ye kadar; asıl darboğaz çok sayıda tuş vuruşunun zaman ve göz yorgunluğu maliyeti |
| Papoutsaki vd. (2016), WebGazer | Claude, 23 Aralık (Polat'ın isteğiyle) | Yazarların PDF'i (IJCAI-16, ilk sayfa 3839; dizinlerde 3839–3845): web kamerası yöntemleri kızılötesi göz izleyicilerden daha az doğru (Hansen ve Pece 2005'e atıfla); tipik göz izleyiciler binlerce dolar; WebGazer dizüstü ve mobil cihazlardaki sıradan kameraları kullanır; yüz yüze çalışmada (4 kişi, Tobii EyeX'e karşı) ortalama 4,17° hata |
| Yıldız ve Yorulmaz (2019), TIPTEKNO | Claude, 23 Aralık (Polat'ın isteğiyle) | Başkent Üniversitesi açık arşiv kaydı (tam metin kapalı, yalnızca özet okundu): 2019 Medical Technologies Congress (TIPTEKNO), s. 196–199, DOI 10.1109/TIPTEKNO.2019.8895079, dili Türkçe; gözlüğe sabitlenmiş web kamerası, k-en yakın komşu, ortalama 6,63 kelime/dk, hata %0,86; ALS'li kişiler için |
| Uğurlu, Yorulmaz ve Yıldız (2025), Konya J. Eng. Sci. | Claude, 23 Aralık (Polat'ın isteğiyle) | DergiPark tam metni: 13(3), 910–926, DOI 10.36306/konjes.1619363; gözlük çerçevesindeki küçük kamera; harf harf 6,19 ve 6,74 kelime/dk (iki oturum), kelime tamamlamayla 25,88 kelime/dk |
| Jacob (1991), What you look at is what you get | Claude, 23 Aralık (Polat'ın isteğiyle) | Makalenin taranmış PDF'i: Midas Touch s. 156, dwell ile seçim s. 162. **Sayı çelişkisi:** PDF'in sayfa başlığı "Vol. 9, No. 3, April 1991" diyor; yayıncının Crossref kaydı (Scilit), DBLP ve atıflar 9(2) diyor. TOIS 1991'de Nisan sayısı 2. sayı olduğu için yayıncı kaydı (9(2)) kullanıldı |
| Majaranta ve Räihä (2002), Twenty years of eye typing | Claude, 23 Aralık (Polat'ın isteğiyle) | DBLP ve researchr: ETRA 2002, s. 15–22, ACM; DOI 10.1145/507072.507076 (MacKenzie'nin sayfası). Raporda yalnızca "ilk yirmi yılın derlemesi" olarak geçiyor; PDF okunmadı, içerikten iddia alınmadı |
| Hamid ve Kristensson (2024), 40 years of eye typing | Claude, 23 Aralık (Polat'ın isteğiyle) | Yazarın açık erişim PDF'i: PACM HCI 8(ETRA), Article 222, DOI 10.1145/3655596. 119 belge (Scopus, 14 Ağustos 2023); dwell kısa olunca hız artar ama istenmeyen seçim artar (s. 6); dwell tabanlı sistemler ortalama 5–10 WPM (s. 6); öneri listesi bakışı klavye ile liste arasında taşıtır (s. 8); LLM'ler fırsat (s. 14); kısaltma genişletme tartışılmıyor; web kamerası kızılötesinden daha az doğru (s. 4); San Agustin 6,56 WPM ile ticari izleyicinin 6,26 WPM'si (s. 4, ikincil atıf) |
| Chhimpa vd. (2024), IEEE Access | Claude, 23 Aralık (Polat'ın isteğiyle) | DOAJ kaydı ve özet: 12, 168256–168269, DOI 10.1109/ACCESS.2024.3498441; MediaPipe yüz ağı, 5 noktalı kalibrasyon, çoklu regresyon; baş hareketiyle 1,12°, hareketsiz 1,3°; 13 katılımcı |
| Tomanek, Cai ve Venugopalan (2023), arXiv 2312.14327 | Claude, 23 Aralık (Polat'ın isteğiyle) | arXiv özeti: ~1000 örnekle kişiselleştirme; ince ayar, prompt-tuning ve geri getirmeyle üretim karşılaştırıldı; ALS'li gerçek bir kullanıcıda 8B model. Hakemli bir yayına girip girmediği aranmadı; ön baskı olarak verildi |
| Shen vd. (2022), KWickChat | Claude, 23 Aralık (Polat'ın isteğiyle) | Yazarın PDF'i ve researchr: IUI '22, s. 853–867, ACM, DOI 10.1145/3490099.3511145; anahtar kelimelerden cümle üreten GPT-2, diyalog geçmişi ve persona etiketleri |
| Tantuğ (2010), IEEE TCE | Claude, 23 Aralık (Polat'ın isteğiyle) | İTÜ araştırma portalı özeti ve DBLP: 56(2), 1018–1024; sözlük tabanlı yöntemler eklemeli dillerde pratik değil; harf n-gramı ve K en iyi Viterbi; sözlük tabanlı yönteme göre %33 iyileşme. DOI yerine IEEE belge bağlantısı (5506034) verildi |
| Karabulut ve Ünver (2020), JESD | Claude, 23 Aralık (Polat'ın isteğiyle) | DergiPark sayfası: 8(1), 262–272, DOI 10.21923/jesd.403854; F klavye için kelime tamamlama, tek ve ikili kelime sıklıkları, 8 öneri, 160 metinden 15 test metninde ortalama %50,98 tuş tasarrufu |
| Gorman vd. (2021), Structured abbreviation expansion | Claude, 23 Aralık (Polat'ın isteğiyle) | ACL Anthology PDF'i: Findings of EMNLP 2021, s. 995–1005; gayriresmî kısa mesajlardaki geçici kısaltmaların bağlamda açılması (metin normalleştirme); yalnızca örnek olarak anılıyor |
| (Kullanılmadı) Karatay vd. (2024), Smart Health | — | Yalnızca künye (34, 100521) ve "23,33 karakter/dk, %95,12 doğruluk" cümlesi görüldü; özet sayfası bot korumasıyla açılmadı, klavye dili ve donanım bilinmiyor. Rapora girmedi |

## PDF'i görmek

PR sayfası → **Checks** → "Report PDF" → çalıştırma sayfasının altındaki **Artifacts** → `rapor-pdf` (30 gün saklanır).
Özette kalan TODO sayısı yazar. Bu PDF LibreOffice ile üretilen bir **önizlemedir**: yazı tipi Times yerine eşdeğeri
Liberation Serif'tir ve sayfa kırılımları Word'den biraz farklı olabilir. Teslim edilecek PDF Word'den "Farklı Kaydet → PDF"
ile alınır.
