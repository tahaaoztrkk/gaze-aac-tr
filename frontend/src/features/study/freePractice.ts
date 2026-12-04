/**
 * Serbest deneme (oturum yönergesi 4.4b): "Deneyi başlat"tan önce katılımcı
 * gözle seçmeye alışır.
 *
 * `?deney` içinde yapılır, çünkü adres değişince sayfa yenilenir ve tarayıcı
 * belleğindeki kalibrasyon (K1-a) silinir. Klavye A koşulundaki gibidir
 * (yalnızca harf, Boşluk, Sil, Seslendir): kısaltma ve aday listesi iki
 * koşulda ortak olmadığı için gösterilmez, B'ye fazladan alıştırma olmasın.
 * Sunucuya `study_start` gitmez, bu yüzden kayıt tutulmaz.
 */

import type { WebcamPhase } from '@/features/gaze/useWebcamGaze';
import type { StudyPhase } from './useStudy';

/** Yönergedeki süre. Dolunca deneme kendiliğinden bitmez; yürüten bitirir. */
export const FREE_PRACTICE_MS = 2 * 60 * 1000;

/**
 * Serbest deneme açılabilir mi? Deney başlamamış olmalı. Kamera modunda
 * kalibrasyon kabul edilmiş (`live`) olmalı; fare modunda (prova) her zaman.
 */
export function canStartFreePractice(studyPhase: StudyPhase, webcamPhase: WebcamPhase): boolean {
  if (studyPhase !== 'idle') return false;
  return webcamPhase === 'off' || webcamPhase === 'live';
}

/** Geçen süreyi "1:05" biçiminde yazar. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
