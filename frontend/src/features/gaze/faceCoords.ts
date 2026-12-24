/**
 * Yüze bağlı koordinat sistemi (`?kamera`, teşhis).
 *
 * Merkez iki dış göz köşesinin ortası, x ekseni o iki köşeden geçen çizgi. Baş
 * kayınca, yana yatınca ya da ekrana yaklaşınca eksenler yüzle birlikte gider;
 * geriye yüzün kendi içindeki değişim (kaş, kapak, ağız) kalır. Yönler ayna
 * görüntüsündeki gibidir: x artı = kullanıcının sağı, y artı = yukarı.
 *
 * Birim yaklaşık mm'dir: iki dış köşe arası herkeste 90 mm sayılır (±%5-10).
 * Baş sağa-sola ya da yukarı-aşağı DÖNÜNCE perspektif yüzünden burun ve çene
 * gibi noktalar yüz oynamadan da kayar; baş açıları bu yüzden ayrıca verilir.
 *
 * KVKK: hiçbir şey kaydedilmez, gönderilmez; değerler sayfa kapanınca silinir.
 */

import { extractFeatures, FEATURE_INDEX, type Landmarks } from './features';
import { cornerIris } from './gazeLinear';

export const EYE_SPAN_MM = 90;

/** 33 kullanıcının SAĞ gözünün, 263 SOL gözünün dış köşesidir. */
const RIGHT_OUTER = 33;
const LEFT_OUTER = 263;

export interface NamedPoint {
  index: number;
  name: string;
}

export const FACE_POINTS: readonly NamedPoint[] = [
  { index: 105, name: 'Sağ kaş' },
  { index: 334, name: 'Sol kaş' },
  { index: 159, name: 'Sağ üst kapak' },
  { index: 386, name: 'Sol üst kapak' },
  { index: 145, name: 'Sağ alt kapak' },
  { index: 374, name: 'Sol alt kapak' },
  { index: 468, name: 'Sağ göz bebeği' },
  { index: 473, name: 'Sol göz bebeği' },
  { index: 133, name: 'Sağ gözün iç köşesi' },
  { index: 362, name: 'Sol gözün iç köşesi' },
  { index: 10, name: 'Alın' },
  { index: 1, name: 'Burun ucu' },
  { index: 61, name: 'Ağzın sağ köşesi' },
  { index: 291, name: 'Ağzın sol köşesi' },
  { index: 152, name: 'Çene' },
];

interface SignalInfo {
  key: string;
  name: string;
  unit: string;
  /** Bundan küçük fark, gürültüsü ne kadar az olursa olsun değişim sayılmaz. */
  min: number;
}

export const SIGNALS: readonly SignalInfo[] = [
  { key: 'irisCorner', name: 'Göz bebeği, köşelere göre dikey (yeni ölçüm)', unit: 'mm', min: 0.05 },
  { key: 'irisLid', name: 'Göz bebeği, kapaklara göre dikey (eski ölçüm)', unit: 'mm', min: 0.05 },
  { key: 'opening', name: 'Göz açıklığı (eski ölçüm)', unit: 'mm', min: 0.3 },
  { key: 'yaw', name: 'Baş: sağa-sola dönüş', unit: '%', min: 1 },
  { key: 'pitch', name: 'Baş: yukarı-aşağı eğim', unit: '%', min: 1 },
  { key: 'roll', name: 'Baş: yana yatma', unit: '°', min: 1 },
  { key: 'scale', name: 'Yüzün görüntüdeki genişliği (mesafe)', unit: '%', min: 0.5 },
];

const POINT_MIN_MM = 0.5;
/** Fark, referanstaki titremenin bu katını aşarsa değişim sayılır. */
const NOISE_FACTOR = 4;

export interface FaceAxes {
  /** Görüntü birimi: x 0–1, y = y / aspect (iki eksende aynı ölçek). */
  origin: [number, number];
  /** Kullanıcının sağına bakan birim vektör. */
  right: [number, number];
  /** Yukarı bakan birim vektör. */
  up: [number, number];
  /** 1 mm'nin görüntü birimindeki boyu. */
  perMm: number;
}

function read(points: Landmarks, index: number, aspect: number): [number, number] {
  const p = points[index];
  if (!p) throw new Error(`Landmark eksik: ${index}`);
  return [p.x, p.y / aspect];
}

export function faceAxes(points: Landmarks, aspect: number): FaceAxes | null {
  const r = read(points, RIGHT_OUTER, aspect);
  const l = read(points, LEFT_OUTER, aspect);
  const dx = r[0] - l[0];
  const dy = r[1] - l[1];
  const span = Math.hypot(dx, dy);
  if (span < 1e-6) return null;
  const right: [number, number] = [dx / span, dy / span];
  return {
    origin: [(r[0] + l[0]) / 2, (r[1] + l[1]) / 2],
    right,
    // Ham görüntüde (aynasız) kullanıcının sağı soldadır; yukarı buna dik.
    up: [-right[1], right[0]],
    perMm: span / EYE_SPAN_MM,
  };
}

export function toFace(point: [number, number], axes: FaceAxes): [number, number] {
  const x = point[0] - axes.origin[0];
  const y = point[1] - axes.origin[1];
  return [
    (x * axes.right[0] + y * axes.right[1]) / axes.perMm,
    (x * axes.up[0] + y * axes.up[1]) / axes.perMm,
  ];
}

export function fromFace([x, y]: readonly [number, number], axes: FaceAxes): [number, number] {
  return [
    axes.origin[0] + (x * axes.right[0] + y * axes.up[0]) * axes.perMm,
    axes.origin[1] + (x * axes.right[1] + y * axes.up[1]) * axes.perMm,
  ];
}

/** Tek karenin ölçüsü: FACE_POINTS sırasıyla mm, SIGNALS sırasıyla sayı. */
export interface FaceMeasure {
  points: Array<[number, number]>;
  signals: number[];
}

export function measureFace(points: Landmarks, aspect: number): FaceMeasure | null {
  const axes = faceAxes(points, aspect);
  if (!axes) return null;
  const face = (index: number) => toFace(read(points, index, aspect), axes);
  const { values } = extractFeatures(points);
  const feature = (key: keyof typeof FEATURE_INDEX) => values[FEATURE_INDEX[key]] ?? 0;
  const [, rightY = 0, , leftY = 0] = cornerIris(points, aspect);
  const lids = [
    { iris: face(468), top: face(159), bottom: face(145) },
    { iris: face(473), top: face(386), bottom: face(374) },
  ];
  const mean = (pick: (eye: (typeof lids)[number]) => number) =>
    lids.reduce((sum, eye) => sum + pick(eye), 0) / lids.length;
  return {
    points: FACE_POINTS.map(({ index }) => face(index)),
    signals: [
      // cornerIris'te artı aşağıdır; burada artı yukarı.
      (-(rightY + leftY) / 2) * EYE_SPAN_MM,
      mean((eye) => eye.iris[1] - (eye.top[1] + eye.bottom[1]) / 2),
      mean((eye) => eye.top[1] - eye.bottom[1]),
      feature('head_yaw') * 100,
      feature('head_pitch') * 100,
      (feature('head_roll') * 180) / Math.PI,
      feature('face_scale') * 100,
    ],
  };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function deviation(values: readonly number[]): number {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

/** Kareler boyunca ortanca (tek kare sıçraması ya da kırpış sonucu bozmasın). */
export function summarize(frames: readonly FaceMeasure[]): FaceMeasure | null {
  if (frames.length === 0) return null;
  return {
    points: FACE_POINTS.map((_, i) => [
      median(frames.map((f) => f.points[i]?.[0] ?? 0)),
      median(frames.map((f) => f.points[i]?.[1] ?? 0)),
    ]),
    signals: SIGNALS.map((_, i) => median(frames.map((f) => f.signals[i] ?? 0))),
  };
}

export interface FaceReference extends FaceMeasure {
  /** Her satır için "değişti" eşiği: titremenin 4 katı, en az sabit alt sınır. */
  pointLimits: number[];
  signalLimits: number[];
}

export function buildReference(frames: readonly FaceMeasure[]): FaceReference | null {
  const center = summarize(frames);
  if (!center) return null;
  return {
    ...center,
    pointLimits: FACE_POINTS.map((_, i) =>
      Math.max(
        POINT_MIN_MM,
        NOISE_FACTOR *
          Math.hypot(
            deviation(frames.map((f) => f.points[i]?.[0] ?? 0)),
            deviation(frames.map((f) => f.points[i]?.[1] ?? 0)),
          ),
      ),
    ),
    signalLimits: SIGNALS.map(({ min }, i) =>
      Math.max(min, NOISE_FACTOR * deviation(frames.map((f) => f.signals[i] ?? 0))),
    ),
  };
}

export interface FaceDiff {
  points: Array<{ dx: number; dy: number; distance: number; changed: boolean }>;
  signals: Array<{ delta: number; changed: boolean }>;
}

export function compareFace(reference: FaceReference, now: FaceMeasure): FaceDiff {
  return {
    points: reference.points.map(([x, y], i) => {
      const dx = (now.points[i]?.[0] ?? 0) - x;
      const dy = (now.points[i]?.[1] ?? 0) - y;
      const distance = Math.hypot(dx, dy);
      return { dx, dy, distance, changed: distance > (reference.pointLimits[i] ?? 0) };
    }),
    signals: reference.signals.map((value, i) => {
      const delta = (now.signals[i] ?? 0) - value;
      return { delta, changed: Math.abs(delta) > (reference.signalLimits[i] ?? 0) };
    }),
  };
}
