/**
 * Kalibrasyonun ham sayıları (teşhis; yalnızca `?bakis`).
 *
 * Dikey hatanın sebebini çevrimdışı arayabilmek için her karenin öznitelikleri
 * bellekte tutulur ve kullanıcı düğmeye basarsa JSON olarak indirilir. Görüntü
 * ve 478 noktalı yüz ağı YOKTUR; kare başına 32 sayı vardır (KVKK kuralındaki
 * üst sınır): 12 öznitelik + yalnızca gözlere ait 10 noktanın x, y'si. Kendiliğinden hiçbir yere yazılmaz, sunucuya gitmez.
 */

import { extractFeatures, type Landmarks } from './features';

export type DumpStage =
  | 'grid'
  | 'sağa'
  | 'sola'
  | 'yukarı'
  | 'aşağı'
  | 'finetune'
  | 'recenter'
  | 'validate';

/**
 * Sırayla sol sonra sağ göz: iris merkezi, dış köşe, iç köşe, üst kapak, alt
 * kapak. Dikey bakış için yeni öznitelikler (ör. irisin göz köşeleri çizgisine
 * uzaklığı) bunlardan çevrimdışı hesaplanabilir.
 */
export const DUMP_POINTS = [468, 33, 133, 159, 145, 473, 263, 362, 386, 374] as const;

export interface DumpRow {
  stage: DumpStage;
  target: readonly [number, number];
  t: number;
  /** FEATURE_NAMES sırasıyla 12 sayı. */
  features: number[];
  /** DUMP_POINTS sırasıyla x, y (görüntüye göre 0–1): 20 sayı. */
  eyes: number[];
}

/** Bir karenin 32 sayısı: 12 öznitelik + göz noktaları. */
export type FrameNumbers = Pick<DumpRow, 'features' | 'eyes'>;

export function frameNumbers(points: Landmarks): FrameNumbers {
  return {
    features: extractFeatures(points).values,
    eyes: DUMP_POINTS.flatMap((index) => [points[index]?.x ?? 0, points[index]?.y ?? 0]),
  };
}

/**
 * D denemesinin bir karesi: ekran konumu + aynı 32 sayı. Kalibrasyondan SONRA
 * imlecin neden kaydığı (kapak, baş, mesafe) buradan okunur; `t` kalibrasyon
 * dökümüyle aynı saattir.
 */
export interface TrialRow extends FrameNumbers {
  t: number;
  /** İşaretli hücre; seçimden sonraki arada `null`. */
  target: number | null;
  /**
   * İmlecin seçeceği hücre (`gazeToTile`), alanın üstünde -1. 26 Aralık'tan
   * önceki kayıtlarda alanın altı ve yanları da -1'di; şerit `y`'den okunur.
   */
  tile: number;
  /** Dwell'in kullandığı süzülmüş nokta, 0–1. */
  x: number;
  y: number;
}

export function dumpRow(
  points: Landmarks,
  stage: DumpStage,
  target: readonly [number, number],
  t: number,
): DumpRow {
  return {
    stage,
    target,
    t,
    ...frameNumbers(points),
  };
}
