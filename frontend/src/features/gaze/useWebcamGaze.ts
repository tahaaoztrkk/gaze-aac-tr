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
  FINE_TUNE_POINTS,
  HEAD_POSES,
  HEAD_POSE_POINTS,
  MIN_CONFIDENCE,
  POSE_AXIS,
  PoseWatcher,
  RECENTER_POINTS,
  resolveRequireSign,
  VALIDATION_POINTS,
  median,
  postureWarning,
  thresholdDeg,
  validationError,
  type HeadShift,
  type HoldReason,
  type Point,
  type Posture,
  type PostureWarning,
  type RecenterReport,
  type ScreenGeometry,
  type ValidationResult,
} from './browserGaze';
import { dumpRow, frameNumbers, type DumpRow, type DumpStage, type FrameNumbers } from './calibrationDump';
import type { VideoSize } from './camera';
import { estimateDistanceCm } from './distance';
import { LEGACY_SPEC, Median5, PITCH, YAW, irisFeatures, type GazeSample } from './gazeLinear';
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
/** Son baş pozundan sonra başın düzelmesi için en az / en çok bekleme. */
const HEAD_SETTLE_MS = 3000;
const HEAD_SETTLE_MAX_MS = 8000;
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

/**
 * 10 Kasım ölçümlerinde en düşük hata 1280x720'de çıktı. Kamera doğrudan bu
 * boyutta açılır: önceden 640x480 açılıp `applyConstraints` ile büyütülmesi
 * isteniyordu, tarayıcı bunu sessizce uygulamayabiliyordu (22 Aralık: kurulum
 * önizlemesi 4:3 kalıyordu). Gerçek boyut `videoSize` ile ekrana yazılır.
 */
export const CAMERA_SIZE: VideoSize = { width: 1280, height: 720 };

/**
 * Teşhis: kalibrasyon sonundaki otomatik ortalama işe yaradı mı?
 * Yalnızca sonuç ekranında gösterilir, tahmini ve kararı etkilemez.
 */
export interface RecenterDiagnostic {
  report: RecenterReport;
  /** Doğrulama hatası, ortalama hiç yapılmasaydı (derece). */
  withoutDeg: number | null;
  /** Doğrulama hatası, ortalama uygulansaydı (reddedilmiş olsa bile). */
  withDeg: number | null;
  /** Başın ilk 9 noktaya göre farkı: ortalama sırasında ve doğrulamada. */
  headAtRecenter: HeadShift | null;
  headAtValidation: HeadShift | null;
}

/** Kalibrasyon sonundaki 5 noktalı ince ayarın teşhisi. */
export interface FineTuneDiagnostic {
  /** Yeterli geçerli nokta yoksa `false`: düzeltme yapılmadı. */
  applied: boolean;
  /** Uygulanan kaydırma, ekranın oranı olarak (artı: sağa / aşağı). */
  shiftX: number;
  shiftY: number;
  /** Aynı doğrulama kareleri, ince ayar yapılmasaydı (derece). */
  withoutDeg: number | null;
}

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
  /** Otomatik ortalamanın teşhisi; otomatik adım kapalıyken `null`. */
  recenter: RecenterDiagnostic | null;
  /** Başın ilk 9 noktaya göre farkı, doğrulama sırasında (teşhis). */
  headAtValidation: HeadShift | null;
  fineTune: FineTuneDiagnostic;
  /** Eski modelin aynı karelerdeki hatası, ince ayarlı (kıyas). */
  legacy: ValidationResult | null;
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
  /** Baş pozları bitti, başın düzelmesi bekleniyor. */
  settling: boolean;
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
  /** Oturuş ilk 9 noktadakinden saptıysa (yalnızca uyarı, tahmini durdurmaz). */
  posture: PostureWarning | null;
  /** Son kalibrasyon başarısızsa nedeni. */
  message: string | null;
  sampleCount: number | null;
  /** Son doğrulama; `validated` aşamasında ekranda, sonra bilgi olarak durur. */
  check: CalibrationCheck | null;
  /** Kameradan kaba, yaklaşık mesafe tahmini (teşhis; distance.ts, ±%15-20). */
  distanceCm: number | null;
  /** Kameranın gerçekten verdiği görüntü boyutu; ilk kareye kadar `null`. */
  videoSize: VideoSize | null;
  /** Son kalibrasyonun ham satırları (teşhis; bkz. calibrationDump.ts). */
  dumpRows: () => readonly DumpRow[];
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
  /** Eski (kapağa bağlı) modelin tahmini, 0–1; yalnızca `?bakis` kıyası için. */
  legacy: Point | null;
  /** Karenin teşhis sayıları; yalnızca çağrılırsa hesaplanır (`?bakis` D kaydı). */
  numbers: () => FrameNumbers | null;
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
    FINE_TUNE_POINTS.length +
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
  const [videoSize, setVideoSize] = useState<VideoSize | null>(null);
  const dumpRef = useRef<DumpRow[]>([]);
  const distanceUpdateRef = useRef(0);
  const [posture, setPosture] = useState<PostureWarning | null>(null);
  const postureRef = useRef<PostureWarning | null>(null);
  /** İlk 9 noktadaki oturuş; uyarılar buna göre. */
  const referenceRef = useRef<Posture | null>(null);
  const gridScalesRef = useRef<number[]>([]);
  /** Baş düz olmalı mı (ince ayar ve doğrulama sırasında). */
  const checkHeadRef = useRef(false);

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
  /** Aynı örneklerden kurulan eski model: tahmine girmez, yalnızca kıyas. */
  const legacyRef = useRef<BrowserGazeModel | null>(null);
  const liveRef = useRef(false);
  const busyRef = useRef(false);
  const runRef = useRef(0);
  const collectRef = useRef<{ target: Point; stage: DumpStage; samples: GazeSample[] } | null>(
    null,
  );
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
    const features = frame.landmarks ? irisFeatures(frame.landmarks, frame.videoWidth / frame.videoHeight) : null;
    setVideoSize((prev) =>
      prev?.width === frame.videoWidth && prev.height === frame.videoHeight
        ? prev
        : { width: frame.videoWidth, height: frame.videoHeight },
    );

    // Teşhis amaçlı, ~3 Hz'de güncellenir (her karede React durumu gerekmez).
    if (features && frame.t - distanceUpdateRef.current > 0.3) {
      distanceUpdateRef.current = frame.t;
      setDistanceCm(
        estimateDistanceCm(features.faceScale, frame.videoWidth / frame.videoHeight),
      );
      const reference = referenceRef.current;
      postureRef.current = reference
        ? postureWarning(
            {
              yaw: features.values[YAW] ?? 0,
              pitch: features.values[PITCH] ?? 0,
              faceScale: features.faceScale,
            },
            reference,
            checkHeadRef.current,
          )
        : null;
      setPosture(postureRef.current);
    }

    if (features && features.confidence >= MIN_CONFIDENCE) {
      const collect = collectRef.current;
      if (collect) {
        collect.samples.push({
          features: features.values,
          x: collect.target[0],
          y: collect.target[1],
        });
        if (collect.stage === 'grid') gridScalesRef.current.push(features.faceScale);
        if (frame.landmarks) {
          dumpRef.current.push(dumpRow(frame.landmarks, collect.stage, collect.target, frame.t));
        }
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
    const old = legacyRef.current?.project(features.values);
    const unit = (value: number) => Math.min(1, Math.max(0, value));
    onSampleRef.current({
      x,
      y,
      t: frame.t,
      confidence: features.confidence,
      rawX,
      rawY,
      legacy: old ? [unit(old[0]), unit(old[1])] : null,
      numbers: () => (frame.landmarks ? frameNumbers(frame.landmarks) : null),
    });
  }, []);

  const tracking = useFaceTracking({ enabled, onFrame, size: CAMERA_SIZE });
  const { status, videoRef, stats } = tracking;

  useEffect(() => {
    if (enabled) {
      setPhase((prev) => (prev === 'off' ? 'needs_calibration' : prev));
      return;
    }
    runRef.current += 1;
    liveRef.current = false;
    modelRef.current = null;
    legacyRef.current = null;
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
    stage: DumpStage,
  ): Promise<GazeSample[]> => {
    setView((prev) => ({
      ...(prev ?? emptyView()),
      point: target,
      collecting: false,
      pose: null,
      settling: false,
      step,
    }));
    await sleep(PREP_MS + DISCARD_MS);
    guard(run);
    const collect = { target, stage, samples: [] as GazeSample[] };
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
    checkHeadRef.current = false;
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
    legacyRef.current = null;
    collectRef.current = null;
    dumpRef.current = [];
    referenceRef.current = null;
    gridScalesRef.current = [];
    checkHeadRef.current = false;
    postureRef.current = null;
    setPosture(null);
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
        collected.push(...(await collectAt(run, target, step, 'grid')));
      }

      // Baş düzken ölçülen yaw/pitch, pozların kıyaslanacağı taban.
      const baseline = {
        yaw: median(collected.map((sample) => sample.features[YAW] ?? 0)),
        pitch: median(collected.map((sample) => sample.features[PITCH] ?? 0)),
      };
      referenceRef.current = { ...baseline, faceScale: median(gridScalesRef.current) };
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
          collected.push(...(await collectAt(run, target, step, pose)));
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
      const legacy = BrowserGazeModel.fit(collected, baseline, currentWindow(), LEGACY_SPEC);
      legacyRef.current = legacy;
      setSampleCount(model.sampleCount);

      // DENEME (23 Aralık): poz turlarından sonraki otomatik iki noktalı ortalama
      // (PR #44) kaldırıldı; 7 ölçümün 5'inde hatayı artırıyordu ya da
      // uygulansaydı artıracaktı. Boşluk ile elle ortalama (recenter) duruyor.
      // Yerine 5 noktalı, yalnızca kaydıran ince ayar geldi (model.fineTune).
      // Son poz turu "aşağı": önce başın düzelmesi beklenir (ekranda yazar).
      checkHeadRef.current = true;
      setView((prev) => ({ ...(prev ?? emptyView()), point: null, pose: null, settling: true }));
      const settleStart = performance.now();
      await sleep(HEAD_SETTLE_MS);
      guard(run);
      while (postureRef.current && performance.now() - settleStart < HEAD_SETTLE_MAX_MS) {
        await sleep(100);
        guard(run);
      }
      const tuneGroups: Array<{ target: Point; samples: GazeSample[] }> = [];
      for (const target of shuffled(FINE_TUNE_POINTS)) {
        step += 1;
        tuneGroups.push({ target, samples: await collectAt(run, target, step, 'finetune') });
      }
      const tuned = model.fineTune(tuneGroups);
      legacy?.fineTune(tuneGroups);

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
        groups.push({ target, samples: await collectAt(run, target, step, 'validate') });
      }
      busyRef.current = false;
      checkHeadRef.current = false;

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
        recenter: null,
        headAtValidation: model.headShift(groups.flatMap((g) => g.samples)),
        legacy: geo && legacy ? validationError(legacy, groups, geo) : null,
        fineTune: {
          applied: tuned !== null,
          shiftX: tuned ? tuned.applied.offsetX - tuned.previous.offsetX : 0,
          shiftY: tuned ? tuned.applied.offsetY - tuned.previous.offsetY : 0,
          withoutDeg:
            geo && tuned
              ? (validationError(model, groups, geo, tuned.previous)?.meanDeg ?? null)
              : null,
        },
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
        groups.push({ target, samples: await collectAt(run, target, step, 'recenter') });
      }
      busyRef.current = false;
      legacyRef.current?.recenter(groups);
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
    posture,
    message,
    sampleCount,
    check,
    distanceCm,
    videoSize,
    dumpRows: () => dumpRef.current,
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
    settling: false,
    step: 0,
    totalSteps: totalSteps(validate),
  };
}
