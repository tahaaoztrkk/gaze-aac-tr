import { describe, expect, it } from 'vitest';

import {
  BrowserGazeModel,
  CALIBRATION_GRID,
  FINE_TUNE_POINTS,
  HEAD_POSE_POINTS,
  PoseWatcher,
  RECENTER_POINTS,
  VALIDATION_POINTS,
  fitAxis,
  postureWarning,
  resolveRequireSign,
  sameWindow,
  thresholdDeg,
  validationError,
  type Point,
  type ScreenGeometry,
} from './browserGaze';
import { LEGACY_SPEC, PITCH, YAW, type GazeSample } from './gazeLinear';

const WINDOW = { width: 1920, height: 1080 };
const BASELINE = { yaw: 0, pitch: 0 };

/** Tekrarlanabilir küçük gürültü. */
function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296 - 0.5;
  };
}

/**
 * irisFeatures çıktısına benzeyen sentetik 10 öznitelik: iris konumu bakılan
 * noktayla doğrusal, açıklık sabit, baş pozu küçük gürültü, sonda iki çarpım terimi.
 */
function features(
  [x, y]: Point,
  rand: () => number,
  { shift = 0, shiftY = 0, open = 0.3, yaw = 0, pitch = 0 } = {},
): number[] {
  const lx = 0.4 + 0.2 * x + shift + rand() * 0.002;
  const ly = 0.4 + 0.2 * y + shiftY + rand() * 0.002;
  const rx = 0.42 + 0.2 * x + shift + rand() * 0.002;
  const ry = 0.41 + 0.2 * y + shiftY + rand() * 0.002;
  return [
    lx,
    ly,
    rx,
    ry,
    open,
    open,
    yaw + rand() * 0.02,
    pitch + rand() * 0.02,
    lx * ly,
    rx * ry,
    // Köşeye göre iris (sol x, y, sağ x, y); burada aynı sinyaller yeter.
    lx,
    ly,
    rx,
    ry,
  ];
}

function calibrationSamples(rand: () => number): GazeSample[] {
  const targets = [...CALIBRATION_GRID, ...HEAD_POSE_POINTS, ...HEAD_POSE_POINTS];
  return targets.flatMap((target) =>
    Array.from({ length: 10 }, () => ({
      features: features(target, rand),
      x: target[0],
      y: target[1],
    })),
  );
}

function fitted(seed = 1): BrowserGazeModel {
  const model = BrowserGazeModel.fit(calibrationSamples(noise(seed)), BASELINE, WINDOW);
  if (!model) throw new Error('model kurulamadı');
  return model;
}

describe('fitAxis', () => {
  it('iki noktadan kazanç ve kaymayı çözüyor', () => {
    const { gain, offset } = fitAxis([
      { raw: 0.2, trueVal: 0.1 },
      { raw: 0.6, trueVal: 0.9 },
    ]);
    expect(gain).toBeCloseTo(2);
    expect(offset).toBeCloseTo(-0.3);
  });

  it('raw hiç değişmiyorsa kazancı 1 sayar, kayma noktaların ortalamasından gelir', () => {
    expect(
      fitAxis([
        { raw: 0.5, trueVal: 0.4 },
        { raw: 0.5, trueVal: 0.9 },
      ]),
    ).toEqual({ gain: 1, offset: expect.closeTo(0.15) });
  });

  it('simetrik 3 noktada kazanç yalnızca uçlara bağlı kalır, kayma üçünü de kullanır', () => {
    // Uçlar (0,1 / 0,9) birebir, orta nokta (0,5) hafif sapmış (0,52).
    // Kazanç yalnızca uçlardan (regresyon matematiğinin doğal sonucu:
    // simetrik hedeflerde ortanın kazanca etkisi sıfırdır), ama kayma
    // ortadaki sapmayı da hesaba katar — iki uçla tek başına 0 çıkardı.
    const { gain, offset } = fitAxis([
      { raw: 0.1, trueVal: 0.1 },
      { raw: 0.52, trueVal: 0.5 },
      { raw: 0.9, trueVal: 0.9 },
    ]);
    expect(gain).toBeCloseTo(1);
    expect(offset).toBeCloseTo(-0.00667, 4);
    expect(offset).not.toBeCloseTo(0, 2);
  });
});

describe('BrowserGazeModel', () => {
  it('az örnekle model kurmuyor', () => {
    const rand = noise(2);
    const few = calibrationSamples(rand).slice(0, 5);
    expect(BrowserGazeModel.fit(few, BASELINE, WINDOW)).toBeNull();
  });

  it('kalibrasyondan sonra bakılan noktayı buluyor', () => {
    const model = fitted();
    const rand = noise(3);
    for (const target of [[0.5, 0.5], [0.2, 0.8], [0.85, 0.15]] as Point[]) {
      const estimate = model.estimate(features(target, rand), WINDOW);
      expect(estimate.kind).toBe('point');
      if (estimate.kind !== 'point') continue;
      expect(estimate.x).toBeCloseTo(target[0], 1);
      expect(estimate.y).toBeCloseTo(target[1], 1);
    }
  });

  it('ekran dışı tahmini 0–1 aralığına kırpıyor', () => {
    const estimate = fitted().estimate(features([1.4, -0.3], noise(4)), WINDOW);
    expect(estimate).toEqual({ kind: 'point', x: 1, y: 0 });
  });

  it('yüz yoksa, gözler kapalıysa, baş uzaktaysa ya da pencere değiştiyse duruyor', () => {
    const model = fitted();
    const rand = noise(5);
    expect(model.estimate(null, WINDOW)).toEqual({ kind: 'hold', reason: 'no_face' });
    expect(model.estimate(features([0.5, 0.5], rand, { open: 0.05 }), WINDOW)).toEqual({
      kind: 'hold',
      reason: 'blink',
    });

    const head = fitted(6);
    expect(head.estimate(features([0.5, 0.5], rand, { yaw: 0.3 }), WINDOW)).toEqual({
      kind: 'hold',
      reason: 'head',
    });

    const win = fitted(7);
    expect(win.estimate(features([0.5, 0.5], rand), { width: 1280, height: 720 })).toEqual({
      kind: 'hold',
      reason: 'window',
    });
  });

  it('kırpıştan sonra göz açılırken gelen birkaç kareyi de atlıyor', () => {
    const model = fitted(8);
    const rand = noise(9);
    model.estimate(features([0.5, 0.5], rand, { open: 0.05 }), WINDOW);
    const next = model.estimate(features([0.5, 0.5], rand), WINDOW);
    expect(next).toEqual({ kind: 'hold', reason: 'blink' });
  });

  it('ortalama, kalibrasyondan sonraki kaymayı düzeltiyor', () => {
    const model = fitted(10);
    const rand = noise(11);
    const shift = 0.04; // iris ölçeğinde: ekranda ~0,2 kayma
    const before = model.estimate(features([0.5, 0.5], rand, { shift }), WINDOW);
    expect(before.kind === 'point' && Math.abs(before.x - 0.5) > 0.1).toBe(true);

    const groups = RECENTER_POINTS.map((target) => ({
      target,
      samples: Array.from({ length: 10 }, () => ({
        features: features(target, rand, { shift }),
        x: target[0],
        y: target[1],
      })),
    }));
    expect(model.recenter(groups)).toBe(true);

    const after = model.estimate(features([0.5, 0.5], rand, { shift }), WINDOW);
    expect(after.kind).toBe('point');
    if (after.kind === 'point') expect(after.x).toBeCloseTo(0.5, 1);
  });

  it('ortalama, izin verilen baş aralığını ölçülen kayma kadar taşıyor', () => {
    const model = fitted(12);
    const rand = noise(13);
    const moved = { yaw: 0.2 };
    expect(model.estimate(features([0.5, 0.5], rand, moved), WINDOW).kind).toBe('hold');

    const groups = RECENTER_POINTS.map((target) => ({
      target,
      samples: Array.from({ length: 10 }, () => ({
        features: features(target, rand, moved),
        x: target[0],
        y: target[1],
      })),
    }));
    model.recenter(groups);
    expect(model.estimate(features([0.5, 0.5], rand, moved), WINDOW).kind).toBe('point');
  });

  it('ortalamada örnek yoksa düzeltmeyi değiştirmiyor', () => {
    const model = fitted(14);
    const groups = RECENTER_POINTS.map((target) => ({ target, samples: [] }));
    expect(model.recenter(groups)).toBe(false);
  });

  it('kazanç eskisinden çok sapmışsa (iki nokta ayırt edilemediyse) düzeltmeyi değiştirmeden false döner', () => {
    const model = fitted(15);
    const rand = noise(16);
    // Her iki RECENTER_POINTS hedefi de (0,15/0,15 ve 0,85/0,85 gibi uzak)
    // AYNI (0,5, 0,5) özniteliğini üretiyor: baş/izleme bozulmuş gibi, ham
    // değer neredeyse ayırt edilemez, kazanç eskiye göre patlar.
    const groups = RECENTER_POINTS.map((target) => ({
      target,
      samples: Array.from({ length: 10 }, () => ({
        features: features([0.5, 0.5], rand),
        x: target[0],
        y: target[1],
      })),
    }));
    expect(model.recenter(groups)).toBe(false);
  });
});

describe('kenarlara esnetme', () => {
  it('yeni modelde yapılmaz, eski modelde yapılır', () => {
    const rand = noise(5);
    const samples = calibrationSamples(rand);
    const probe = features([0.9, 0.9], rand);

    const balanced = BrowserGazeModel.fit(samples, BASELINE, WINDOW);
    const legacy = BrowserGazeModel.fit(samples, BASELINE, WINDOW, LEGACY_SPEC);
    if (!balanced || !legacy) throw new Error('model kurulamadı');

    expect(balanced.project(probe)).toEqual(balanced.raw(probe));
    expect(legacy.project(probe)).not.toEqual(legacy.raw(probe));
  });
});

describe('fineTune', () => {
  const groupsAt = (points: readonly Point[], shiftY: number, seed: number) => {
    const rand = noise(seed);
    return points.map((target) => ({
      target,
      samples: Array.from({ length: 10 }, () => ({
        features: features(target, rand, { shiftY }),
        x: target[0],
        y: target[1],
      })),
    }));
  };
  const meanAbsY = (model: BrowserGazeModel, shiftY: number) => {
    const errors = groupsAt(VALIDATION_POINTS, shiftY, 9).flatMap((g) =>
      g.samples.map((s) => Math.abs(model.project(s.features)[1] - g.target[1])),
    );
    return errors.reduce((a, b) => a + b, 0) / errors.length;
  };

  it('ortak kaymayı düzeltir, kazanca dokunmaz', () => {
    const model = fitted();
    const before = meanAbsY(model, 0.02);
    const tuned = model.fineTune(groupsAt(FINE_TUNE_POINTS, 0.02, 5));
    expect(tuned?.applied.gainY).toBe(tuned?.previous.gainY);
    expect(tuned?.applied.gainX).toBe(tuned?.previous.gainX);
    expect(meanAbsY(model, 0.02)).toBeLessThan(before / 3);
  });

  it('yeterli nokta yoksa hiçbir şey değiştirmez', () => {
    const model = fitted();
    const before = model.project(features([0.5, 0.5], () => 0));
    expect(model.fineTune(groupsAt(FINE_TUNE_POINTS.slice(0, 3), 0.02, 5))).toBeNull();
    expect(model.project(features([0.5, 0.5], () => 0))).toEqual(before);
  });

  it('noktaları kalibrasyon ve doğrulama noktalarından ayrı', () => {
    for (const [x, y] of FINE_TUNE_POINTS) {
      for (const [px, py] of [...VALIDATION_POINTS, ...CALIBRATION_GRID]) {
        expect(Math.hypot(x - px, y - py)).toBeGreaterThan(0.1);
      }
    }
  });
});

describe('postureWarning', () => {
  const reference = { yaw: 0.03, pitch: 0.05, faceScale: 0.203 };
  it('40 cm ile 45 cm arasını yakalıyor, küçük oynamayı değil', () => {
    expect(postureWarning({ ...reference, faceScale: 0.228 }, reference, true)).toBe('near');
    expect(postureWarning({ ...reference, faceScale: 0.18 }, reference, true)).toBe('far');
    expect(postureWarning({ ...reference, faceScale: 0.208 }, reference, true)).toBeNull();
  });
  it('başı yalnızca düz olması gerekirken denetliyor', () => {
    const tilted = { ...reference, pitch: 0.1 };
    expect(postureWarning(tilted, reference, true)).toBe('head');
    expect(postureWarning(tilted, reference, false)).toBeNull();
  });
});

describe('validationError', () => {
  // 34,5 cm genişlik, 1920 px: 1 px ≈ 0,018 cm; 60 cm'de 1° ≈ 1,05 cm.
  const GEO: ScreenGeometry = {
    widthCm: 34.5,
    distanceCm: 60,
    screenWidthPx: 1920,
    windowWidthPx: 1920,
    windowHeightPx: 1080,
  };

  const groupsFor = (rand: () => number, options = {}) =>
    VALIDATION_POINTS.map((target) => ({
      target,
      samples: Array.from({ length: 10 }, () => ({
        features: features(target, rand, options),
        x: target[0],
        y: target[1],
      })),
    }));

  /** Baş oynamış gibi: ortalama noktalarında dikey iris değeri kaymış. */
  const recenterGroups = (rand: () => number, shiftY: number) =>
    RECENTER_POINTS.map((target) => ({
      target,
      samples: Array.from({ length: 10 }, () => ({
        features: features(target, rand, { shiftY }),
        x: target[0],
        y: target[1],
      })),
    }));

  it('teşhis: büyük kaymada ortalama reddediliyor, uygulansaydı hata düşerdi', () => {
    const model = fitted(40);
    const rand = noise(41);
    const shiftY = 0.09; // ekran yüksekliğinin ~%45'i (22 Aralık ölçümü)
    expect(model.recenter(recenterGroups(rand, shiftY))).toBe(false);
    const report = model.lastRecenter;
    expect(report?.outcome).toBe('rejected');
    expect(report?.rejectedBy).toContain('dikey kayma');
    if (!report?.candidate) throw new Error('aday düzeltme yok');

    const groups = groupsFor(rand, { shiftY });
    const actual = validationError(model, groups, GEO);
    const without = validationError(model, groups, GEO, report.previous);
    const withFix = validationError(model, groups, GEO, report.candidate);
    expect(actual?.meanDeg).toBe(without?.meanDeg);
    expect(actual?.meanDeg ?? 0).toBeGreaterThan(5);
    expect(withFix?.meanDeg ?? 99).toBeLessThan(1);
  });

  it('teşhis: küçük kaymada ortalama uygulanıyor, baş farkı ilk tabana göre kalıyor', () => {
    const model = fitted(42);
    const rand = noise(43);
    expect(model.recenter(recenterGroups(rand, 0.02))).toBe(true);
    expect(model.lastRecenter?.outcome).toBe('applied');
    const samples = Array.from({ length: 11 }, () => ({
      features: features([0.5, 0.5], rand, { pitch: 0.1 }),
      x: 0.5,
      y: 0.5,
    }));
    expect(model.headShift(samples)?.pitch).toBeCloseTo(0.1, 1);
    expect(model.headShift([])).toBeNull();
  });

  it('doğrulama noktaları kalibrasyon noktalarına denk gelmiyor (ezber ölçülmesin)', () => {
    const used = new Set([...CALIBRATION_GRID, ...HEAD_POSE_POINTS].map((p) => p.join(',')));
    for (const point of VALIDATION_POINTS) expect(used.has(point.join(','))).toBe(false);
    expect(VALIDATION_POINTS.length).toBeGreaterThanOrEqual(4);
    expect(VALIDATION_POINTS.length).toBeLessThanOrEqual(8);
  });

  it('iyi kalibrasyonda hata küçük', () => {
    const result = validationError(fitted(20), groupsFor(noise(21)), GEO);
    expect(result).not.toBeNull();
    expect(result!.meanDeg).toBeLessThan(1);
    expect(result!.frames).toBe(VALIDATION_POINTS.length * 10);
    expect(result!.pointDeg).toHaveLength(VALIDATION_POINTS.length);
  });

  it('dikey kaymayı dikey hata olarak ayırıyor', () => {
    const result = validationError(fitted(22), groupsFor(noise(23), { shiftY: 0.02 }), GEO);
    expect(result).not.toBeNull();
    expect(result!.verticalDeg).toBeGreaterThan(1);
    expect(result!.verticalDeg).toBeGreaterThan(3 * result!.horizontalDeg);
  });

  it('nokta başına kırılımda her nokta kendi hedefini taşır ve dikey kayma aynı yönde çıkar', () => {
    const result = validationError(fitted(22), groupsFor(noise(23), { shiftY: 0.02 }), GEO)!;
    expect(result.perPoint).toHaveLength(VALIDATION_POINTS.length);
    result.perPoint.forEach((p, i) => {
      expect(p.target).toEqual(VALIDATION_POINTS[i]);
      expect(p.dyDeg).toBeGreaterThan(0); // iris daha aşağı okundu: tahmin hedefin altında
    });
  });

  it('kırpış karelerini atlıyor; bir noktada hiç kare kalmazsa ölçmüyor', () => {
    const model = fitted(24);
    const rand = noise(25);
    const groups = groupsFor(rand);
    const first = groups[0]!;
    first.samples[0] = { ...first.samples[0]!, features: features(first.target, rand, { open: 0.05 }) };
    expect(validationError(model, groups, GEO)!.skipped).toBe(1);

    first.samples = first.samples.map((s) => ({
      ...s,
      features: features(first.target, rand, { open: 0.05 }),
    }));
    expect(validationError(model, groups, GEO)).toBeNull();
  });

  it('dereceyi gaze_accuracy.py ile aynı formülle hesaplıyor', () => {
    // Model tam ortaya bakıyor desin: hata, hedefin merkeze uzaklığı kadar.
    const model = fitted(26);
    const rand = noise(27);
    const center: Point = [0.5, 0.5];
    const target: Point = [0.6, 0.5];
    const samples = Array.from({ length: 10 }, () => ({
      features: features(center, rand),
      x: target[0],
      y: target[1],
    }));
    const result = validationError(model, [{ target, samples }], GEO)!;
    const cm = 0.1 * 1920 * (34.5 / 1920);
    const expected = (Math.atan2(cm, 60) * 180) / Math.PI; // ≈ 3,3°
    expect(result.meanDeg).toBeCloseTo(expected, 0);
  });
});

describe('thresholdDeg', () => {
  it('ön kayıttaki θ = atan((k/2)/60) formülünü tuşun kısa kenarıyla uyguluyor', () => {
    const geo: ScreenGeometry = {
      widthCm: 34.5,
      distanceCm: 60,
      screenWidthPx: 1920,
      windowWidthPx: 1920,
      windowHeightPx: 1080,
    };
    // 28 Aralık'a kadarki 4×3 tuş: 0,232 × 0,2027 (pencereye göre), kısa kenarı boyu.
    // 6×2'de kısa kenar eni: bkz. layout.test.ts.
    const { thetaDeg, keyShortCm } = thresholdDeg(0.232, 0.62 / 3 - 0.008, geo);
    const expectedK = (0.62 / 3 - 0.008) * 1080 * (34.5 / 1920);
    expect(keyShortCm).toBeCloseTo(expectedK, 5);
    expect(thetaDeg).toBeCloseTo((Math.atan(expectedK / 2 / 60) * 180) / Math.PI, 5);
    expect(thetaDeg).toBeGreaterThan(1.5);
    expect(thetaDeg).toBeLessThan(2.5);
  });
});

describe('sameWindow', () => {
  it('küçük farkı kabul ediyor, tam ekrandan çıkmayı etmiyor', () => {
    expect(sameWindow(WINDOW, { width: 1915, height: 1078 })).toBe(true);
    expect(sameWindow(WINDOW, { width: 1920, height: 960 })).toBe(false);
  });
});

describe('PoseWatcher', () => {
  const at = (yaw: number, pitch = 0) => {
    const values = new Array<number>(10).fill(0);
    values[YAW] = yaw;
    values[PITCH] = pitch;
    return values;
  };

  it('yeterince dönülüp ~0,6 sn tutulunca onaylıyor', () => {
    const watcher = new PoseWatcher('yaw', 0, null);
    for (let i = 0; i < 17; i += 1) expect(watcher.update(at(0.05)).ready).toBe(false);
    expect(watcher.update(at(0.05)).ready).toBe(true);
    expect(watcher.sign).toBe(1);
  });

  it('kısa bir kıpırdanmayı saymıyor', () => {
    const watcher = new PoseWatcher('yaw', 0, null);
    for (let i = 0; i < 10; i += 1) watcher.update(at(0.05));
    watcher.update(at(0));
    for (let i = 0; i < 10; i += 1) watcher.update(at(0.05));
    expect(watcher.ready).toBe(false);
  });

  it('çiftin ikinci pozunda ters yönü istiyor', () => {
    const watcher = new PoseWatcher('yaw', 0, -1);
    const update = watcher.update(at(0.05));
    expect(update.wrongWay).toBe(true);
    expect(update.progress).toBe(0);
    expect(watcher.update(at(-0.02)).progress).toBeCloseTo(0.5);
  });

  it('lider pozda (requireSign=null) ters yöne dönülse de wrongWay hiç tetiklenmiyor', () => {
    // Bilinen davranış: "yukarı" denip "aşağı" bakılsa da bu adım onu
    // yakalayamaz (CalibrationScreen.tsx directionChecked ile kullanıcıya
    // bildiriliyor). Model doğruluğunu bozmaz (yön modele özellik olarak
    // girmez) ama deneyi yürütenin bu adımı gözle takip etmesi gerekir.
    const watcher = new PoseWatcher('pitch', 0, null);
    for (let i = 0; i < 17; i += 1) {
      const update = watcher.update(at(0, -0.04));
      expect(update.wrongWay).toBe(false);
    }
    expect(watcher.update(at(0, -0.04)).ready).toBe(true);
  });
});

describe('resolveRequireSign', () => {
  it('lider pozda (sağa/yukarı) yön istemiyor', () => {
    expect(resolveRequireSign(true, null)).toBeNull();
    expect(resolveRequireSign(true, 1)).toBeNull();
  });

  it('takip eden pozda (sola/aşağı) kaydedilen yönün tersini istiyor', () => {
    expect(resolveRequireSign(false, 1)).toBe(-1);
    expect(resolveRequireSign(false, -1)).toBe(1);
  });

  it('lider hiç yön kaydetmediyse (örn. zaman aşımı) takip eden poz da denetimsiz kalır', () => {
    // Bu durumda çağıran taraf (useWebcamGaze.ts) kalibrasyonu lider pozun
    // zaman aşımında zaten durdurur; buraya normal akışta gelinmez.
    expect(resolveRequireSign(false, null)).toBeNull();
  });
});
