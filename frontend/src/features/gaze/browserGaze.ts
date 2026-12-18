/**
 * Tarayıcı içi bakış modeli (K1-a, kestirme yol).
 *
 * TEK KAYNAK: `?bakis` (GazeLive.tsx), ana sayfa ve `?deney` hepsi bu modeli
 * useWebcamGaze.ts üzerinden kullanır; kopyası yoktur. Burada değişen her şey
 * üç sayfaya birden geçer.
 *
 * irisFeatures → fitLinear/predictLinear, kırpış kapısı, baş aralığı denetimi,
 * kalibrasyon sonrası köşe düzeltmesi ve iki noktalı yeniden ortalama.
 *
 * Yumuşatma burada YAPILMAZ. Çıktı, ekranın 0–1 aralığına kırpılmış ham
 * tahmindir. useWebcamGaze onu 5 karelik medyandan geçirip mevcut `gaze`
 * mesajıyla yollar; One Euro sunucudaki GazeSmoother'da yapılır (?bakis'teki
 * medyan → One Euro sırası böylece korunur; sunucuda medyan yok).
 *
 * Kalıcı yol (K1-b) gelince model sunucudaki GazeMapper'a taşınır ve bu dosya
 * yalnızca öznitelik gönderen ince bir katmana iner.
 */

import {
  BlinkGate,
  PITCH,
  YAW,
  blinkThreshold,
  fitLinear,
  openness,
  predictLinear,
  type GazeSample,
  type LinearGazeModel,
} from './gazeLinear';

export type Point = readonly [number, number];

/** Kalibrasyonda baş sabitken bakılan 9 nokta. */
export const CALIBRATION_GRID: readonly Point[] = [0.1, 0.5, 0.9].flatMap((y) =>
  [0.1, 0.5, 0.9].map((x): Point => [x, y]),
);

/** Her baş pozunda bakılan 5 nokta. */
export const HEAD_POSE_POINTS: readonly Point[] = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.5, 0.5],
  [0.1, 0.9],
  [0.9, 0.9],
];

export const HEAD_POSES = ['sağa', 'sola', 'yukarı', 'aşağı'] as const;
export type HeadPose = (typeof HEAD_POSES)[number];

/** Yeniden ortalamada bakılan iki köşegen nokta (eksen başına kazanç + kayma). */
export const RECENTER_POINTS: readonly [Point, Point] = [
  [0.15, 0.15],
  [0.85, 0.85],
];

/**
 * Doğrulama noktaları: modele GİRMEZ, yalnızca hatayı ölçer. Kalibrasyon
 * noktalarına (0,1 / 0,5 / 0,9) denk gelmez, yoksa ölçülen şey ezber olur.
 * Çoğu klavyenin bulunduğu alt üçte ikide.
 */
export const VALIDATION_POINTS: readonly Point[] = [
  [0.3, 0.25],
  [0.7, 0.25],
  [0.2, 0.6],
  [0.8, 0.6],
  [0.35, 0.8],
  [0.65, 0.8],
];

/** Kalibrasyonda bu kadar az örnek kalırsa model kurulmaz. */
export const MIN_SAMPLES = 12;
/** Kalibrasyonda bu güvenin altındaki kareler örneğe girmez. */
export const MIN_CONFIDENCE = 0.3;
/** Kalibrasyonda görülen baş aralığının bu oranı kadar dışına tolerans. */
const HEAD_RANGE_MARGIN = 0.3;

export type HoldReason = 'no_face' | 'blink' | 'head' | 'window';

export type GazeEstimate =
  | { kind: 'point'; x: number; y: number }
  | { kind: 'hold'; reason: HoldReason };

interface AxisCorrection {
  gainX: number;
  offsetX: number;
  gainY: number;
  offsetY: number;
}

interface Range {
  yaw: [number, number];
  pitch: [number, number];
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function rangeOf(values: readonly number[]): [number, number] {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = (high - low) * HEAD_RANGE_MARGIN;
  return [low - margin, high + margin];
}

export interface AxisFitPoint {
  raw: number;
  trueVal: number;
}

/**
 * Bir ya da daha fazla (ham, gerçek) çiftinden kazanç + kayma. `raw` gürültülü
 * ölçüm, `trueVal` bilinen/sabit hedeftir (ör. 0,1/0,5/0,9); regresyon bu
 * yönde yapılır (raw ≈ eğim·trueVal + kayma, sonra ters çevrilir) — tersi
 * yönde yapılsaydı gürültüyü hafife alırdı. 2 noktayla eski birebir-geçen
 * doğruyla matematiksel olarak aynı sonucu verir (noktalar çakışırsa ya da
 * raw hiç değişmiyorsa kazanç 1 sayılır). 3+ simetrik noktada (0,1/0,5/0,9)
 * kazanç yine yalnızca uçlara bağlı kalır (regresyon matematiği böyle), ama
 * kayma üçünü de kullanır — bkz. BrowserGazeModel.fit. Asıl 2-noktalı
 * kırılganlığa karşı gerçek önlem recenter()'daki kazanç-mantıklılık denetimi.
 */
export function fitAxis(points: readonly AxisFitPoint[]): { gain: number; offset: number } {
  const n = points.length;
  if (n === 0) return { gain: 1, offset: 0 };
  const meanRaw = points.reduce((sum, p) => sum + p.raw, 0) / n;
  const meanTrue = points.reduce((sum, p) => sum + p.trueVal, 0) / n;
  let num = 0;
  let denTrue = 0;
  for (const { raw, trueVal } of points) {
    num += (trueVal - meanTrue) * (raw - meanRaw);
    denTrue += (trueVal - meanTrue) ** 2;
  }
  const slope = denTrue < 1e-9 ? 0 : num / denTrue;
  if (Math.abs(slope) < 1e-6) return { gain: 1, offset: meanTrue - meanRaw };
  const gain = 1 / slope;
  return { gain, offset: meanTrue - gain * meanRaw };
}

/** recenter() yeni kazancın eskisinden bu kattan fazla sapmasına izin vermez. */
const RECENTER_GAIN_TOLERANCE = 2;

/** Yeni kazanç eskisinden çok sapmışsa (ör. 2 nokta ayırt edilemediyse) güvenilmez sayılır. */
function plausibleGain(next: number, previous: number): boolean {
  if (previous === 0) return true;
  const ratio = next / previous;
  return ratio > 1 / RECENTER_GAIN_TOLERANCE && ratio < RECENTER_GAIN_TOLERANCE;
}

/**
 * recenter() yeni kaymanın eskisinden bu kadar (normalize ekran birimi,
 * 0-1) uzaklaşmasına izin vermez. `plausibleGain` yalnızca kazanç ORANINI
 * denetlediği için, kazanç oranı toleransta kalırken kayma yine de büyük
 * sapabiliyordu (16 Aralık, mesafe değişimi testiyle doğrulandı — bkz.
 * proje notları): orta büyüklükte bir mesafe kayması kazancı pek etkilemeyip
 * kaymayı tek başına kaydırabiliyor, bu da gözden kaçıyordu. Eşik, meşru bir
 * baş-hareketi düzeltmesinin (≈0,20 ekran birimi, testte ölçülen) geçmesine
 * izin verecek kadar gevşek tutuldu.
 */
const RECENTER_OFFSET_TOLERANCE = 0.25;

/** Yeni kayma eskisinden mutlak olarak çok sapmışsa güvenilmez sayılır. */
function plausibleOffset(next: number, previous: number): boolean {
  return Math.abs(next - previous) < RECENTER_OFFSET_TOLERANCE;
}

/** Pencere boyutu kalibrasyondakinden bu oranda farklıysa tahmin durur (K4d). */
const WINDOW_TOLERANCE = 0.02;

export interface WindowSize {
  width: number;
  height: number;
}

export class BrowserGazeModel {
  private readonly model: LinearGazeModel;
  private readonly gate: BlinkGate;
  /** Kırpış eşiği (göz açıklığı); doğrulamada kırpış karelerini elemek için. */
  readonly blinkThreshold: number;
  private correction: AxisCorrection;
  private headRange: Range;
  private headBaseline: { yaw: number; pitch: number };
  /** Kalibrasyonun yapıldığı pencere; klavye de aynı boyutta olmalı. */
  readonly window: WindowSize;
  readonly sampleCount: number;

  private constructor(
    model: LinearGazeModel,
    threshold: number,
    correction: AxisCorrection,
    headRange: Range,
    headBaseline: { yaw: number; pitch: number },
    window: WindowSize,
    sampleCount: number,
  ) {
    this.model = model;
    this.gate = new BlinkGate(threshold);
    this.blinkThreshold = threshold;
    this.correction = correction;
    this.headRange = headRange;
    this.headBaseline = headBaseline;
    this.window = window;
    this.sampleCount = sampleCount;
  }

  /**
   * Kalibrasyon örneklerinden model kurar; yeterli örnek yoksa `null`.
   *
   * `baseline`: baş düzken (ilk 9 nokta) ölçülen yaw/pitch medyanı.
   */
  static fit(
    collected: readonly GazeSample[],
    baseline: { yaw: number; pitch: number },
    window: WindowSize,
  ): BrowserGazeModel | null {
    // Kalibrasyon sırasındaki kırpışlar modele girmesin.
    const threshold = blinkThreshold(collected);
    const samples = collected.filter((sample) => openness(sample.features) >= threshold);
    if (samples.length < MIN_SAMPLES) return null;

    const model = fitLinear(samples);
    const headRange: Range = {
      yaw: rangeOf(samples.map((sample) => sample.features[YAW] ?? 0)),
      pitch: rangeOf(samples.map((sample) => sample.features[PITCH] ?? 0)),
    };

    // Model uç noktalarda (0,1 / 0,9) tam orada çıkmayabiliyor; kendi
    // kalibrasyon verisiyle eksen başına kazanç + kayma ile oraya çekilir.
    // Üç grubun (0,1 / 0,5 / 0,9) en küçük kareler fiti kullanılır, sadece
    // uçlardan geçen 2 noktalı fit değil: tek bir ucun medyanı gürültülü
    // çıkarsa (ör. 60cm'de düşük iris çözünürlüğü) hatayı tek başına taşımaz.
    const groupMedian = (target: number, axis: 0 | 1) =>
      median(
        samples
          .filter((sample) => (axis === 0 ? sample.x : sample.y) === target)
          .map((sample) => predictLinear(model, sample.features)[axis]),
      );
    const AXIS_GROUPS = [0.1, 0.5, 0.9] as const;
    const fx = fitAxis(AXIS_GROUPS.map((t) => ({ raw: groupMedian(t, 0), trueVal: t })));
    const fy = fitAxis(AXIS_GROUPS.map((t) => ({ raw: groupMedian(t, 1), trueVal: t })));

    return new BrowserGazeModel(
      model,
      threshold,
      { gainX: fx.gain, offsetX: fx.offset, gainY: fy.gain, offsetY: fy.offset },
      headRange,
      baseline,
      window,
      samples.length,
    );
  }

  /** Modelin düzeltmesiz ham tahmini (teşhis için; ?bakis'te ekranda yazar). */
  raw(features: readonly number[]): [number, number] {
    return predictLinear(this.model, features);
  }

  /** Kırpılmamış, düzeltilmiş tahmin (kırpış ve baş denetimi olmadan). */
  project(features: readonly number[]): [number, number] {
    const [rawX, rawY] = predictLinear(this.model, features);
    const { gainX, offsetX, gainY, offsetY } = this.correction;
    return [rawX * gainX + offsetX, rawY * gainY + offsetY];
  }

  /** Canlı karede: ekran noktası ya da imlecin neden durduğu. */
  estimate(features: readonly number[] | null, window: WindowSize): GazeEstimate {
    if (!features) return { kind: 'hold', reason: 'no_face' };

    // Kırpışta tahmin sıçrar: o kareler atlanır, imleç yerinde kalır.
    if (!this.gate.accept(openness(features))) return { kind: 'hold', reason: 'blink' };

    // Kalibrasyonda görülmemiş baş pozunda model yalnızca uydurur.
    const yaw = features[YAW] ?? 0;
    const pitch = features[PITCH] ?? 0;
    const { yaw: yawRange, pitch: pitchRange } = this.headRange;
    if (yaw < yawRange[0] || yaw > yawRange[1] || pitch < pitchRange[0] || pitch > pitchRange[1]) {
      return { kind: 'hold', reason: 'head' };
    }

    // Model normalize koordinat öğrendi; pencere değişince aynı sayı ekranda
    // başka bir yere düşer (ör. Esc ile tam ekrandan çıkınca).
    if (!sameWindow(this.window, window)) return { kind: 'hold', reason: 'window' };

    const [x, y] = this.project(features);
    return { kind: 'point', x: clamp01(x), y: clamp01(y) };
  }

  /**
   * Baş oynadıysa: RECENTER_POINTS'e bakılarak toplanan örneklerle eksen
   * başına kazanç + kayma yeniden çözülür, izin verilen baş aralığı da ölçülen
   * kayma kadar taşınır (yoksa baş "çok uzakta" sayılmaya devam eder).
   *
   * Yalnızca 2 noktaya dayandığı için (hızlı bir kontrol, tam kalibrasyon
   * değil) çıkan kazanç eski kalibrasyondan (`plausibleGain`) ya da kayma
   * eskisinden (`plausibleOffset`) çok sapıyorsa — ör. recenter sırasında
   * anlık bir baş hareketiyle iki nokta ayırt edilemez olduysa, ya da ara
   * sırada kullanıcı fark edilmeden mesafe değiştirdiyse — uygulanmaz, eski
   * düzeltme korunur (11 Aralık, 45cm'de kazanç denetimi olmadan tam bu
   * yüzden bir doğrulama bozulmuştu; 16 Aralık'ta kayma denetimi de bu
   * yüzden eklendi, bkz. proje notları).
   */
  recenter(groups: ReadonlyArray<{ target: Point; samples: readonly GazeSample[] }>): boolean {
    // Medyan (ortalama değil) kullanılır: bu ölçüm yalnızca 2 noktaya
    // dayandığı için tek bir anlık baş hareketi/kırpışın tüm düzeltmeyi
    // kaydırmasına karşı fit()'teki medyanla aynı dayanıklılık sağlanır.
    const medians: Array<{ target: Point; x: number; y: number }> = [];
    const yaws: number[] = [];
    const pitches: number[] = [];
    for (const { target, samples } of groups) {
      if (samples.length === 0) continue;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const sample of samples) {
        const [x, y] = predictLinear(this.model, sample.features);
        xs.push(x);
        ys.push(y);
        yaws.push(sample.features[YAW] ?? 0);
        pitches.push(sample.features[PITCH] ?? 0);
      }
      medians.push({ target, x: median(xs), y: median(ys) });
    }

    const [a, b] = medians;
    if (!a || !b) return false;
    const fx = fitAxis([
      { raw: a.x, trueVal: a.target[0] },
      { raw: b.x, trueVal: b.target[0] },
    ]);
    const fy = fitAxis([
      { raw: a.y, trueVal: a.target[1] },
      { raw: b.y, trueVal: b.target[1] },
    ]);
    if (
      !plausibleGain(fx.gain, this.correction.gainX) ||
      !plausibleGain(fy.gain, this.correction.gainY) ||
      !plausibleOffset(fx.offset, this.correction.offsetX) ||
      !plausibleOffset(fy.offset, this.correction.offsetY)
    ) {
      return false;
    }
    this.correction = { gainX: fx.gain, offsetX: fx.offset, gainY: fy.gain, offsetY: fy.offset };

    const yaw = yaws.reduce((sum, v) => sum + v, 0) / yaws.length;
    const pitch = pitches.reduce((sum, v) => sum + v, 0) / pitches.length;
    const deltaYaw = yaw - this.headBaseline.yaw;
    const deltaPitch = pitch - this.headBaseline.pitch;
    this.headRange = {
      yaw: [this.headRange.yaw[0] + deltaYaw, this.headRange.yaw[1] + deltaYaw],
      pitch: [this.headRange.pitch[0] + deltaPitch, this.headRange.pitch[1] + deltaPitch],
    };
    this.headBaseline = { yaw, pitch };
    return true;
  }
}

export function sameWindow(a: WindowSize, b: WindowSize): boolean {
  return (
    Math.abs(a.width - b.width) <= a.width * WINDOW_TOLERANCE &&
    Math.abs(a.height - b.height) <= a.height * WINDOW_TOLERANCE
  );
}

// --- Doğrulama: derece cinsinden hata --------------------------------------

/** Ekranın fiziksel ölçüsü ve tarayıcıdaki karşılığı. */
export interface ScreenGeometry {
  /** Ekranın görünen fiziksel genişliği, cm (backend SCREEN_WIDTH_CM). */
  widthCm: number;
  /** Göz–ekran mesafesi, cm (backend SCREEN_DISTANCE_CM). */
  distanceCm: number;
  /** Ekranın CSS piksel genişliği (window.screen.width): cm/px buradan. */
  screenWidthPx: number;
  /** Kalibrasyon penceresi, CSS piksel (normalize koordinatların paydası). */
  windowWidthPx: number;
  windowHeightPx: number;
}

export interface ValidationResult {
  /** Kare başına açısal hatanın ortalaması (ön kayıttaki ölçüt). */
  meanDeg: number;
  medianDeg: number;
  /** Yatay ve dikey hatanın mutlak ortalaması, derece. */
  horizontalDeg: number;
  verticalDeg: number;
  /** Nokta başına ortalama tahminin hatası: titreşim çıkınca kalan kayma. */
  pointDeg: number[];
  frames: number;
  /** Kırpış yüzünden atlanan kareler. */
  skipped: number;
  /**
   * Teşhis: hangi doğrulama noktasında hata ne kadar ve hangi yönde (geçici,
   * madde 1 kapanınca kaldırılabilir). `dyDeg` işaretli: + aşağıda, - yukarıda
   * tahmin edildiği anlamına gelir (ekran koordinatında y aşağı büyür).
   */
  perPoint: Array<{ target: Point; horizontalDeg: number; verticalDeg: number; dyDeg: number }>;
}

function toDeg(cm: number, distanceCm: number): number {
  return (Math.atan2(cm, distanceCm) * 180) / Math.PI;
}

/**
 * Doğrulama noktalarındaki hata (gaze_accuracy.py ile aynı yöntem).
 *
 * Tahmin kırpılmaz ve baş aralığı denetlenmez: amaç hatayı dürüstçe
 * ölçmek. Yalnızca kırpış kareleri atlanır. Bir noktada hiç geçerli kare
 * yoksa `null` döner (ölçüm yapılamadı).
 */
export function validationError(
  model: BrowserGazeModel,
  groups: ReadonlyArray<{ target: Point; samples: readonly GazeSample[] }>,
  screen: ScreenGeometry,
): ValidationResult | null {
  const cmPerPx = screen.widthCm / screen.screenWidthPx;
  const widthCm = screen.windowWidthPx * cmPerPx;
  const heightCm = screen.windowHeightPx * cmPerPx;

  const errors: number[] = [];
  const horizontal: number[] = [];
  const vertical: number[] = [];
  const pointDeg: number[] = [];
  const perPoint: ValidationResult['perPoint'] = [];
  let skipped = 0;

  for (const { target, samples } of groups) {
    const kept = samples.filter((sample) => {
      const ok = openness(sample.features) >= model.blinkThreshold;
      if (!ok) skipped += 1;
      return ok;
    });
    if (kept.length === 0) return null;

    let sumX = 0;
    let sumY = 0;
    const pointHorizontal: number[] = [];
    const pointVertical: number[] = [];
    for (const sample of kept) {
      const [x, y] = model.project(sample.features);
      const dx = (x - target[0]) * widthCm;
      const dy = (y - target[1]) * heightCm;
      errors.push(toDeg(Math.hypot(dx, dy), screen.distanceCm));
      horizontal.push(toDeg(Math.abs(dx), screen.distanceCm));
      vertical.push(toDeg(Math.abs(dy), screen.distanceCm));
      pointHorizontal.push(toDeg(Math.abs(dx), screen.distanceCm));
      pointVertical.push(toDeg(Math.abs(dy), screen.distanceCm));
      sumX += x;
      sumY += y;
    }
    const mx = (sumX / kept.length - target[0]) * widthCm;
    const my = (sumY / kept.length - target[1]) * heightCm;
    pointDeg.push(toDeg(Math.hypot(mx, my), screen.distanceCm));
    const meanOf = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
    perPoint.push({
      target,
      horizontalDeg: meanOf(pointHorizontal),
      verticalDeg: meanOf(pointVertical),
      dyDeg: Math.sign(my) * toDeg(Math.abs(my), screen.distanceCm),
    });
  }
  if (errors.length === 0) return null;

  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  return {
    meanDeg: mean(errors),
    medianDeg: median(errors),
    horizontalDeg: mean(horizontal),
    verticalDeg: mean(vertical),
    pointDeg,
    frames: errors.length,
    skipped,
    perPoint,
  };
}

/**
 * Ön kayıttaki eşik: θ = atan((k/2) / mesafe), k = tuşun kısa kenarı (cm).
 *
 * `keyWidth`/`keyHeight` normalize (pencereye göre). Buradan çıkan değer
 * yalnızca bir tahmindir; ön kayıt k'nın deney ekranında cetvelle
 * ölçülmesini ister.
 */
export function thresholdDeg(
  keyWidth: number,
  keyHeight: number,
  screen: ScreenGeometry,
): { thetaDeg: number; keyShortCm: number } {
  const cmPerPx = screen.widthCm / screen.screenWidthPx;
  const keyShortCm = Math.min(
    keyWidth * screen.windowWidthPx * cmPerPx,
    keyHeight * screen.windowHeightPx * cmPerPx,
  );
  return { thetaDeg: toDeg(keyShortCm / 2, screen.distanceCm), keyShortCm };
}

// --- Baş pozu onayı --------------------------------------------------------

/** GazeLive.tsx ile aynı eşikler (ilk tahmin; kamerada ayarlanabilir). */
const YAW_TURN_THRESHOLD = 0.04;
const PITCH_TURN_THRESHOLD = 0.035;
/** ~0,6 sn üst üste eşiği geçmesi istenir. */
const POSE_STABLE_FRAMES = 18;

export const POSE_AXIS: Record<HeadPose, 'yaw' | 'pitch'> = {
  sağa: 'yaw',
  sola: 'yaw',
  yukarı: 'pitch',
  aşağı: 'pitch',
};

export interface PoseUpdate {
  /** 0–1; ters yöne dönülüyorsa 0. */
  progress: number;
  wrongWay: boolean;
  ready: boolean;
}

/**
 * Çiftin ikinci pozunun (sola/aşağı) beklenen yönü: ilkinin (sağa/yukarı)
 * ölçtüğü yönün tersi. İlk poz hiç onaylanamadan (zaman aşımı) buraya
 * gelinirse `recordedSign` `null` olur ve ikinci poz da yön denetimi olmadan
 * kabul edilir — bu yüzden çağıran taraf (useWebcamGaze.ts) ilk pozun zaman
 * aşımına uğradığı anda kalibrasyonu durdurmalı, bu duruma hiç gelmemeli.
 */
export function resolveRequireSign(leader: boolean, recordedSign: number | null): number | null {
  return leader ? null : recordedSign !== null ? -recordedSign : null;
}

/**
 * Başın gerçekten istenen yöne döndüğünü kameradan okur.
 *
 * Çiftin ilki (sağa/yukarı) hangi yönden gelirse kabul edilir; ikincisi
 * (sola/aşağı) onun tersini ister. Yoksa baş geri getirilmeden ikinci poz da
 * anında onaylanmış görünür.
 */
export class PoseWatcher {
  readonly axis: 'yaw' | 'pitch';
  private readonly baseline: number;
  private readonly threshold: number;
  private readonly requireSign: number | null;
  private stable = 0;
  private lastSign = 0;
  private done = false;

  constructor(axis: 'yaw' | 'pitch', baseline: number, requireSign: number | null) {
    this.axis = axis;
    this.baseline = baseline;
    this.threshold = axis === 'yaw' ? YAW_TURN_THRESHOLD : PITCH_TURN_THRESHOLD;
    this.requireSign = requireSign;
  }

  update(features: readonly number[]): PoseUpdate {
    const value = (this.axis === 'yaw' ? features[YAW] : features[PITCH]) ?? 0;
    const delta = value - this.baseline;
    const sign = Math.sign(delta);
    const matchesSign = this.requireSign === null || sign === this.requireSign;
    const progress = matchesSign ? clamp01(Math.abs(delta) / this.threshold) : 0;
    if (progress >= 1) {
      this.stable += 1;
      this.lastSign = sign;
    } else {
      this.stable = 0;
    }
    if (this.stable >= POSE_STABLE_FRAMES) this.done = true;
    return { progress, wrongWay: !matchesSign, ready: this.done };
  }

  get ready(): boolean {
    return this.done;
  }

  /** Onaylanan dönüş yönü; çiftin ikinci pozu bunun tersini ister. */
  get sign(): number {
    return this.lastSign;
  }
}
