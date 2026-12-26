/**
 * Tarayıcıda çalışan canlı bakış tahmini (`?bakis` sayfası için).
 *
 * features.ts'deki (features.py'nin karşılığı) ilk 8 öznitelik, üstüne
 * StandardScaler + Ridge(alpha=ALPHA) ile doğrusal eşleme. 10 Kasım ölçümlerinde
 * 1. derece model en iyi sonucu verdi. Baş öznitelikleri ancak kalibrasyonda
 * baş farklı pozlarda tutulursa işe yarıyor: baş sabitken öğrenilen model
 * küçük bir baş hareketinde tahmini ekran dışına fırlatıyor.
 *
 * Yalnızca denemelik: asıl eşleme sunucudaki GazeMapper'da kalır.
 */

import { FEATURE_INDEX, extractFeatures, irisStableY, type Landmarks } from './features';

const FACE_SCALE = FEATURE_INDEX.face_scale;

export interface IrisFeatures {
  /**
   * FEATURE_NAMES'in ilk sekizi, ama dikey iris oranları (`ly`/`ry`)
   * `irisStableY` ile DEĞİŞTİRİLMİŞ (8 Aralık, bkz. `irisFeatures`), artı
   * göz başına x*(yeni ly/ry) çarpım terimi — bu sırayla.
   */
  values: number[];
  confidence: number;
  /** `FEATURE_NAMES` `face_scale`; modele girmez, yalnızca mesafe teşhisi (distance.ts) için. */
  faceScale: number;
}

export const YAW = FEATURE_INDEX.head_yaw;
export const PITCH = FEATURE_INDEX.head_pitch;
const IRIS_FEATURE_COUNT = PITCH + 1;

/**
 * `irisFeatures().values` düzeni: 0–9 eski öznitelikler, 10–13 köşeye göre iris
 * (sol yatay, sol dikey, sağ yatay, sağ dikey). Kırpış kapısı ve baş denetimi
 * ilk 8'i her iki modelde de kullanır.
 */
export const LEGACY_COLUMNS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Göz köşelerine göre iris + baş pozu; göz açıklığı içermez. */
export const CORNER_COLUMNS: readonly number[] = [10, 11, 12, 13, YAW, PITCH];
const OPENNESS_COLUMNS: readonly number[] = [4, 5];

/** Modelin gördüğü sütunlar; `weights` 1'den küçükse o sütunun etkisi kısılır. */
export interface FeatureSpec {
  columns: readonly number[];
  weights?: Readonly<Record<number, number>>;
  /**
   * Tahmin, kalibrasyon noktalarının uçlarına (0,1 / 0,9) oturana kadar eksen
   * başına esnetilsin mi? Yalnızca eski modelde (bkz. BrowserGazeModel.fit).
   */
  stretchToEdges?: boolean;
}

/** Yalnızca kıyas için: dikeyi büyük ölçüde kapaktan okuyan eski model. */
export const LEGACY_SPEC: FeatureSpec = { columns: LEGACY_COLUMNS, stretchToEdges: true };

/**
 * "Dengeli karma" (23 Aralık denemesi). Göz sabitken kapak oynayınca:
 * eski model hafif kısmada ~17 cm aşağı, kocaman açmada ~16 cm yukarı kayıyor;
 * yalnız köşe modeli kısmada iyi (2 cm) ama açmada 13 cm aşağı (MediaPipe irisi
 * aşağıda buluyor). Göz açıklığı kısık ağırlıkla eklenince ikisi de ~4-6 cm.
 * Ağırlık tek kişinin birer ölçümüne ve 8 kaydına bakılarak seçildi.
 */
const OPENNESS_WEIGHT = 0.35;
export const BALANCED_SPEC: FeatureSpec = {
  columns: [...CORNER_COLUMNS, ...OPENNESS_COLUMNS],
  weights: Object.fromEntries(OPENNESS_COLUMNS.map((column) => [column, OPENNESS_WEIGHT])),
};

/**
 * İris merkezinin, kendi gözünün iki köşesinin ortasına göre konumu. Eksen iki
 * dış köşeyi birleştiren çizgidir (baş yana yatınca birlikte döner), birim o
 * çizginin boyu. Kapak noktaları (159/145/386/374) kullanılmaz. `aspect`:
 * görüntünün en/boyu; landmark'lar en ve boya ayrı ayrı normalize gelir.
 */
export function cornerIris(points: Landmarks, aspect: number): number[] {
  const at = (index: number): [number, number] => {
    const p = points[index];
    if (!p) throw new Error(`Landmark eksik: ${index}`);
    return [p.x, p.y / aspect];
  };
  const leftOuter = at(33);
  const rightOuter = at(263);
  const dx = rightOuter[0] - leftOuter[0];
  const dy = rightOuter[1] - leftOuter[1];
  const span = Math.hypot(dx, dy);
  if (span < 1e-6) return [0, 0, 0, 0];
  const relative = (iris: number, outer: number, inner: number): [number, number] => {
    const [ix, iy] = at(iris);
    const [ox, oy] = at(outer);
    const [nx, ny] = at(inner);
    const x = ix - (ox + nx) / 2;
    const y = iy - (oy + ny) / 2;
    return [(x * dx + y * dy) / span ** 2, (y * dx - x * dy) / span ** 2];
  };
  return [...relative(468, 33, 133), ...relative(473, 263, 362)];
}

export function openness(features: readonly number[]): number {
  return ((features[4] ?? 0) + (features[5] ?? 0)) / 2;
}

/**
 * features.ts'deki 12 özniteliğin ilk 8'i, artı göz başına x*y çarpım terimi.
 * 10 Kasım ölçümleri ilk 8'le yapıldı; ?bakis modeli ölçülenden farklılaşmasın
 * diye o sınır korunuyor, çarpım terimleri sona ekleniyor. Saf doğrusal model
 * alt köşelerde (bakış hem yatay hem dikey uçta) sistematik hata veriyordu:
 * her gözün dikey konumu, o anki yatay konumuna bağlı olarak farklı
 * sıkışıyor (göz kapağı/kirpik geometrisi köşeye göre asimetrik). Çarpım
 * terimi bu etkileşimi doğrusal regresyonun yakalayabileceği bir biçime
 * sokuyor.
 *
 * 8 Aralık: `ly`/`ry` (relativeIris'in dikey oranı) `irisStableY` ile
 * DEĞİŞTİRİLDİ — ek değil, yerine. Önce ek özniteliik olarak denendi ama 8
 * Aralık ölçümünde dikey hata değişmedi (5,1°): StandardScaler + Ridge
 * (fitLinear), kalibrasyon noktalarında eski gürültülü sinyale de ortalama
 * olarak bilgi verdiği için ağırlık vermeye devam ediyordu, yeni sinyal onu
 * bastırmıyordu. Yerine koymak modelin dikey tahmini için zorunlu olarak
 * göz kapağı açıklığına değil göz genişliğine bölünmüş, daha kararlı payı
 * kullanmasını sağlıyor. Çarpım terimleri de yeni `ly`/`ry`'den hesaplanır.
 */
export function irisFeatures(points: Landmarks, aspect = 16 / 9): IrisFeatures {
  const { values, confidence } = extractFeatures(points);
  const base = values.slice(0, IRIS_FEATURE_COUNT);
  const [lx, , rx] = base;
  const [leftY, rightY] = irisStableY(points);
  const adjusted = [...base];
  adjusted[1] = leftY;
  adjusted[3] = rightY;
  const interactions = [(lx ?? 0) * leftY, (rx ?? 0) * rightY];
  return {
    values: [...adjusted, ...interactions, ...cornerIris(points, aspect)],
    confidence,
    faceScale: values[FACE_SCALE] ?? 0,
  };
}

export interface GazeSample {
  features: number[];
  x: number;
  y: number;
}

export interface LinearGazeModel {
  /** Modelin kullandığı öznitelik sütunları (`values` dizini). */
  columns: readonly number[];
  mean: number[];
  scale: number[];
  weightsX: number[];
  weightsY: number[];
  interceptX: number;
  interceptY: number;
}

/** Simetrik pozitif tanımlı A için Ax = b (Cholesky). */
function solve(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const lower = matrix.map((row) => row.map(() => 0));
  const cell = (m: number[][], i: number, j: number) => m[i]?.[j] ?? 0;
  const set = (m: number[][], i: number, j: number, v: number) => {
    const row = m[i];
    if (row) row[j] = v;
  };

  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let sum = cell(matrix, i, j);
      for (let k = 0; k < j; k += 1) sum -= cell(lower, i, k) * cell(lower, j, k);
      set(lower, i, j, i === j ? Math.sqrt(sum) : sum / cell(lower, j, j));
    }
  }

  const forward = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    let sum = rhs[i] ?? 0;
    for (let k = 0; k < i; k += 1) sum -= cell(lower, i, k) * (forward[k] ?? 0);
    forward[i] = sum / cell(lower, i, i);
  }

  const result = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = forward[i] ?? 0;
    for (let k = i + 1; k < n; k += 1) sum -= cell(lower, k, i) * (result[k] ?? 0);
    result[i] = sum / cell(lower, i, i);
  }
  return result;
}

/**
 * Ridge cezası. 23 Aralık: 1 → 30 (deneme). 7 kayıtta çevrimdışı ortalama hata
 * 4,0° → 3,6°; tek kişinin verisi, kalıcı olması ekip kararına bağlı.
 */
const ALPHA = 30;

/** scikit-learn'deki StandardScaler + Ridge(alpha=ALPHA) ile aynı çözüm. */
export function fitLinear(
  all: readonly GazeSample[],
  { columns, weights = {} }: FeatureSpec = LEGACY_SPEC,
): LinearGazeModel {
  const samples = all.map((sample) => ({
    ...sample,
    features: columns.map((column) => sample.features[column] ?? 0),
  }));
  const count = samples.length;
  const dim = samples[0]?.features.length ?? 0;
  const mean = new Array<number>(dim).fill(0);
  const scale = new Array<number>(dim).fill(0);

  for (let d = 0; d < dim; d += 1) {
    let sum = 0;
    for (const sample of samples) sum += sample.features[d] ?? 0;
    const m = sum / count;
    let variance = 0;
    for (const sample of samples) variance += ((sample.features[d] ?? 0) - m) ** 2;
    const std = Math.sqrt(variance / count);
    mean[d] = m;
    // Ağırlık < 1: ölçek büyür, Ridge bu sütuna daha az pay verir.
    scale[d] = (std > 0 ? std : 1) / (weights[columns[d] ?? -1] ?? 1);
  }

  const z = samples.map((sample) =>
    sample.features.map((value, d) => (value - (mean[d] ?? 0)) / (scale[d] ?? 1)),
  );
  const matrix = Array.from({ length: dim }, (_, i) =>
    Array.from({ length: dim }, (_unused, j) => {
      let sum = i === j ? ALPHA : 0;
      for (const row of z) sum += (row[i] ?? 0) * (row[j] ?? 0);
      return sum;
    }),
  );

  const axis = (read: (sample: GazeSample) => number) => {
    let total = 0;
    for (const sample of samples) total += read(sample);
    const intercept = total / count;
    const rhs = Array.from({ length: dim }, (_, d) => {
      let sum = 0;
      samples.forEach((sample, index) => {
        sum += (z[index]?.[d] ?? 0) * (read(sample) - intercept);
      });
      return sum;
    });
    return { intercept, weights: solve(matrix, rhs) };
  };

  const x = axis((sample) => sample.x);
  const y = axis((sample) => sample.y);
  return {
    columns,
    mean,
    scale,
    weightsX: x.weights,
    weightsY: y.weights,
    interceptX: x.intercept,
    interceptY: y.intercept,
  };
}

/** Kırpılmamış tahmin; tek noktalı düzeltme ekran dışı değerleri de görmeli. */
export function predictLinear(model: LinearGazeModel, features: readonly number[]): [number, number] {
  let x = model.interceptX;
  let y = model.interceptY;
  model.columns.forEach((column, d) => {
    const z = ((features[column] ?? 0) - (model.mean[d] ?? 0)) / (model.scale[d] ?? 1);
    x += z * (model.weightsX[d] ?? 0);
    y += z * (model.weightsY[d] ?? 0);
  });
  return [x, y];
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * Kırpış eşiği, kalibrasyondan.
 *
 * Aşağı bakınca göz kapağı doğal olarak iner; eşik genel ortalamadan
 * hesaplanırsa ekranın altına bakmak kırpış sayılır ve imleç donar. Bu yüzden
 * en alt sıradaki noktaların açıklığı temel alınır.
 */
export function blinkThreshold(samples: readonly GazeSample[]): number {
  const bottom = samples.filter((sample) => sample.y >= 0.85);
  return 0.85 * medianOf((bottom.length > 0 ? bottom : samples).map((s) => openness(s.features)));
}

const BLINK_HOLD_FRAMES = 3;

/** Kırpış karelerini ve göz yeniden açılırken gelen birkaç kareyi eler. */
export class BlinkGate {
  private hold = 0;
  private readonly threshold: number;

  constructor(threshold: number) {
    this.threshold = threshold;
  }

  accept(value: number): boolean {
    if (value < this.threshold) {
      this.hold = BLINK_HOLD_FRAMES;
      return false;
    }
    if (this.hold > 0) {
      this.hold -= 1;
      return false;
    }
    return true;
  }
}

/** Kısa kayan medyan: filtreden kaçan tek tük sıçramaları yutar (~66 ms gecikme). */
export class Median5 {
  private buffer: number[] = [];

  apply(value: number): number {
    this.buffer.push(value);
    if (this.buffer.length > 5) this.buffer.shift();
    return medianOf(this.buffer);
  }

  reset(): void {
    this.buffer = [];
  }
}

function alpha(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

/** filters.py'deki One Euro filtresi, aynı varsayılanlarla. */
export class OneEuro {
  private value: number | null = null;
  private derivative: number | null = null;
  private lastT: number | null = null;

  apply(input: number, t: number): number {
    if (this.value === null || this.lastT === null || t <= this.lastT) {
      this.lastT = t;
      this.value = this.value ?? input;
      return this.value;
    }
    const dt = t - this.lastT;
    this.lastT = t;
    const raw = (input - this.value) / dt;
    const dAlpha = alpha(1, dt);
    this.derivative = this.derivative === null ? raw : dAlpha * raw + (1 - dAlpha) * this.derivative;
    const a = alpha(1 + 0.007 * Math.abs(this.derivative), dt);
    this.value = a * input + (1 - a) * this.value;
    return this.value;
  }

  reset(): void {
    this.value = null;
    this.derivative = null;
    this.lastT = null;
  }
}
