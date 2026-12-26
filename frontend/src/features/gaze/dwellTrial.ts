/**
 * `?bakis` dwell denemesi: 13 Kasım planındaki karar ölçütü
 * "700 ms dwell ile 10 denemede en az 8 doğru tuş".
 *
 * Ekranda bir hedef hücre işaretlenir; kullanıcı hangi hücrede 700 ms
 * durursa o seçilmiş sayılır (doğru ya da yanlış). Seçimden sonra kısa bir
 * ara verilir ki göz bir sonraki hedefe giderken yanlışlıkla seçim olmasın.
 *
 * React'ten bağımsızdır; zaman saniye cinsinden kare zamanıdır (FaceFrame.t).
 */

import { GRID_AREA } from '@/features/keyboard/layout';

export const DWELL_S = 0.7;
export const PAUSE_S = 0.8;
/**
 * İki kare arasında bundan uzun boşluk (uzun kırpış, yeniden ortalama, yüz
 * kaybı) dwell'i keser; yoksa dönüşte biriken süre anında seçim yapardı.
 * Sunucudaki dwell'in iptal toleransına benzer.
 */
export const MAX_GAP_S = 0.25;
export const TRIAL_COUNT = 10;

export interface TrialResult {
  target: number;
  selected: number;
  correct: boolean;
  /** Hedef gösterildikten seçime kadar geçen süre. */
  timeMs: number;
}

export interface TrialUpdate {
  /** Şu anki hücrede dwell ilerlemesi, 0–1. */
  progress: number;
  /** Bu karede seçim olduysa sonucu. */
  selected: TrialResult | null;
  /** Ara bitti, yeni hedef gösterilmeli. */
  newTarget: boolean;
  done: boolean;
}

/** Karşılaştırılan ızgara düzenleri (analiz raporundaki GRIDS ile aynı). */
export const GRID_OPTIONS = ['4x3', '3x3', '3x2', '2x2', '6x2'] as const;

/** `?bakis&izgara=3x2` → [3, 2]. Tanınmayan değer 4x3'e düşer. */
export function parseGrid(search: string): [number, number] {
  const value = new URLSearchParams(search).get('izgara') ?? '4x3';
  const option = (GRID_OPTIONS as readonly string[]).includes(value) ? value : '4x3';
  const [columns, rows] = option.split('x').map(Number);
  return [columns ?? 4, rows ?? 3];
}

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Test ızgarasının tüm ekranı kapladığı varsayılan alan. */
export const FULL_SCREEN_AREA: Area = { x: 0, y: 0, width: 1, height: 1 };

/**
 * `?bakis&alan=uygulama` → ana uygulamadaki `GRID_AREA` dikdörtgeni (tuşlar
 * ana uygulamadakiyle aynı büyüklükte olur, PR #28). Yoksa tam ekran.
 */
export function parseArea(search: string): Area {
  const value = new URLSearchParams(search).get('alan');
  return value === 'uygulama' ? GRID_AREA : FULL_SCREEN_AREA;
}

/**
 * Bakışın (0–1 ekran koordinatı) düştüğü hücre. `area`'nın üstündeki bakış
 * `null`: ana uygulamada orada metin ve aday listesi var (PR #28). Alt satır
 * ekranın dibine, sol ve sağ sütun ekranın yanlarına kadar uzanır, ana
 * uygulamadaki `toDwellTargets` gibi: bakış ekranın kenarında kırpıldığı
 * için alanın altındaki şeride düşen bakış ancak kenardaki hücreyi
 * kastedebilir (önceden orada seçim 6–11 sn takılıyordu, #74).
 */
export function gazeToTile(
  x: number,
  y: number,
  columns: number,
  rows: number,
  area: Area,
): number | null {
  if (y < area.y) return null;
  const relX = Math.min(1, Math.max(0, (x - area.x) / area.width));
  const relY = Math.min(1, (y - area.y) / area.height);
  const column = Math.min(columns - 1, Math.floor(relX * columns));
  const row = Math.min(rows - 1, Math.floor(relY * rows));
  return row * columns + column;
}

/**
 * Hedefler: her hücre bir kez, hücre sayısı denemeden azsa yeni bir karışık
 * tur (2x2'de 10 deneme = 2,5 tur). Art arda aynı hücre sorulmaz.
 */
export function pickTargets(count: number, tiles: number, random = Math.random): number[] {
  const picked: number[] = [];
  while (picked.length < count) {
    const round = Array.from({ length: tiles }, (_, i) => i);
    for (let i = round.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [round[i], round[j]] = [round[j] as number, round[i] as number];
    }
    if (round.length > 1 && round[0] === picked[picked.length - 1]) {
      [round[0], round[1]] = [round[1] as number, round[0] as number];
    }
    picked.push(...round);
  }
  return picked.slice(0, count);
}

export class DwellTrial {
  readonly results: TrialResult[] = [];
  private index = 0;
  private shownAt: number | null = null;
  private dwellTile = -1;
  private dwellStart = 0;
  private pauseUntil = -Infinity;
  private lastT: number | null = null;
  /**
   * Çıkış kilidi, sunucudaki DwellDetector ile aynı kural: bakış seçilen
   * hücreden çıkmadan o hücre yeniden seçilmez. Yoksa göz yeni hedefe
   * giderken önceki hücre ikinci kez seçilip yanlış sayılıyordu (23 Aralık).
   */
  private lockedTile = -1;

  constructor(
    readonly targets: readonly number[],
    readonly dwellS = DWELL_S,
    readonly pauseS = PAUSE_S,
  ) {}

  get done(): boolean {
    return this.index >= this.targets.length;
  }

  get target(): number | null {
    return this.done ? null : (this.targets[this.index] ?? null);
  }

  /** Seçimden sonraki arada mı (hedef ekranda değil). */
  get waiting(): boolean {
    return this.shownAt === null;
  }

  /** Kaçıncı denemede olunduğu, 1'den başlar. */
  get trialNumber(): number {
    return Math.min(this.index + 1, this.targets.length);
  }

  get correctCount(): number {
    return this.results.filter((r) => r.correct).length;
  }

  /**
   * Bakışın şu an bulunduğu hücreyle her karede çağrılır. `tile < 0`
   * ızgaranın dışına bakıldığı anlamına gelir (PR #28, daraltılmış `alan`):
   * dwell'e girmez, sayaç sıfırlanır.
   */
  update(tile: number, t: number): TrialUpdate {
    const idle = (newTarget = false): TrialUpdate => ({
      progress: 0,
      selected: null,
      newTarget,
      done: this.done,
    });
    if (this.done) return idle();

    if (this.lastT !== null && t - this.lastT > MAX_GAP_S) this.dwellTile = -1;
    this.lastT = t;

    if (t < this.pauseUntil) return idle();
    let newTarget = false;
    if (this.shownAt === null) {
      this.shownAt = t;
      newTarget = this.results.length > 0;
    }

    // Yeni hedef kilitli hücrenin kendisiyse kilit kalkar (deneme takılmasın).
    if (tile !== this.lockedTile || tile === this.target) this.lockedTile = -1;
    if (tile < 0 || tile === this.lockedTile) {
      this.dwellTile = -1;
      return idle(newTarget);
    }

    if (tile !== this.dwellTile) {
      this.dwellTile = tile;
      this.dwellStart = t;
      return idle(newTarget);
    }

    const progress = Math.min(1, (t - this.dwellStart) / this.dwellS);
    if (progress < 1) return { progress, selected: null, newTarget, done: false };

    const target = this.targets[this.index] ?? -1;
    const result: TrialResult = {
      target,
      selected: tile,
      correct: tile === target,
      timeMs: Math.round((t - this.shownAt) * 1000),
    };
    this.results.push(result);
    this.index += 1;
    this.shownAt = null;
    this.dwellTile = -1;
    this.lockedTile = tile;
    this.pauseUntil = t + this.pauseS;
    return { progress: 1, selected: result, newTarget: false, done: this.done };
  }
}
