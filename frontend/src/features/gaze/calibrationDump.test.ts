import { describe, expect, it } from 'vitest';

import { frameNumbers } from './calibrationDump';

describe('frameNumbers', () => {
  it('kare başına en fazla 32 sayı verir (KVKK sınırı)', () => {
    const points = Array.from({ length: 478 }, (_, i) => ({
      x: 0.3 + (i % 23) / 60,
      y: 0.3 + (i % 19) / 50,
      z: 0,
    }));
    const { features, eyes } = frameNumbers(points);
    expect(features).toHaveLength(12);
    expect(features.length + eyes.length).toBe(32);
  });
});
