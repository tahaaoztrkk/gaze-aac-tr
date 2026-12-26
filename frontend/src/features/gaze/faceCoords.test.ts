import { describe, expect, it } from 'vitest';

import type { Landmarks } from './features';
import {
  EYE_SPAN_MM,
  FACE_POINTS,
  SIGNALS,
  buildReference,
  compareFace,
  faceAxes,
  fromFace,
  measureFace,
  toFace,
} from './faceCoords';

type P = { x: number; y: number; z: number };

/** Kare görüntüde (aspect 1) basit, düz bakan bir yüz. */
function face(change: Record<number, Partial<P>> = {}): P[] {
  const points: P[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const set = (index: number, x: number, y: number) => (points[index] = { x, y, z: 0 });
  set(33, 0.4, 0.4);
  set(133, 0.46, 0.4);
  set(362, 0.54, 0.4);
  set(263, 0.6, 0.4);
  set(159, 0.43, 0.39);
  set(145, 0.43, 0.41);
  set(386, 0.57, 0.39);
  set(374, 0.57, 0.41);
  for (let i = 468; i < 473; i += 1) set(i, 0.43, 0.4);
  for (let i = 473; i < 478; i += 1) set(i, 0.57, 0.4);
  set(105, 0.43, 0.36);
  set(334, 0.57, 0.36);
  set(234, 0.35, 0.45);
  set(454, 0.65, 0.45);
  set(10, 0.5, 0.25);
  set(1, 0.5, 0.48);
  set(152, 0.5, 0.65);
  set(61, 0.46, 0.56);
  set(291, 0.54, 0.56);
  for (const [index, value] of Object.entries(change)) {
    points[Number(index)] = { ...points[Number(index)]!, ...value };
  }
  return points;
}

const measure = (points: Landmarks) => measureFace(points, 1)!;
const row = (name: string) => FACE_POINTS.findIndex((p) => p.name === name);
const signal = (key: string) => SIGNALS.findIndex((s) => s.key === key);

describe('faceAxes', () => {
  it('sağ göz artı x, kaş artı y tarafında; gidiş dönüş aynı noktayı verir', () => {
    const axes = faceAxes(face(), 1)!;
    expect(toFace([0.4, 0.4], axes)[0]).toBeCloseTo(EYE_SPAN_MM / 2);
    expect(toFace([0.43, 0.36], axes)[1]).toBeGreaterThan(0);
    const [x, y] = fromFace(toFace([0.31, 0.77], axes), axes);
    expect(x).toBeCloseTo(0.31);
    expect(y).toBeCloseTo(0.77);
  });

  it('baş kayınca, yaklaşınca ve yana yatınca yüz içi koordinatlar değişmez', () => {
    const base = measure(face());
    const moved = measure(
      face().map((p) => {
        const x = p.x * 1.2 + 0.05;
        const y = p.y * 1.2 - 0.03;
        return { x: x * Math.cos(0.15) - y * Math.sin(0.15), y: x * Math.sin(0.15) + y * Math.cos(0.15), z: 0 };
      }),
    );
    moved.points.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(base.points[i]![0], 6);
      expect(y).toBeCloseTo(base.points[i]![1], 6);
    });
  });
});

describe('compareFace', () => {
  const reference = buildReference(Array.from({ length: 10 }, () => measure(face())))!;

  it('değişim yoksa hiçbir satır işaretlenmez', () => {
    const diff = compareFace(reference, measure(face()));
    expect(diff.points.some((p) => p.changed)).toBe(false);
    expect(diff.signals.some((s) => s.changed)).toBe(false);
  });

  it('kaş kaldırınca yalnızca kaş yukarı kayar', () => {
    const diff = compareFace(reference, measure(face({ 105: { y: 0.35 }, 334: { y: 0.35 } })));
    expect(diff.points.filter((p) => p.changed)).toHaveLength(2);
    // 0,01 görüntü birimi = 90 mm / 0,2 * 0,01 = 4,5 mm
    expect(diff.points[row('Sağ kaş')]!.dy).toBeCloseTo(4.5);
    expect(diff.signals.some((s) => s.changed)).toBe(false);
  });

  it('kapak açılınca eski ölçümler değişir, köşeye göre ölçüm değişmez', () => {
    const diff = compareFace(reference, measure(face({ 159: { y: 0.38 }, 386: { y: 0.38 } })));
    expect(diff.signals[signal('opening')]!.delta).toBeCloseTo(4.5);
    expect(diff.signals[signal('irisLid')]!.changed).toBe(true);
    expect(diff.signals[signal('irisCorner')]!.changed).toBe(false);
  });

  it('titreyen noktanın eşiği yükselir', () => {
    const noisy = buildReference(
      Array.from({ length: 20 }, (_, i) => measure(face({ 105: { y: 0.36 + (i % 2) * 0.004 } }))),
    )!;
    expect(noisy.pointLimits[row('Sağ kaş')]).toBeGreaterThan(reference.pointLimits[row('Sağ kaş')]!);
  });
});
