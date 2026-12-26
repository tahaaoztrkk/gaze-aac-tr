/**
 * Canlı bakış denemesi (`?bakis`).
 *
 * Geliştirici aracıdır. 9 noktayla kalibre eder, sonra baş pozu değişimini
 * kameradan okuyup (yeterince dönünce otomatik ilerleyen bir çubukla) dört
 * yönde ek örnek toplar, sonra baktığın yeri imleçle ve ızgarada (varsayılan
 * 4x3, `&izgara=3x2` gibi) vurgulanan hücreyle gösterir. Test ızgarası
 * varsayılan olarak tam ekrandır; `&alan=uygulama` eklenirse ana uygulamanın
 * tuş alanına (`layout.ts` `GRID_AREA`) daraltılır, tuşlar oradakiyle aynı
 * büyüklükte olur (PR #28). Sunucu gerekmez; görüntü ve landmark hiçbir yere
 * kaydedilmez.
 *
 * D tuşu 10 denemelik dwell oturumu başlatır (dwellTrial.ts): işaretli hücreye
 * 700 ms bakılınca seçim olur, sonunda doğru sayısı gösterilir ve indirilebilir.
 *
 * 8 Aralık: kalibrasyon sonunda doğrulama da açık (`validate: true`) — ana
 * uygulamadaki aynı 6 noktalı, derece cinsinden ölçüm (`CheckResult`), D
 * denemesindeki isabet/ıska yüzdesinin yanına nesnel bir sayı koyar. Sunucu
 * olmadığı için ekran genişliği her zaman kullanıcıdan sorulur (ScreenSizeDialog);
 * mesafe sabit 45 cm (backend SCREEN_DISTANCE_CM varsayılanıyla aynı, 18 Aralık
 * kararıyla 60 cm'den düşürüldü — bkz. docs/hipotezler.md değişiklik günlüğü,
 * deney bilgisayarında yönergeyle sabitlenir). Tuş boyutu, ızgaranın kendi hücresi
 * (`AREA`/`COLUMNS`/`ROWS`'tan).
 *
 * MOTOR ORTAK: kalibrasyon akışı, model, kırpış/baş denetimi, köşe düzeltmesi
 * ve Boşluk ile ortalama `useWebcamGaze.ts` + `browserGaze.ts`'tedir; ana sayfa
 * ve `?deney` de aynı motoru kullanır. Kalibrasyonla ilgili bir düzeltme orada
 * yapılır, burada test edilir ve üç sayfaya birden geçer. Kalibrasyon ekranı da
 * ortaktır (CalibrationScreen). Bu dosyada yalnızca bu sayfaya özgü olanlar
 * durur: ızgara, imleç, D denemesi.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { CalibrationScreen, GazeHoldBanner } from '@/components/CalibrationScreen';
import { ScreenSizeDialog } from '@/components/ScreenSizeDialog';

import type { TrialRow } from './calibrationDump';
import {
  DWELL_S,
  DwellTrial,
  FULL_SCREEN_AREA,
  TRIAL_COUNT,
  gazeToTile,
  parseArea,
  parseGrid,
  pickTargets,
  type TrialResult,
} from './dwellTrial';
import { OneEuro } from './gazeLinear';
import { loadInches, saveInches, widthCmFromInches } from './screenSize';
import { useWebcamGaze, type RawGazeSample, type ScreenSize } from './useWebcamGaze';

// `?bakis&izgara=3x2` gibi; tuş boyutu kararı için (docs/oneri-canli-bakis-mesaji.md).
const [COLUMNS, ROWS] = parseGrid(window.location.search);
// `?bakis&alan=uygulama`: test ızgarası ana uygulamanın tuş alanına daralır (PR #28).
const AREA = parseArea(window.location.search);
const AREA_LABEL = AREA === FULL_SCREEN_AREA ? 'tam ekran' : 'uygulama alanı';
// `?bakis` sunucusuz: backend/.env SCREEN_DISTANCE_CM'in varsayılanıyla aynı sabit
// (18 Aralık kararıyla 45 cm, bkz. docs/hipotezler.md değişiklik günlüğü).
const DISTANCE_CM = 45;
const KEY_SIZE = { width: AREA.width / COLUMNS, height: AREA.height / ROWS };

interface TrialSummary {
  results: TrialResult[];
  correct: number;
  medianMs: number;
  rows: TrialRow[];
}

/** Unutulan bir deneme belleği doldurmasın (~3 dk, 30 fps). */
const MAX_TRIAL_ROWS = 6000;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

interface TileStat {
  tile: number;
  attempts: number;
  correct: number;
}

/** Hangi hücre kaç kez hedef oldu, kaçında doğru seçildi — tek tek rapor etmek yerine. */
function tileBreakdown(results: readonly TrialResult[]): TileStat[] {
  const byTile = new Map<number, { attempts: number; correct: number }>();
  for (const result of results) {
    const entry = byTile.get(result.target) ?? { attempts: 0, correct: 0 };
    entry.attempts += 1;
    if (result.correct) entry.correct += 1;
    byTile.set(result.target, entry);
  }
  return [...byTile.entries()]
    .sort(([a], [b]) => a - b)
    .map(([tile, stats]) => ({ tile, ...stats }));
}

function download(name: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function GazeLive() {
  const [trialSummary, setTrialSummary] = useState<TrialSummary | null>(null);

  // Ekran genişliği: sunucu yok, her zaman kullanıcıdan sorulur (screenSize.ts,
  // ana uygulamadaki .env-yoksa yoluyla aynı). Doğrulamadaki θ bundan hesaplanır.
  const [screenInches, setScreenInches] = useState<number | null>(() => loadInches());
  const [editingScreen, setEditingScreen] = useState(false);
  const screen = useMemo((): ScreenSize | null => {
    if (screenInches === null) return null;
    return {
      widthCm: widthCmFromInches(screenInches, window.screen.width, window.screen.height),
      widthSource: 'user',
      inches: screenInches,
      distanceCm: DISTANCE_CM,
    };
  }, [screenInches]);
  const confirmScreen = useCallback((inches: number) => {
    saveInches(inches);
    setScreenInches(inches);
    setEditingScreen(false);
  }, []);

  // Sunucu olmadığı için One Euro burada (ana uygulamada sunucuda yapılır).
  const filterRef = useRef({ x: new OneEuro(), y: new OneEuro() });
  const cursorRef = useRef<HTMLDivElement>(null);
  /** E tuşu: eski (kapağa bağlı) modelin imleci, kıyas için. */
  const ghostRef = useRef<HTMLDivElement>(null);
  const ghostOnRef = useRef(false);
  const ghostFilterRef = useRef({ x: new OneEuro(), y: new OneEuro() });
  const tilesRef = useRef<(HTMLDivElement | null)[]>([]);
  const activeTileRef = useRef(-1);
  const trialRef = useRef<DwellTrial | null>(null);
  /** Süren D denemesinin kareleri; yalnızca bellekte, kullanıcı indirirse dosyaya. */
  const trialRowsRef = useRef<TrialRow[]>([]);
  const trialInfoRef = useRef<HTMLParagraphElement>(null);
  const dwellBarRef = useRef<HTMLDivElement>(null);

  // Dwell denemesi de DOM'a doğrudan yazar (her karede render olmasın).
  const markTarget = (target: number | null) => {
    tilesRef.current.forEach((element, index) => {
      if (!element) return;
      element.style.outline = index === target ? '8px solid var(--ok)' : 'none';
      element.style.outlineOffset = '-8px';
    });
  };
  const setTrialInfo = (text: string) => {
    if (trialInfoRef.current) trialInfoRef.current.textContent = text;
  };
  const showDwell = (tile: number, progress: number) => {
    const bar = dwellBarRef.current;
    if (!bar) return;
    if (tile < 0) {
      bar.style.width = '0';
      return;
    }
    const column = tile % COLUMNS;
    const row = Math.floor(tile / COLUMNS);
    bar.style.left = `${(AREA.x + (column / COLUMNS) * AREA.width) * 100}%`;
    bar.style.top = `${(AREA.y + ((row + 1) / ROWS) * AREA.height) * 100}%`;
    bar.style.width = `${((progress / COLUMNS) * AREA.width) * 100}%`;
  };

  const startTrial = () => {
    const trial = new DwellTrial(pickTargets(TRIAL_COUNT, COLUMNS * ROWS));
    trialRef.current = trial;
    trialRowsRef.current = [];
    setTrialSummary(null);
    markTarget(trial.target);
    setTrialInfo(`Deneme 1/${trial.targets.length} · yeşil çerçeveli hücreye bak`);
  };

  const cancelTrial = () => {
    trialRef.current = null;
    markTarget(null);
    setTrialInfo('');
  };

  const downloadTrial = (summary: TrialSummary) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    download(`bakis-deneme-${stamp}.json`, {
      format: 'gaze-aac/dwell-trial@2',
      created: new Date().toISOString(),
      user_agent: navigator.userAgent,
      screen: { width: window.innerWidth, height: window.innerHeight },
      grid: { columns: COLUMNS, rows: ROWS },
      area: AREA_LABEL,
      dwell_ms: DWELL_S * 1000,
      correct: summary.correct,
      trials: summary.results,
      // Kare başına ekran konumu + 32 sayı; görüntü ve yüz ağı yok.
      rows: summary.rows,
    });
  };

  // Motor her canlı karede bir nokta verir (medyan uygulanmış). Her karede
  // React durumu değil, doğrudan DOM güncellenir: 30 Hz render imleci
  // gecikmeli gösterirdi.
  const onSample = useCallback((sample: RawGazeSample) => {
    const x = filterRef.current.x.apply(sample.x, sample.t);
    const y = filterRef.current.y.apply(sample.y, sample.t);

    const cursor = cursorRef.current;
    if (cursor) {
      cursor.style.opacity = '1';
      cursor.style.transform = `translate(${x * window.innerWidth}px, ${y * window.innerHeight}px)`;
    }

    const ghost = ghostRef.current;
    if (ghost) {
      const visible = ghostOnRef.current && !trialRef.current && sample.legacy !== null;
      ghost.style.opacity = visible ? '1' : '0';
      if (sample.legacy) {
        const gx = ghostFilterRef.current.x.apply(sample.legacy[0], sample.t);
        const gy = ghostFilterRef.current.y.apply(sample.legacy[1], sample.t);
        ghost.style.transform = `translate(${gx * window.innerWidth}px, ${gy * window.innerHeight}px)`;
      }
    }

    const tile = gazeToTile(x, y, COLUMNS, ROWS, AREA) ?? -1;
    if (tile !== activeTileRef.current) {
      const previous = tilesRef.current[activeTileRef.current];
      if (previous) previous.style.background = 'transparent';
      const next = tilesRef.current[tile];
      if (next) next.style.background = 'var(--accent-soft)';
      activeTileRef.current = tile;
    }

    const trial = trialRef.current;
    if (trial) {
      const resultsBefore = trial.results.length;
      const targetBefore = trial.target;
      const update = trial.update(tile, sample.t);
      const numbers = trialRowsRef.current.length < MAX_TRIAL_ROWS ? sample.numbers() : null;
      if (numbers) {
        // Seçim karesi eski hedefe aittir; ondan sonraki arada hedef gösterilmez.
        const selecting = trial.results.length > resultsBefore;
        trialRowsRef.current.push({
          t: sample.t,
          target: selecting || !trial.waiting ? targetBefore : null,
          tile,
          x,
          y,
          ...numbers,
        });
      }
      showDwell(tile, update.progress);
      if (update.selected) {
        markTarget(null);
        setTrialInfo(
          `${update.selected.correct ? '✓ doğru' : `✗ yanlış (${update.selected.selected + 1})`} · ` +
            `${trial.correctCount}/${trial.results.length}`,
        );
      }
      if (update.newTarget) {
        markTarget(trial.target);
        setTrialInfo(`Deneme ${trial.trialNumber}/${trial.targets.length} · ${trial.correctCount} doğru`);
      }
      if (update.done) {
        trialRef.current = null;
        showDwell(tile, 0);
        setTrialSummary({
          results: [...trial.results],
          correct: trial.correctCount,
          medianMs: median(trial.results.map((r) => r.timeMs)),
          rows: trialRowsRef.current,
        });
      }
    }
    // markTarget, setTrialInfo ve showDwell yalnızca ref'lere yazıyor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gaze = useWebcamGaze({
    enabled: true,
    sending: true,
    onSample,
    validate: true,
    screen,
    keySize: KEY_SIZE,
  });
  const { phase, status, stats, videoRef, view, hold, message, distanceCm } = gaze;
  // Kalibrasyondan önce ekran boyutu sorulur (henüz seçilmediyse ya da "Değiştir"e basıldıysa).
  const askScreen = phase === 'needs_calibration' && (screenInches === null || editingScreen);

  // Canlıya her dönüşte (kalibrasyon ya da Boşluk sonrası) süzgeç ve vurgu
  // sıfırlanır; hücreler kalibrasyon sırasında DOM'dan kalkar.
  useEffect(() => {
    if (phase !== 'live') return;
    filterRef.current.x.reset();
    filterRef.current.y.reset();
    ghostFilterRef.current.x.reset();
    ghostFilterRef.current.y.reset();
    activeTileRef.current = -1;
    // Süren denemenin hedefi ve yazısı yeniden çizilir.
    const trial = trialRef.current;
    if (trial && !trial.done) {
      markTarget(trial.target);
      setTrialInfo(`Deneme ${trial.trialNumber}/${trial.targets.length} · ${trial.correctCount} doğru`);
    }
    // markTarget ve setTrialInfo yalnızca ref'lere yazıyor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // İmleç durduğunda (kırpış, yüz yok, baş uzakta, pencere değişti) soluklaşır;
  // nedeni GazeHoldBanner yazar.
  useEffect(() => {
    if (cursorRef.current && hold) cursorRef.current.style.opacity = '0.25';
  }, [hold]);

  const { calibrate, recenter, cancel } = gaze;
  const collecting = phase === 'calibrating' || phase === 'recentering';
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && collecting) {
        cancel();
        return;
      }
      if (phase !== 'live') return;
      if (event.code === 'Space') {
        event.preventDefault();
        recenter();
      } else if (event.key.toLowerCase() === 'k') {
        trialRef.current = null;
        setTrialSummary(null);
        calibrate();
      } else if (event.key.toLowerCase() === 'd') {
        startTrial();
      } else if (event.key.toLowerCase() === 'e') {
        ghostOnRef.current = !ghostOnRef.current;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // startTrial yalnızca ref'lere ve setTrialSummary'ye yazıyor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, collecting, calibrate, recenter, cancel]);

  const setup = phase === 'needs_calibration' || phase === 'off';
  const posing = Boolean(view?.pose);

  return (
    <div style={{ padding: 24, color: 'var(--text)', maxWidth: 720, margin: '0 auto' }}>
      <video
        ref={videoRef}
        muted
        playsInline
        style={
          posing
            ? {
                // Ortak ekrandaki poz yazısı ve çubuğu %35'te; önizleme altında.
                position: 'fixed',
                top: '58%',
                left: '50%',
                width: 360,
                height: 202,
                transform: 'translateX(-50%) scaleX(-1)',
                borderRadius: 12,
                background: '#000',
                objectFit: 'cover',
                zIndex: 21,
              }
            : !setup
              ? { position: 'fixed', width: 1, height: 1, opacity: 0 }
              : { width: 320, borderRadius: 10, transform: 'scaleX(-1)', background: '#000' }
        }
      />

      {distanceCm !== null && (
        <p
          style={{
            position: 'fixed',
            top: 8,
            right: 12,
            margin: 0,
            fontSize: 14,
            color: 'var(--text-dim)',
            zIndex: 30,
          }}
          title="Kaba tahmin (±%15-20): tipik webcam görüş açısı + ortalama yüz genişliği varsayımı. Mutlak doğru değil, ama denemeler arasında mesafeyi sabit tutmak için kullanılabilir."
        >
          Tahmini mesafe: ~{Math.round(distanceCm)} cm
        </p>
      )}

      {setup && (
        <>
          <h1>Nereye bakıyorum?</h1>
          <p>
            Yaklaşık 90 saniye sürer. Önce başın sabitken dokuz noktaya, sonra ekrandaki yazının
            istediği gibi başını hafifçe çevirip beşer noktaya bakacaksın. Sonra modele girmeyen
            altı noktada hata ölçülür (derece olarak). Sonra imleç baktığın yeri gösterecek.
            Düzen: {COLUMNS}×{ROWS} · Alan: {AREA_LABEL} (değiştirmek için adrese{' '}
            <code>&amp;izgara=3x2</code> ve/ya <code>&amp;alan=uygulama</code> ekle).
          </p>
          <p>
            Durum:{' '}
            {status.state === 'running'
              ? `hazır (${status.delegate}, ${gaze.videoSize ? `${gaze.videoSize.width}×${gaze.videoSize.height}` : '…'}, ${stats ? stats.fps.toFixed(0) : '…'} fps, yüz %${stats ? Math.round(stats.faceRatio * 100) : '…'})`
              : status.state === 'error'
                ? status.message
                : 'yükleniyor…'}
          </p>
          {message && <p style={{ color: 'var(--warn)' }}>{message}</p>}
          <button type="button" disabled={status.state !== 'running'} onClick={calibrate}>
            Kalibrasyonu başlat
          </button>
        </>
      )}

      {/* Kalibrasyon, doğrulama ve Boşluk ile ortalama: ana uygulamayla aynı ekran. */}
      {!setup && phase !== 'live' && (
        <CalibrationScreen
          gaze={gaze}
          screen={screen}
          onChangeScreen={() => setEditingScreen(true)}
          onDownload={() =>
            download(`kalibrasyon-${Date.now()}.json`, {
              video: gaze.videoSize,
              fps: stats?.fps ?? null,
              window: { width: window.innerWidth, height: window.innerHeight },
              screen,
              check: gaze.check,
              rows: gaze.dumpRows(),
            })
          }
        />
      )}
      {askScreen && (
        <ScreenSizeDialog
          initial={screenInches}
          onConfirm={confirmScreen}
          onCancel={screenInches !== null ? () => setEditingScreen(false) : undefined}
        />
      )}

      {phase === 'live' && (
        <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', overflow: 'hidden' }}>
          <div
            style={{
              position: 'absolute',
              left: `${AREA.x * 100}%`,
              top: `${AREA.y * 100}%`,
              width: `${AREA.width * 100}%`,
              height: `${AREA.height * 100}%`,
              display: 'grid',
              gridTemplateColumns: `repeat(${COLUMNS}, 1fr)`,
              gridTemplateRows: `repeat(${ROWS}, 1fr)`,
            }}
          >
            {Array.from({ length: COLUMNS * ROWS }, (_, index) => (
              <div
                key={index}
                ref={(element) => {
                  tilesRef.current[index] = element;
                }}
                style={{
                  border: '1px solid var(--surface-hover)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 40,
                  color: 'var(--text-dim)',
                }}
              >
                {index + 1}
              </div>
            ))}
          </div>
          <div
            ref={ghostRef}
            style={{
              position: 'absolute',
              left: -16,
              top: -16,
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: '3px dashed var(--text-dim)',
              boxSizing: 'border-box',
              opacity: 0,
              pointerEvents: 'none',
            }}
          />
          <div
            ref={cursorRef}
            style={{
              position: 'absolute',
              left: -16,
              top: -16,
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: 'var(--warn)',
              border: '3px solid #fff',
              boxSizing: 'border-box',
              pointerEvents: 'none',
            }}
          />
          <div
            ref={dwellBarRef}
            style={{
              position: 'absolute',
              height: 10,
              marginTop: -10,
              width: 0,
              background: 'var(--accent)',
              pointerEvents: 'none',
            }}
          />
          <p
            ref={trialInfoRef}
            style={{
              position: 'absolute',
              top: 16,
              left: 16,
              margin: 0,
              fontSize: 24,
              color: 'var(--text)',
            }}
          />
          {trialSummary && (
            <div
              style={{
                position: 'absolute',
                top: '30%',
                left: '50%',
                transform: 'translateX(-50%)',
                background: 'var(--surface)',
                borderRadius: 16,
                padding: 24,
                textAlign: 'center',
                fontSize: 24,
              }}
            >
              <p style={{ fontSize: 40, margin: '0 0 8px' }}>
                {trialSummary.correct}/{trialSummary.results.length} doğru
              </p>
              <p style={{ margin: '0 0 4px', color: 'var(--text-dim)' }}>
                {COLUMNS}×{ROWS} · {AREA_LABEL}
              </p>
              <p style={{ margin: '0 0 16px', color: 'var(--text-dim)' }}>
                Ölçüt: en az 8 · medyan seçim süresi{' '}
                {(trialSummary.medianMs / 1000).toFixed(1).replace('.', ',')} sn
              </p>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  justifyContent: 'center',
                  margin: '0 0 16px',
                  fontSize: 16,
                }}
              >
                {tileBreakdown(trialSummary.results).map(({ tile, attempts, correct }) => (
                  <span
                    key={tile}
                    style={{
                      padding: '2px 10px',
                      borderRadius: 8,
                      background: 'var(--surface-hover)',
                      color: correct === attempts ? 'var(--text-dim)' : 'var(--warn)',
                    }}
                  >
                    {tile + 1}: {correct}/{attempts}
                  </span>
                ))}
              </div>
              <button type="button" onClick={() => downloadTrial(trialSummary)}>
                Sonucu indir
              </button>{' '}
              <button
                type="button"
                onClick={() => {
                  setTrialSummary(null);
                  cancelTrial();
                }}
              >
                Kapat
              </button>
            </div>
          )}
          <GazeHoldBanner gaze={gaze} />
          <p
            style={{
              position: 'absolute',
              bottom: 8,
              width: '100%',
              textAlign: 'center',
              color: 'var(--text-dim)',
              margin: 0,
            }}
          >
            D: 10 dwell denemesi · Boşluk: başın oynadıysa düzelt (iki noktaya bak) · K: yeniden
            kalibre et · E: eski ölçümün imleci · Esc: tam ekrandan çık
          </p>
        </div>
      )}
    </div>
  );
}
