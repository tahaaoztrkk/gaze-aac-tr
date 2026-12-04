import { describe, expect, it } from 'vitest';

import { FREE_PRACTICE_MS, canStartFreePractice, formatClock } from './freePractice';

describe('canStartFreePractice', () => {
  it('fare modunda deney başlamadan açılır', () => {
    expect(canStartFreePractice('idle', 'off')).toBe(true);
  });

  it('kamera modunda yalnızca kalibrasyon kabul edildikten sonra açılır', () => {
    expect(canStartFreePractice('idle', 'live')).toBe(true);
    expect(canStartFreePractice('idle', 'needs_calibration')).toBe(false);
    expect(canStartFreePractice('idle', 'calibrating')).toBe(false);
    expect(canStartFreePractice('idle', 'validated')).toBe(false);
  });

  it('deney başladıktan sonra açılmaz', () => {
    for (const phase of ['starting', 'intro', 'trial', 'finished'] as const) {
      expect(canStartFreePractice(phase, 'off')).toBe(false);
      expect(canStartFreePractice(phase, 'live')).toBe(false);
    }
  });
});

describe('formatClock', () => {
  it('dakika:saniye yazar', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(5_400)).toBe('0:05');
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(FREE_PRACTICE_MS)).toBe('2:00');
  });

  it('eksi süreyi sıfır sayar', () => {
    expect(formatClock(-1000)).toBe('0:00');
  });
});
