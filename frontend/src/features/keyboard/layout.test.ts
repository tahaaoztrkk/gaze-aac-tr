import { describe, expect, it } from 'vitest';

import type { GazeTarget } from '@/types/messages';

import { GRID_AREA, buildTargets, toDwellTargets } from './layout';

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
    expect(byId(dwell, 'group:4').x).toBe(0);
    const right = byId(dwell, 'action:space');
    expect(right.x).toBe(byId(drawn, 'action:space').x);
    expect(right.x + right.width).toBe(1);
  });

  it('köşedeki tuşlar köşeye kadar seçilir', () => {
    expect(contains(byId(dwell, 'action:expand'), 0, 1)).toBe(true);
    expect(contains(byId(dwell, 'action:back'), 1, 1)).toBe(true);
  });

  it('iç tuşlara ve ızgaranın üstüne dokunmaz', () => {
    expect(byId(dwell, 'group:1')).toEqual(byId(drawn, 'group:1'));
    expect(byId(dwell, 'group:5')).toEqual(byId(drawn, 'group:5'));
    expect(dwell.some((t) => contains(t, 0.5, GRID_AREA.y - 0.01))).toBe(false);
  });

  it('çizilen hedefleri değiştirmez', () => {
    expect(buildTargets('groups', null)).toEqual(drawn);
    expect(byId(drawn, 'action:speak').y + byId(drawn, 'action:speak').height).toBeLessThan(0.98);
  });

  it('A koşulunda boş kalan Tamamla hücresine hedef eklemez', () => {
    const lettersOnly = toDwellTargets(buildTargets('groups', null, { expand: false }));
    expect(lettersOnly.some((t) => t.id === 'action:expand')).toBe(false);
    expect(lettersOnly.some((t) => contains(t, 0.01, 0.99))).toBe(false);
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
