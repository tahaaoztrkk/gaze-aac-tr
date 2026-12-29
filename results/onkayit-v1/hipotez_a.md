# Çalışma A: ön kayıtlı testler

Fark yönü: ikinci − birinci. H-A1 düzeltmesiz; H-A2–H-A4 Holm ile (5 p değeri).

| Hipotez | Karşılaştırma | n | Birinci | İkinci | Fark [%95 GA] | Etki | p | p (Holm) |
|---|---|---|---|---|---|---|---|---|
| H-A1 | S1 → S4 (ince ayarlı, bağlamsız) | 295 | 17.505 | 17.851 | 1.000 [0.000, 1.000] | sıra-iki serili r = 0.311 | 7.078e-05 |  |
| H-A2 | S1 → S2 (ince ayarlı, bağlamsız) | 295 | 0.024 | 0.105 | 0.081 [0.047, 0.115] | oran farkı = 0.081 | 3.032e-06 | 1.516e-05 |
| H-A2 | S1 → S3 (ince ayarlı, bağlamsız) | 295 | 0.024 | 0.078 | 0.054 [0.027, 0.081] | oran farkı = 0.054 | 0.000145 | 0.0005798 |
| H-A2 | S1 → S4 (ince ayarlı, bağlamsız) | 295 | 0.024 | 0.044 | 0.020 [0.007, 0.037] | oran farkı = 0.020 | 0.03125 | 0.0625 |
| H-A3 | sıfır atış → ince ayarlı (S1, bağlamsız) | 295 | 0.003 | 0.024 | 0.020 [0.007, 0.037] | oran farkı = 0.020 | 0.03125 | 0.0625 |
| H-A4 | bağlamsız → bağlamlı (ince ayarlı, S1) | 295 | 0.024 | 0.078 | 0.054 [0.024, 0.085] | oran farkı = 0.054 | 0.0008554 | 0.002566 |

Notlar:
- H-A1, S1 → S4 (ince ayarlı, bağlamsız): birinci/ikinci: ortalama seçim; fark: medyan; sıfır fark 85 cümle
- H-A2, S1 → S2 (ince ayarlı, bağlamsız): yalnız birinci doğru 2, yalnız ikinci doğru 26
- H-A2, S1 → S3 (ince ayarlı, bağlamsız): yalnız birinci doğru 1, yalnız ikinci doğru 17
- H-A2, S1 → S4 (ince ayarlı, bağlamsız): yalnız birinci doğru 0, yalnız ikinci doğru 6
- H-A3, sıfır atış → ince ayarlı (S1, bağlamsız): yalnız birinci doğru 0, yalnız ikinci doğru 6
- H-A4, bağlamsız → bağlamlı (ince ayarlı, S1): yalnız birinci doğru 3, yalnız ikinci doğru 19
