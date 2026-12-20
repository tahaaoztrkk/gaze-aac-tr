/**
 * Kamerayla bakış motoru: kamera + kalibrasyon akışı + canlı tahmin.
 *
 * TEK KAYNAK: `?bakis` (GazeLive.tsx), ana sayfa ve `?deney` (App.tsx) bu
 * hook'u ve browserGaze.ts'i kullanır. Kalibrasyon noktaları, baş pozları,
 * zamanlamalar, kırpış/baş denetimi, köşe düzeltmesi, Boşluk ile ortalama
 * burada ve browserGaze.ts'te bir kez yazılır; `?bakis`'te test edilen
 * değişiklik ana sayfaya ve `?deney`'e kendiliğinden geçer. Sayfalar yalnızca
 * çizer (ızgara, imleç, D denemesi, klavye).
 *
 * Kare başına bir kez çalışır (useFaceTracking). Canlıdayken tahmin edilen
 * nokta (5 karelik medyandan geçmiş) `onSample` ile dışarı verilir. App onu
 * mevcut `gaze` mesajıyla sunucuya yollar, One Euro ve dwell sunucuda (K1-a);
 * `?bakis` sunucusuz olduğu için One Euro'yu kendisi uygular.
 *
 * Doğrulama (modele girmeyen 6 nokta, derece hatası, θ) `validate` ile açılır:
 * ana uygulamada açık, `?bakis`'te kapalı (orada ölçüt D denemesi).
 *
 * Kırpışta, yüz yokken, baş kalibrasyon aralığının dışındayken ya da pencere
 * boyutu değişmişken hiçbir şey gönderilmez: imleç yerinde kalır, dwell
 * ilerlemez ve neden `hold` ile ekrana yazılır.
 *
 * KVKK: görüntü ve landmark'lar bu dosyadan dışarı çıkmaz; dışarı yalnızca
 * ekran koordinatı verilir.
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import {
  BrowserGazeModel,
  CALIBRATION_GRID,
  HEAD_POSES,
  HEAD_POSE_POINTS,
  MIN_CONFIDENCE,
  POSE_AXIS,
  PoseWatcher,
  RECENTER_POINTS,
  resolveRequireSign,
  VALIDATION_POINTS,
  median,
  thresholdDeg,
  validationError,
  type HoldReason,
  type Point,
  type ScreenGeometry,
  type ValidationResult,
} from './browserGaze';
import { estimateDistanceCm } from './distance';
import { Median5, PITCH, YAW, irisFeatures, type GazeSample } from './gazeLinear';
import {
  useFaceTracking,
  type FaceFrame,
  type TrackingStats,
  type TrackingStatus,
} from './useFaceTracking';

// Kalibrasyon zamanlamaları (?bakis ve ana uygulama ortak).
const PREP_MS = 600;
const DISCARD_MS = 300;
const HOLD_MS = 1200;
const START_DELAY_MS = 800;
const POSE_READ_DELAY_MS = 600;
const POSE_CONFIRM_TIMEOUT_MS = 8000;
const POSE_SETTLE_MS = 500;
/**
 * Baş pozu turları bitip otomatik recenter'a geçmeden önce bekleme (8 Aralık).
 * POSE_SETTLE_MS'ten uzun: kullanıcı son pozdan çıkıp iki noktaya bakmaya
 * hazırlanırken örnek toplama erken başlarsa (uçtaki poza hâlâ geçişteyken)
 * ölçülen düzeltme yanlış çıkıp tüm oturuma yayılabiliyor.
 */
const RECENTER_SETTLE_MS = 2000;
/** Bu kadar kare üst üste göz kapalıysa uyarı çıkar (~0,5 sn); tek kırpış sessizce atlanır. */
const CLOSED_WARNING_FRAMES = 15;

export type WebcamPhase =
  | 'off'
  | 'needs_calibration'
  | 'calibrating'
  | 'validating'
  | 'validated'
  | 'recentering'
  | 'live';

/**
 * Ön kayıt: doğrulama hatası θ'yı aşarsa en fazla 2 kez yeniden kalibre
 * edilir; üçüncüde de aşarsa katılımcı dışlanır. Karar deneyi yürütenindir,
 * arayüz yalnızca sayar ve gösterir.
 */
export const MAX_CALIBRATION_ATTEMPTS = 3;

/** Kalibrasyondan sonraki doğrulamanın sonucu (ekranda gösterilir). */
export interface CalibrationCheck {
  /** Ölçülemediyse `null` (bir doğrulama noktasında hiç geçerli kare yok). */
  result: ValidationResult | null;
  /** Ekran ölçüsü bilinmiyorsa `null`. */
  thetaDeg: number | null;
  keyShortCm: number | null;
  /** Hesapta kullanılan ekran genişliği, kaynağı ve (kullanıcı seçtiyse) inç değeri. */
  screenWidthCm: number | null;
  screenWidthSource: ScreenWidthSource | null;
  screenInches: number | null;
  /** Son kabulden beri kaçıncı kalibrasyon (1'den başlar). */
  attempt: number;
}

/** env: backend/.env SCREEN_WIDTH_CM (cetvelle) · user: kullanıcı inç olarak seçti. */
export type ScreenWidthSource = 'env' | 'user';

export interface ScreenSize {
  widthCm: number;
  widthSource: ScreenWidthSource;
  /** Kullanıcının seçtiği köşegen; `env` ise `null`. */
  inches: number | null;
  distanceCm: number;
}

/** Kalibrasyon ekranının çizeceği her şey. */
export interface CalibrationView {
  /** Bakılacak nokta (0–1); poz komutu sırasında `null`. */
  point: Point | null;
  /** Örnek toplanıyor mu (nokta yeşil). */
  collecting: boolean;
  /** Baş pozu komutu, ör. "sağa". */
  pose: string | null;
  poseProgress: number;
  poseWrongWay: boolean;
  poseReady: boolean;
  /** Bu pozda yön denetimi var mı (çiftin ilki/"lider" pozunda yoktur). */
  directionChecked: boolean;
  /** İlerleme: kaçıncı adım / toplam. */
  step: number;
  totalSteps: number;
}

export interface WebcamGaze {
  videoRef: RefObject<HTMLVideoElement>;
  status: TrackingStatus;
  /** fps ve yüz bulunma oranı (?bakis kurulum ekranında gösterilir). */
  stats: TrackingStats | null;
  phase: WebcamPhase;
  view: CalibrationView | null;
  hold: HoldReason | null;
  /** Son kalibrasyon başarısızsa nedeni. */
  message: string | null;
  sampleCount: number | null;
  /** Son doğrulama; `validated` aşamasında ekranda, sonra bilgi olarak durur. */
  check: CalibrationCheck | null;
  /** Kameradan kaba, yaklaşık mesafe tahmini (teşhis; distance.ts, ±%15-20). */
  distanceCm: number | null;
  calibrate: () => void;
  recenter: () => void;
  cancel: () => void;
  /** Doğrulama sonucunu kabul edip klavyeye geç. */
  accept: () => void;
}

export interface RawGazeSample {
  /** Ekran noktası (0–1): düzeltilmiş, kırpılmış, 5 karelik medyandan geçmiş. */
  x: number;
  y: number;
  t: number;
  confidence: number;
  /** Modelin düzeltmesiz ham tahmini (?bakis'teki teşhis satırı için). */
  rawX: number;
  rawY: number;
}

interface Options {
  /** Kamera açık mı. */
  enabled: boolean;
  /** Örnek gönderilsin mi (ör. bağlantı açıkken). */
  sending: boolean;
  onSample: (sample: RawGazeSample) => void;
  /** Ekranın fiziksel ölçüsü (.env ya da kullanıcı seçimi); yoksa hata dereceye çevrilemez. */
  screen?: ScreenSize | null;
  /** Bir tuşun normalize boyutu; θ bundan hesaplanır. */
  keySize?: { width: number; height: number } | null;
  /** Kalibrasyondan sonra doğrulama noktaları gösterilsin mi (varsayılan: evet). */
  validate?: boolean;
}

function totalSteps(validate: boolean): number {
  return (
    CALIBRATION_GRID.length +
    HEAD_POSES.length * (HEAD_POSE_POINTS.length + 1) +
    RECENTER_POINTS.length +
    (validate ? VALIDATION_POINTS.length : 0)
  );
}

class Cancelled extends Error {}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

function currentWindow() {
  return { width: window.innerWidth, height: window.innerHeight };
}

function geometry(screen: ScreenSize): ScreenGeometry {
  return {
    widthCm: screen.widthCm,
    distanceCm: screen.distanceCm,
    screenWidthPx: window.screen.width,
    windowWidthPx: window.innerWidth,
    windowHeightPx: window.innerHeight,
  };
}

export function useWebcamGaze({
  enabled,
  sending,
  onSample,
  screen = null,
  keySize = null,
  validate = true,
}: Options): WebcamGaze {
  const [phase, setPhase] = useState<WebcamPhase>(enabled ? 'needs_calibration' : 'off');
  const [view, setView] = useState<CalibrationView | null>(null);
  const [hold, setHold] = useState<HoldReason | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [sampleCount, setSampleCount] = useState<number | null>(null);
  const [check, setCheck] = useState<CalibrationCheck | null>(null);
  const [distanceCm, setDistanceCm] = useState<number | null>(null);
  const distanceUpdateRef = useRef(0);

  const onSampleRef = useRef(onSample);
  onSampleRef.current = onSample;
  const sendingRef = useRef(sending);
  sendingRef.current = sending;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const keySizeRef = useRef(keySize);
  keySizeRef.current = keySize;
  const validateRef = useRef(validate);
  validateRef.current = validate;
  const emptyView = (): CalibrationView => emptyViewFor(validateRef.current);
  /** Son kabulden beri yapılan kalibrasyon sayısı. */
  const attemptRef = useRef(0);

  const modelRef = useRef<BrowserGazeModel | null>(null);
  const liveRef = useRef(false);
  const busyRef = useRef(false);
  const runRef = useRef(0);
  const collectRef = useRef<{ target: Point; samples: GazeSample[] } | null>(null);
  const poseRef = useRef<PoseWatcher | null>(null);
  const holdRef = useRef<HoldReason | null>(null);
  const closedFramesRef = useRef(0);
  /**
   * ?bakis'teki sıra: kırpılmış tahmin → 5 karelik medyan → One Euro. Sunucudaki
   * GazeSmoother yalnızca One Euro yapıyor; medyan burada, sunucuya gitmeden
   * önce uygulanır. Medyan, filtreden kaçan tek kare sıçramalarını yutar; o
   * olmadan imleç ara ara komşu tuşa zıplayıp dwell'i bozuyordu.
   */
  const medianRef = useRef({ x: new Median5(), y: new Median5() });

  const setHoldOnce = (reason: HoldReason | null) => {
    if (holdRef.current === reason) return;
    holdRef.current = reason;
    setHold(reason);
  };

  // Her karede React durumu güncellenmez; yalnızca değişen şeyler (bekleme
  // nedeni, poz çubuğu) durum olur.
  const onFrame = useCallback((frame: FaceFrame) => {
    const features = frame.landmarks ? irisFeatures(frame.landmarks) : null;

    // Teşhis amaçlı, ~3 Hz'de güncellenir (her karede React durumu gerekmez).
    if (features && frame.t - distanceUpdateRef.current > 0.3) {
      distanceUpdateRef.current = frame.t;
      setDistanceCm(estimateDistanceCm(features.faceScale));
    }

    if (features && features.confidence >= MIN_CONFIDENCE) {
      const collect = collectRef.current;
      if (collect) {
        collect.samples.push({
          features: features.values,
          x: collect.target[0],
          y: collect.target[1],
        });
      }
      const pose = poseRef.current;
      if (pose) {
        const update = pose.update(features.values);
        setView((prev) => {
          if (!prev) return prev;
          const progress = Math.round(update.progress * 20) / 20;
          if (
            prev.poseProgress === progress &&
            prev.poseWrongWay === update.wrongWay &&
            prev.poseReady === update.ready
          ) {
            return prev;
          }
          return {
            ...prev,
            poseProgress: progress,
            poseWrongWay: update.wrongWay,
            poseReady: update.ready,
          };
        });
      }
    }

    const model = modelRef.current;
    if (!model || !liveRef.current) return;

    const estimate = model.estimate(features?.values ?? null, currentWindow());
    if (estimate.kind === 'hold') {
      if (estimate.reason === 'blink') {
        closedFramesRef.current += 1;
        if (closedFramesRef.current >= CLOSED_WARNING_FRAMES) setHoldOnce('blink');
      } else {
        closedFramesRef.current = 0;
        setHoldOnce(estimate.reason);
      }
      return;
    }
    closedFramesRef.current = 0;
    setHoldOnce(null);
    const x = medianRef.current.x.apply(estimate.x);
    const y = medianRef.current.y.apply(estimate.y);
    if (!sendingRef.current || !features) return;
    const [rawX, rawY] = model.raw(features.values);
    onSampleRef.current({
      x,
      y,
      t: frame.t,
      confidence: features.confidence,
      rawX,
      rawY,
    });
  }, []);

  const tracking = useFaceTracking({ enabled, onFrame });
  const { status, videoRef, stats } = tracking;

  // 10 Kasım ölçümlerinde en düşük hata 1280x720'de çıktı (GazeLive ile aynı).
  useEffect(() => {
    if (status.state !== 'running') return;
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream
      ?.getVideoTracks()[0]
      ?.applyConstraints({ width: { ideal: 1280 }, height: { ideal: 720 } })
      .catch((error: unknown) => console.warn('Çözünürlük değiştirilemedi', error));
  }, [status.state, videoRef]);

  useEffect(() => {
    if (enabled) {
      setPhase((prev) => (prev === 'off' ? 'needs_calibration' : prev));
      return;
    }
    runRef.current += 1;
    liveRef.current = false;
    modelRef.current = null;
    collectRef.current = null;
    poseRef.current = null;
    busyRef.current = false;
    setView(null);
    setHoldOnce(null);
    setPhase('off');
  }, [enabled]);

  /** İptal edildiyse (yeni kalibrasyon, Esc, kamera kapandı) akışı keser. */
  const guard = (run: number) => {
    if (runRef.current !== run) throw new Cancelled();
  };

  const collectAt = async (
    run: number,
    target: Point,
    step: number,
  ): Promise<GazeSample[]> => {
    setView((prev) => ({
      ...(prev ?? emptyView()),
      point: target,
      collecting: false,
      pose: null,
      step,
    }));
    await sleep(PREP_MS + DISCARD_MS);
    guard(run);
    const collect = { target, samples: [] as GazeSample[] };
    collectRef.current = collect;
    setView((prev) => (prev ? { ...prev, collecting: true } : prev));
    await sleep(HOLD_MS);
    collectRef.current = null;
    guard(run);
    return collect.samples;
  };

  /** Zaman aşımına uğrarsa `false` döner; çağıran bunu kontrol etmeden ilerlememeli. */
  const waitForPose = async (run: number): Promise<boolean> => {
    const started = performance.now();
    while (!poseRef.current?.ready && performance.now() - started < POSE_CONFIRM_TIMEOUT_MS) {
      await sleep(50);
      guard(run);
    }
    return poseRef.current?.ready ?? false;
  };

  const goLive = () => {
    closedFramesRef.current = 0;
    medianRef.current.x.reset();
    medianRef.current.y.reset();
    setHoldOnce(null);
    setView(null);
    liveRef.current = true;
    setPhase('live');
  };

  const calibrate = useCallback(() => {
    if (status.state !== 'running') return;
    runRef.current += 1;
    const run = runRef.current;
    attemptRef.current += 1;
    const attempt = attemptRef.current;
    busyRef.current = true;
    liveRef.current = false;
    modelRef.current = null;
    collectRef.current = null;
    poseRef.current = null;
    setCheck(null);
    setMessage(null);
    setHoldOnce(null);
    setPhase('calibrating');
    setView(emptyView());

    const flow = async () => {
      // Kalibrasyon ve klavye aynı pencere boyutunda olmalı (K4d).
      await document.documentElement.requestFullscreen().catch(() => undefined);
      await sleep(START_DELAY_MS);
      guard(run);

      let step = 0;
      const collected: GazeSample[] = [];
      for (const target of shuffled(CALIBRATION_GRID)) {
        step += 1;
        collected.push(...(await collectAt(run, target, step)));
      }

      // Baş düzken ölçülen yaw/pitch, pozların kıyaslanacağı taban.
      const baseline = {
        yaw: median(collected.map((sample) => sample.features[YAW] ?? 0)),
        pitch: median(collected.map((sample) => sample.features[PITCH] ?? 0)),
      };
      const signs: { yaw: number | null; pitch: number | null } = { yaw: null, pitch: null };

      for (const pose of HEAD_POSES) {
        step += 1;
        const axis = POSE_AXIS[pose];
        const leader = pose === 'sağa' || pose === 'yukarı';
        const recorded = signs[axis];
        const requireSign = resolveRequireSign(leader, recorded);
        setView((prev) => ({
          ...(prev ?? emptyView()),
          point: null,
          collecting: false,
          pose,
          poseProgress: 0,
          poseWrongWay: false,
          poseReady: false,
          directionChecked: requireSign !== null,
          step,
        }));
        await sleep(POSE_READ_DELAY_MS);
        guard(run);
        const watcher = new PoseWatcher(axis, baseline[axis], requireSign);
        poseRef.current = watcher;
        const confirmed = await waitForPose(run);
        poseRef.current = null;
        if (!confirmed) {
          // Sessizce ilerlemek, onaylanmamış bir pozu onaylanmış gibi modele
          // sokar (eski davranış). Deneme burada durur; kullanıcı yeniden
          // başlar (model===null ile aynı desen).
          busyRef.current = false;
          setView(null);
          setMessage(`Baş pozu onaylanamadı (${pose}): kameraya yakın durup yeniden deneyin.`);
          setPhase('needs_calibration');
          return;
        }
        if (leader) signs[axis] = watcher.sign || null;
        await sleep(POSE_SETTLE_MS);
        guard(run);
        for (const target of shuffled(HEAD_POSE_POINTS)) {
          step += 1;
          collected.push(...(await collectAt(run, target, step)));
        }
      }

      const model = BrowserGazeModel.fit(collected, baseline, currentWindow());
      if (!model) {
        busyRef.current = false;
        setView(null);
        setMessage('Yeterli örnek toplanamadı. Yüzün kamerada görünüyor mu?');
        setPhase('needs_calibration');
        return;
      }
      modelRef.current = model;
      setSampleCount(model.sampleCount);

      // Son baş pozu turundan sonra baş düz pozisyona tam dönmemiş olabilir
      // (PR #44); recenter() ile aynı iki noktalı ölçüm+düzeltme burada bir
      // kez daha, otomatik uygulanır — kullanıcının o anki gerçek pozuna göre
      // (başı hassas bir "sıfır"a döndürmesi şart değil, bkz. recenter() tanımı).
      // 8 Aralık: bu adım `phase` 'calibrating' kalınca ekranda "Kalibrasyon"
      // yazmaya devam ediyordu, kullanıcı bunun ayrı bir ölçüm olduğunu fark
      // etmiyordu (eski GazeLive.tsx'teki açıklayıcı `setPrompt` burada
      // kayboldu). Artık CalibrationScreen Boşluk'taki gibi "Ortalama" yazar.
      // Son poz turu "aşağı" (HEAD_POSES sırası) olduğu için baş o turdan
      // çıkar çıkmaz hâlâ aşağı eğikken recenter başlıyordu; recenter
      // noktalarının biri (0.15, 0.15) üst-sol köşeye yakın, yani göz hem
      // yukarı dönüyor hem baş aşağı eğik kalıyor — göz kapağı açıklığının en
      // zorlandığı kombinasyon (dikey titreme notuyla aynı kusur). Baş
      // aralığa girsin diye POSE_SETTLE_MS kadar bekleyip başını rahatlatması
      // için ayrı bir uyarı gösteriyoruz.
      setPhase('recentering');
      setView((prev) => ({ ...(prev ?? emptyView()), point: null, pose: null }));
      await sleep(RECENTER_SETTLE_MS);
      guard(run);
      const recenterGroups: Array<{ target: Point; samples: GazeSample[] }> = [];
      for (const target of RECENTER_POINTS) {
        step += 1;
        recenterGroups.push({ target, samples: await collectAt(run, target, step) });
      }
      if (!model.recenter(recenterGroups)) {
        setMessage('Ortalama için yeterli örnek yok; önceki düzeltme korunuyor.');
      }

      // ?bakis: doğrulama yok, doğrudan canlıya (ölçüt orada D denemesi).
      if (!validateRef.current) {
        busyRef.current = false;
        attemptRef.current = 0;
        goLive();
        return;
      }

      // Doğrulama: bu noktalar modele girmez, yalnızca hatayı ölçer.
      setPhase('validating');
      const groups: Array<{ target: Point; samples: GazeSample[] }> = [];
      for (const target of shuffled(VALIDATION_POINTS)) {
        step += 1;
        groups.push({ target, samples: await collectAt(run, target, step) });
      }
      busyRef.current = false;

      const known = screenRef.current;
      const geo = known ? geometry(known) : null;
      const key = keySizeRef.current;
      const theta = geo && key ? thresholdDeg(key.width, key.height, geo) : null;
      setCheck({
        result: geo ? validationError(model, groups, geo) : null,
        thetaDeg: theta?.thetaDeg ?? null,
        keyShortCm: theta?.keyShortCm ?? null,
        screenWidthCm: known?.widthCm ?? null,
        screenWidthSource: known?.widthSource ?? null,
        screenInches: known?.inches ?? null,
        attempt,
      });
      setView(null);
      setPhase('validated');
    };

    flow().catch((error: unknown) => {
      if (error instanceof Cancelled) return;
      console.error('Kalibrasyon başarısız', error);
      busyRef.current = false;
      setView(null);
      setMessage('Kalibrasyon yarıda kaldı.');
      setPhase('needs_calibration');
    });
    // collectAt/waitForPose/goLive yalnızca ref ve setState kullanıyor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.state]);

  const recenter = useCallback(() => {
    const model = modelRef.current;
    if (!model || busyRef.current) return;
    runRef.current += 1;
    const run = runRef.current;
    busyRef.current = true;
    liveRef.current = false;
    setPhase('recentering');
    setView({ ...emptyView(), totalSteps: RECENTER_POINTS.length });

    const flow = async () => {
      const groups: Array<{ target: Point; samples: GazeSample[] }> = [];
      let step = 0;
      for (const target of RECENTER_POINTS) {
        step += 1;
        groups.push({ target, samples: await collectAt(run, target, step) });
      }
      busyRef.current = false;
      if (!model.recenter(groups)) {
        setMessage('Ortalama için yeterli örnek yok; önceki düzeltme korunuyor.');
      }
      goLive();
    };

    flow().catch((error: unknown) => {
      if (error instanceof Cancelled) return;
      busyRef.current = false;
      goLive();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Doğrulama sonucunu kabul eder; sonraki kalibrasyon sayacı baştan başlar. */
  const accept = useCallback(() => {
    if (!modelRef.current) return;
    attemptRef.current = 0;
    goLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Süren kalibrasyonu ya da ortalamayı bırakır. */
  const cancel = useCallback(() => {
    runRef.current += 1;
    collectRef.current = null;
    poseRef.current = null;
    busyRef.current = false;
    if (modelRef.current) {
      goLive();
    } else {
      setView(null);
      setPhase('needs_calibration');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    videoRef,
    status,
    stats,
    // Kamera açıldığı render'da <video> da çizilmeli: useFaceTracking'in
    // efekti aynı commit'te videoRef'e bakar, yoksa kamera hiç başlamaz.
    phase: enabled ? (phase === 'off' ? 'needs_calibration' : phase) : 'off',
    view,
    hold,
    message,
    sampleCount,
    check,
    distanceCm,
    calibrate,
    recenter,
    cancel,
    accept,
  };
}

function emptyViewFor(validate: boolean): CalibrationView {
  return {
    point: null,
    collecting: false,
    pose: null,
    poseProgress: 0,
    poseWrongWay: false,
    poseReady: false,
    directionChecked: true,
    step: 0,
    totalSteps: totalSteps(validate),
  };
}
