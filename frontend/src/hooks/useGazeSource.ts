/**
 * Bakış kaynağı.
 *
 * İki kaynak aynı çıktıyı verir: ekranın 0–1 aralığında normalize bir nokta
 * (`onSample`). App bunu `gaze` mesajıyla sunucuya yollar; sunucudaki
 * yumuşatma ve dwell kaynaktan habersiz çalışır.
 *
 * - `mouse`: fare imleci bakış gibi davranır (geliştirme, kamera olmadan).
 * - `webcam`: kamera + tarayıcı içi kalibrasyon modeli (features/gaze/useWebcamGaze).
 *   Bu yol (K1-a, docs/oneri-canli-bakis-mesaji.md) projenin kalıcı yoludur:
 *   model tarayıcıda, sunucuya yalnızca ekran noktası gider, protokol değişmez.
 *   `gaze_features` ile eşlemeyi sunucuya taşımak (K1-b) yapılmadı, gelecek
 *   çalışma (6 Aralık kararı).
 *
 * Hangi kaynağın kullanılacağına sunucu karar verir (`ready.gaze_source`,
 * backend/.env içindeki GAZE_SOURCE; K5).
 */

import { useEffect, useRef } from 'react';

import { useWebcamGaze, type ScreenSize, type WebcamGaze } from '@/features/gaze/useWebcamGaze';

/** İki kaynağın ortak çıktısı: sunucuya `gaze` mesajıyla giden nokta. */
export interface SourceSample {
  x: number;
  y: number;
  t: number;
  confidence: number;
}

export type GazeSourceKind = 'mouse' | 'webcam';

interface Options {
  kind: GazeSourceKind;
  onSample: (sample: SourceSample) => void;
  /** Fare örnekleme hızı. Backend 30 Hz varsayıyor; kamera kare başına bir örnek verir. */
  hz?: number;
  /** Örnek gönderilsin mi (ör. bağlantı açıkken). Kamera bundan bağımsız açık kalır. */
  enabled?: boolean;
  /** Kamera modu: ekranın fiziksel ölçüsü (`ready`'den) ve tuş boyutu, doğrulama hatası için. */
  screen?: ScreenSize | null;
  keySize?: { width: number; height: number };
}

const NO_KEY = { width: 0, height: 0 };

/** Fare modunda da döner; kamera kapalıyken `phase === 'off'`. */
export function useGazeSource({
  kind,
  onSample,
  hz = 30,
  enabled = true,
  screen = null,
  keySize = NO_KEY,
}: Options): WebcamGaze {
  // Geri çağrıyı ref'te tut: her render'da efekti yeniden kurmak,
  // örnekleme zamanlayıcısını sıfırlar ve akışı kesintiye uğratır.
  const callbackRef = useRef(onSample);
  callbackRef.current = onSample;

  useEffect(() => {
    if (!enabled || kind !== 'mouse') return;

    const latest = { x: 0.5, y: 0.5 };

    const handleMove = (event: MouseEvent) => {
      latest.x = event.clientX / window.innerWidth;
      latest.y = event.clientY / window.innerHeight;
    };

    window.addEventListener('mousemove', handleMove);
    const interval = window.setInterval(() => {
      callbackRef.current({
        x: Math.min(1, Math.max(0, latest.x)),
        y: Math.min(1, Math.max(0, latest.y)),
        t: performance.now() / 1000,
        confidence: 1,
      });
    }, 1000 / hz);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.clearInterval(interval);
    };
  }, [kind, hz, enabled]);

  // Kamera, bağlantı koptuğunda kapanmaz: kalibrasyon tarayıcıda olduğu için
  // yeniden bağlanınca kaldığı yerden devam eder. Yalnızca gönderim durur.
  return useWebcamGaze({
    enabled: kind === 'webcam',
    sending: enabled,
    onSample: (sample) => callbackRef.current(sample),
    screen,
    keySize,
  });
}
