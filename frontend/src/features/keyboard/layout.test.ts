import { describe, expect, it } from 'vitest';

import { thresholdDeg } from '@/features/gaze/browserGaze';
import type { GazeTarget } from '@/types/messages';

import {
  ACTIONS,
  GRID_AREA,
  GRID_COLUMNS,
  GRID_ROWS,
  KEY_SIZE,
  LETTER_GROUPS,
  SUFFIX_TAGS,
  buildTargets,
  toDwellTargets,
  type BuildOptions,
  type KeyboardMode,
} from './layout';

function byId(targets: readonly GazeTarget[], id: string): GazeTarget {
  const target = targets.find((t) => t.id === id);
  if (!target) throw new Error(`hedef yok: ${id}`);
  return target;
}

/** Sunucudaki `GazeTarget.contains` ile aynı kural (kenarlar dahil). */
function contains(target: GazeTarget, x: number, y: number): boolean {
  return (
    target.x <= x && x <= target.x + target.width && target.y <= y && y <= target.y + target.height
  );
}

describe('toDwellTargets', () => {
  const drawn = buildTargets('groups', null);
  const dwell = toDwellTargets(drawn);

  it('alt satırın seçim alanı ekranın dibine kadar iner, üst kenarı yerinde kalır', () => {
    for (const id of ['action:expand', 'action:delete', 'action:speak', 'action:back']) {
      const target = byId(dwell, id);
      expect(target.y).toBe(byId(drawn, id).y);
      // Tam 1: bakış ekranın dibinde 1'e kırpılır ve sunucu kenarı dahil sayar.
      expect(target.y + target.height).toBe(1);
    }
  });

  it('sol ve sağ sütun ekranın yanlarına kadar uzanır', () => {
    expect(byId(dwell, 'group:0').x).toBe(0);
    expect(byId(dwell, 'group:6').x).toBe(0);
    const right = byId(dwell, 'group:5');
    expect(right.x).toBe(byId(drawn, 'group:5').x);
    expect(right.x + right.width).toBe(1);
    // Üst satırdaki tuşun alt kenarı uzamaz: altında alt satır var.
    expect(right.y + right.height).toBe(byId(drawn, 'group:5').y + byId(drawn, 'group:5').height);
  });

  it('köşedeki tuşlar köşeye kadar seçilir', () => {
    expect(contains(byId(dwell, 'group:6'), 0, 1)).toBe(true);
    expect(contains(byId(dwell, 'action:back'), 1, 1)).toBe(true);
    expect(contains(byId(dwell, 'group:0'), 0, GRID_AREA.y + 0.01)).toBe(true);
    expect(contains(byId(dwell, 'group:5'), 1, GRID_AREA.y + 0.01)).toBe(true);
  });

  it('iç tuşlara ve ızgaranın üstüne dokunmaz', () => {
    expect(byId(dwell, 'group:1')).toEqual(byId(drawn, 'group:1'));
    expect(byId(dwell, 'group:4')).toEqual(byId(drawn, 'group:4'));
    expect(dwell.some((t) => contains(t, 0.5, GRID_AREA.y - 0.01))).toBe(false);
  });

  it('çizilen hedefleri değiştirmez', () => {
    expect(buildTargets('groups', null)).toEqual(drawn);
    expect(byId(drawn, 'action:speak').y + byId(drawn, 'action:speak').height).toBeLessThan(0.98);
  });

  it('A koşulunda boş kalan Tamamla hücresine hedef eklemez', () => {
    const lettersOnly = toDwellTargets(buildTargets('groups', null, { expand: false }));
    expect(lettersOnly.some((t) => t.id === 'action:expand')).toBe(false);
    // Tamamla'nın hücresi ve altındaki şerit boş kalır, komşular oraya taşmaz.
    const expand = byId(drawn, 'action:expand');
    const middle = expand.x + expand.width / 2;
    expect(lettersOnly.some((t) => contains(t, middle, expand.y + expand.height / 2))).toBe(false);
    expect(lettersOnly.some((t) => contains(t, middle, 0.99))).toBe(false);
    const remove = byId(lettersOnly, 'action:delete');
    expect(remove.y + remove.height).toBe(1);
  });

  it('sunucunun kabul ettiği sınırlarda kalır', () => {
    for (const mode of ['groups', 'suffixes'] as const) {
      for (const t of toDwellTargets(buildTargets(mode, null))) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.x + t.width).toBeLessThanOrEqual(1);
        expect(t.y + t.height).toBeLessThanOrEqual(1);
      }
    }
  });

  it('ızgaranın dışındaki hedefe dokunmaz', () => {
    const candidate: GazeTarget = {
      id: 'candidate:0',
      x: GRID_AREA.x,
      y: 0.2,
      width: 0.4,
      height: 0.05,
      label: 'Su istiyorum.',
      kind: 'candidate',
    };
    expect(toDwellTargets([candidate])).toEqual([candidate]);
  });
});

/** Hücrenin (satır, sütun) konumu, hedefin merkezinden. */
function cellOf(target: GazeTarget): { row: number; column: number } {
  return {
    row: Math.floor((target.y + target.height / 2 - GRID_AREA.y) / (GRID_AREA.height / GRID_ROWS)),
    column: Math.floor(
      (target.x + target.width / 2 - GRID_AREA.x) / (GRID_AREA.width / GRID_COLUMNS),
    ),
  };
}

function overlaps(a: GazeTarget, b: GazeTarget): boolean {
  return (
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  );
}

/** Klavyenin açılabilen bütün ekranları: grup, yedi harf ekranı, ek; B ve A koşulu. */
function allScreens(): { name: string; targets: GazeTarget[] }[] {
  const screens: { name: string; mode: KeyboardMode; group: number | null }[] = [
    { name: 'grup', mode: 'groups', group: null },
    ...LETTER_GROUPS.map((_, group) => ({
      name: `harf ${group}`,
      mode: 'letters' as const,
      group,
    })),
    { name: 'ek', mode: 'suffixes', group: null },
  ];
  const conditions: { name: string; options: BuildOptions }[] = [
    { name: 'B', options: {} },
    { name: 'A', options: { expand: false } },
    { name: 'ek işaretli', options: { selectedTags: ['NEG', 'PLUR'] } },
  ];
  return screens.flatMap((screen) =>
    conditions.map((condition) => ({
      name: `${screen.name} / ${condition.name}`,
      targets: buildTargets(screen.mode, screen.group, condition.options),
    })),
  );
}

describe('6×2 ızgara', () => {
  it('6 sütun, 2 satır; tuş dikey dikdörtgen, kısa kenarı eni', () => {
    expect(GRID_COLUMNS).toBe(6);
    expect(GRID_ROWS).toBe(2);
    // 16:9 ve 16:10 ekranda θ tuşun eninden hesaplanır.
    const windows: [number, number][] = [
      [1920, 1080],
      [1366, 768],
      [1280, 800],
    ];
    for (const [width, height] of windows) {
      expect(KEY_SIZE.width * width).toBeLessThan(KEY_SIZE.height * height);
    }
  });

  it('θ tuşun eninden: 34 cm genişlikte ekran, 45 cm, tam ekranda k ≈ 5,2 cm, θ ≈ 3,3°', () => {
    const geo = {
      widthCm: 34,
      distanceCm: 45,
      screenWidthPx: 1920,
      windowWidthPx: 1920,
      windowHeightPx: 1080,
    };
    const { keyShortCm, thetaDeg } = thresholdDeg(KEY_SIZE.width, KEY_SIZE.height, geo);
    expect(keyShortCm).toBeCloseTo(KEY_SIZE.width * 34, 6);
    expect(keyShortCm).toBeCloseTo(5.17, 2);
    expect(thetaDeg).toBeCloseTo(3.29, 2);
  });

  it('grup ekranı: üstte altı grup, altta son grup, Boşluk ve dört eylem', () => {
    const rows = [0, 1].map((row) =>
      buildTargets('groups', null)
        .filter((t) => cellOf(t).row === row)
        .sort((a, b) => cellOf(a).column - cellOf(b).column)
        .map((t) => t.id),
    );
    expect(rows[0]).toEqual(['group:0', 'group:1', 'group:2', 'group:3', 'group:4', 'group:5']);
    expect(rows[1]).toEqual([
      'group:6',
      'action:space',
      'action:expand',
      'action:delete',
      'action:speak',
      'action:back',
    ]);
  });

  it('eylemler alt satırın son dört hücresinde, her ekranda aynı yerde', () => {
    const reference = buildTargets('groups', null);
    for (const { name, targets } of allScreens()) {
      for (const [index, action] of ACTIONS.entries()) {
        const target = targets.find((t) => t.id === action.id);
        if (!target) continue; // A koşulunda Tamamla yok
        expect(cellOf(target), `${name} ${action.id}`).toEqual({
          row: GRID_ROWS - 1,
          column: GRID_COLUMNS - ACTIONS.length + index,
        });
        const { label: _label, ...rect } = target;
        const { label: _referenceLabel, ...referenceRect } = byId(reference, action.id);
        expect(rect, `${name} ${action.id}`).toEqual(referenceRect);
      }
    }
  });

  it('ek ekranı: sekiz etiket SUFFIX_TAGS sırasıyla eylemlerden önceki sekiz hücrede', () => {
    const targets = buildTargets('suffixes', null);
    SUFFIX_TAGS.forEach((tag, index) => {
      expect(cellOf(byId(targets, `suffix:${tag.id}`))).toEqual({
        row: Math.floor(index / GRID_COLUMNS),
        column: index % GRID_COLUMNS,
      });
    });
    expect(byId(targets, 'action:back').label).toBe('Bitti');
  });

  it('harf ekranında harfler üst satırda, sırayla', () => {
    LETTER_GROUPS.forEach((letters, group) => {
      const targets = buildTargets('letters', group);
      letters.forEach((letter, index) => {
        expect(cellOf(byId(targets, `letter:${letter}`))).toEqual({ row: 0, column: index });
      });
    });
  });

  it('hiçbir ekranda iki tuş üst üste gelmez, seçim alanları da', () => {
    for (const { name, targets } of allScreens()) {
      const ids = targets.map((t) => t.id);
      expect(new Set(ids).size, name).toBe(ids.length);
      expect(targets.length, name).toBeLessThanOrEqual(GRID_COLUMNS * GRID_ROWS);
      for (const list of [targets, toDwellTargets(targets)]) {
        for (let i = 0; i < list.length; i += 1) {
          for (let j = i + 1; j < list.length; j += 1) {
            const a = list[i] as GazeTarget;
            const b = list[j] as GazeTarget;
            expect(overlaps(a, b), `${name}: ${a.id} / ${b.id}`).toBe(false);
          }
        }
      }
      for (const target of targets) {
        const { row, column } = cellOf(target);
        expect(row, `${name} ${target.id}`).toBeGreaterThanOrEqual(0);
        expect(row, `${name} ${target.id}`).toBeLessThan(GRID_ROWS);
        expect(column, `${name} ${target.id}`).toBeGreaterThanOrEqual(0);
        expect(column, `${name} ${target.id}`).toBeLessThan(GRID_COLUMNS);
      }
    }
  });
});
