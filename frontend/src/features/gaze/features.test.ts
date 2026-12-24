/**
 * features.ts, features.py ile aynı sonucu veriyor mu?
 *
 * Beklenen değerler Python'dan geliyor (backend/scripts/export_feature_fixture.py).
 * Python tarafı aynı dosyaya karşı backend/tests/test_gaze.py'de test ediliyor;
 * ikisi birlikte "TypeScript = Python" demek.
 */

import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/features.json';
import { FEATURE_DIM, FEATURE_NAMES, extractFeatures, irisStableY, type Point } from './features';
import { CORNER_COLUMNS, LEGACY_COLUMNS, cornerIris, irisFeatures } from './gazeLinear';

const TOLERANCE = 1e-12;

interface Case {
  name: string;
  points: Record<string, number[]>;
  values: number[];
  confidence: number;
}

const cases = fixture.cases as Case[];

function landmarks(points: Record<string, number[]>): Point[] {
  const [fx, fy, fz] = fixture.fill as [number, number, number];
  const result: Point[] = Array.from({ length: 478 }, () => ({ x: fx, y: fy, z: fz }));
  for (const [index, xyz] of Object.entries(points)) {
    const [x = fx, y = fy, z = fz] = xyz;
    result[Number(index)] = { x, y, z };
  }
  return result;
}

describe('extractFeatures', () => {
  it('Python ile aynı öznitelik sırasını kullanıyor', () => {
    expect([...FEATURE_NAMES]).toEqual(fixture.feature_names);
    expect(FEATURE_DIM).toBe(12);
  });

  it('test verisinde yeterince vaka var', () => {
    expect(cases.length).toBeGreaterThanOrEqual(40);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const result = extractFeatures(landmarks(c.points));
    expect(result.values).toHaveLength(FEATURE_DIM);
    result.values.forEach((value, i) => {
      const expected = c.values[i] ?? Number.NaN;
      if (Math.abs(value - expected) > TOLERANCE) {
        throw new Error(`${FEATURE_NAMES[i]}: TypeScript ${value}, Python ${expected}`);
      }
    });
    expect(Math.abs(result.confidence - c.confidence)).toBeLessThanOrEqual(TOLERANCE);
  });

  it('eksik landmark dizisini reddediyor', () => {
    expect(() => extractFeatures(landmarks({}).slice(0, 468))).toThrow(/478/);
  });
});

describe('irisFeatures (?bakis)', () => {
  it("12 özniteliğin ilk 8'ini verir ama ly/ry'yi irisStableY ile değiştirip göz başına x*y çarpım terimi ekliyor", () => {
    for (const c of cases) {
      const points = landmarks(c.points) as Parameters<typeof irisFeatures>[0];
      const full = extractFeatures(points);
      const iris = irisFeatures(points);
      const base = full.values.slice(0, 8);
      const [lx, , rx] = base;
      const [leftY, rightY] = irisStableY(points);
      const adjusted = [...base];
      adjusted[1] = leftY;
      adjusted[3] = rightY;
      expect(iris.values.slice(0, 10)).toEqual([...adjusted, (lx ?? 0) * leftY, (rx ?? 0) * rightY]);
      expect(iris.confidence).toBe(full.confidence);
    }
  });

  it('köşeye göre iris kapaklar oynayınca değişmiyor, eski öznitelikler değişiyor', () => {
    for (const c of cases) {
      const points = landmarks(c.points) as Parameters<typeof irisFeatures>[0];
      // Yalnızca üst (159, 386) ve alt (145, 374) kapak noktaları oynar.
      const moved = points.map((p, i) => {
        if (i === 159 || i === 386) return { ...p, y: p.y - 0.01 };
        return i === 145 || i === 374 ? { ...p, y: p.y + 0.004 } : p;
      });
      const pick = (pts: typeof points, columns: readonly number[]) =>
        columns.map((column) => irisFeatures(pts).values[column]);
      expect(pick(moved, CORNER_COLUMNS)).toEqual(pick(points, CORNER_COLUMNS));
      // Bütün noktaların çakıştığı yapay örnekte göz genişliği sıfır, eski değerler sabit.
      if (Math.abs(points[33]!.x - points[133]!.x) < 1e-6) continue;
      expect(pick(moved, LEGACY_COLUMNS)).not.toEqual(pick(points, LEGACY_COLUMNS));
    }
  });

  it('köşeye göre iris başın yana yatmasından etkilenmiyor', () => {
    const points = landmarks(cases[0]!.points) as Parameters<typeof irisFeatures>[0];
    const angle = 0.2;
    const turned = points.map((p) => ({
      ...p,
      x: p.x * Math.cos(angle) - p.y * Math.sin(angle),
      y: p.x * Math.sin(angle) + p.y * Math.cos(angle),
    }));
    cornerIris(turned, 1).forEach((value, i) => {
      expect(value).toBeCloseTo(cornerIris(points, 1)[i] ?? NaN, 6);
    });
  });

  it('irisStableY -1..1 aralığında kalıyor', () => {
    for (const c of cases) {
      const points = landmarks(c.points) as Parameters<typeof irisFeatures>[0];
      const [left, right] = irisStableY(points);
      expect(left).toBeGreaterThanOrEqual(-1);
      expect(left).toBeLessThanOrEqual(1);
      expect(right).toBeGreaterThanOrEqual(-1);
      expect(right).toBeLessThanOrEqual(1);
    }
  });
});
