import { describe, expect, it } from 'vitest';

import { DwellTrial, FULL_SCREEN_AREA, gazeToTile, parseArea, parseGrid, pickTargets } from './dwellTrial';

/** Bakışı ``tile``'da ``seconds`` boyunca 30 Hz tutar; son güncellemeyi döndürür. */
function hold(trial: DwellTrial, tile: number, from: number, seconds: number) {
  let last = trial.update(tile, from);
  for (let t = from + 1 / 30; t <= from + seconds + 1e-9; t += 1 / 30) {
    last = trial.update(tile, t);
    if (last.selected) return { update: last, t };
  }
  return { update: last, t: from + seconds };
}

describe('pickTargets', () => {
  it('12 hücreden 10 farklı hedef seçer', () => {
    const targets = pickTargets(10, 12);
    expect(targets).toHaveLength(10);
    expect(new Set(targets).size).toBe(10);
    targets.forEach((t) => expect(t).toBeGreaterThanOrEqual(0));
  });
});

describe('pickTargets az hücrede', () => {
  it('2x2 ızgarada 10 hedef, art arda aynı hücre yok', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const targets = pickTargets(10, 4);
      expect(targets).toHaveLength(10);
      targets.forEach((t, i) => {
        expect(t).toBeLessThan(4);
        if (i > 0) expect(t).not.toBe(targets[i - 1]);
      });
    }
  });
});

describe('parseGrid', () => {
  it('izgara parametresini okur, tanınmayanı 4x3 yapar', () => {
    expect(parseGrid('?bakis')).toEqual([4, 3]);
    expect(parseGrid('?bakis&izgara=3x2')).toEqual([3, 2]);
    expect(parseGrid('?bakis&izgara=2x2')).toEqual([2, 2]);
    expect(parseGrid('?bakis&izgara=9x9')).toEqual([4, 3]);
  });
});

describe('parseArea', () => {
  it('alan=uygulama yoksa tam ekran döner', () => {
    expect(parseArea('?bakis')).toEqual(FULL_SCREEN_AREA);
    expect(parseArea('?bakis&izgara=6x2')).toEqual(FULL_SCREEN_AREA);
  });

  it('alan=uygulama ana uygulamanın ızgara alanını döner', () => {
    const area = parseArea('?bakis&alan=uygulama');
    expect(area).not.toEqual(FULL_SCREEN_AREA);
    expect(area.y).toBeGreaterThan(0);
    expect(area.height).toBeLessThan(1);
  });
});

describe('gazeToTile', () => {
  it('tam ekranda hücreyi normal ızgara gibi hesaplar', () => {
    expect(gazeToTile(0.1, 0.1, 4, 3, FULL_SCREEN_AREA)).toBe(0);
    expect(gazeToTile(0.9, 0.9, 4, 3, FULL_SCREEN_AREA)).toBe(11);
  });

  it('daraltılmış alanda alanın üstündeki bakış hiçbir hücreye düşmez', () => {
    const area = { x: 0.25, y: 0.5, width: 0.5, height: 0.5 };
    expect(gazeToTile(0.1, 0.1, 2, 2, area)).toBeNull();
    expect(gazeToTile(0.5, 0.49, 2, 2, area)).toBeNull();
    expect(gazeToTile(0.3, 0.6, 2, 2, area)).toBe(0);
    expect(gazeToTile(0.7, 0.9, 2, 2, area)).toBe(3);
  });

  it('alt satır ekranın dibine, kenar sütunlar ekranın yanlarına kadar uzanır', () => {
    // Bakış ekranın kenarında kırpılır: alanın altındaki şerit ve (1, 1) gibi
    // uç değerler gelir.
    const area = { x: 0.25, y: 0.5, width: 0.5, height: 0.4 };
    expect(gazeToTile(0.3, 0.95, 2, 2, area)).toBe(2);
    expect(gazeToTile(0.3, 1, 2, 2, area)).toBe(2);
    expect(gazeToTile(0.1, 0.6, 2, 2, area)).toBe(0);
    expect(gazeToTile(0, 1, 2, 2, area)).toBe(2);
    expect(gazeToTile(1, 1, 2, 2, area)).toBe(3);
  });

  it('uygulama alanında ızgaranın altına düşen bakış alt satırı seçer', () => {
    const app = parseArea('?bakis&alan=uygulama');
    expect(gazeToTile(0.5, 0.99, 4, 3, app)).toBe(10);
    expect(gazeToTile(0.01, 1, 4, 3, app)).toBe(8);
    expect(gazeToTile(1, 1, 4, 3, app)).toBe(11);
    expect(gazeToTile(0.5, app.y - 0.01, 4, 3, app)).toBeNull();
  });

  it('tam ekranda ekranın kenarındaki bakış kenardaki hücreye düşer', () => {
    expect(gazeToTile(1, 1, 4, 3, FULL_SCREEN_AREA)).toBe(11);
    expect(gazeToTile(0, 0, 4, 3, FULL_SCREEN_AREA)).toBe(0);
  });
});

describe('DwellTrial', () => {
  it('700 ms dolmadan seçmez, dolunca seçer', () => {
    const trial = new DwellTrial([3]);
    expect(hold(trial, 3, 0, 0.6).update.selected).toBeNull();
    const { update } = hold(trial, 3, 0.6 + 1 / 30, 0.8);
    expect(update.selected).toMatchObject({ target: 3, selected: 3, correct: true });
  });

  it('hücre değişince sayaç sıfırlanır', () => {
    const trial = new DwellTrial([3]);
    hold(trial, 3, 0, 0.5);
    expect(trial.update(4, 0.55).progress).toBe(0);
    expect(hold(trial, 3, 0.6, 0.5).update.selected).toBeNull();
  });

  it('karelerde uzun boşluk olursa dwell baştan başlar', () => {
    const trial = new DwellTrial([3]);
    hold(trial, 3, 0, 0.5);
    // ör. 2 sn yeniden ortalama; dönüşte biriken süreyle anında seçmemeli
    expect(trial.update(3, 2.5).selected).toBeNull();
    expect(trial.update(3, 2.6).selected).toBeNull();
    expect(hold(trial, 3, 2.6, 0.8).update.selected).not.toBeNull();
  });

  it('yanlış hücre de seçilir ve yanlış sayılır', () => {
    const trial = new DwellTrial([3, 5]);
    const { update } = hold(trial, 7, 0, 1);
    expect(update.selected).toMatchObject({ target: 3, selected: 7, correct: false });
    expect(trial.target).toBe(5);
  });

  it('ızgara dışına bakış (tile < 0) dwell\'e girmez', () => {
    const trial = new DwellTrial([3]);
    hold(trial, 3, 0, 0.5);
    expect(trial.update(-1, 0.55).progress).toBe(0);
    // dışarıdan dönünce dwell baştan başlar, biriken süre anında seçmez.
    expect(hold(trial, 3, 0.6, 0.5).update.selected).toBeNull();
    expect(hold(trial, 3, 1.1, 0.3).update.selected).not.toBeNull();
  });

  it('seçimden sonraki arada yeni seçim olmaz', () => {
    const trial = new DwellTrial([3, 3]);
    const first = hold(trial, 3, 0, 1);
    const during = hold(trial, 3, first.t + 1 / 30, 0.7);
    expect(during.update.selected).toBeNull();
    expect(trial.waiting).toBe(true);
    expect(trial.results).toHaveLength(1);
    trial.update(3, first.t + 1);
    expect(trial.waiting).toBe(false);
  });

  it('önceki hücreden ayrılmadan onu ikinci kez seçmez (çıkış kilidi)', () => {
    const trial = new DwellTrial([6, 7]);
    const first = hold(trial, 6, 0, 1);
    const stay = hold(trial, 6, first.t + 1 / 30, 3);
    expect(trial.results).toHaveLength(1);
    hold(trial, 7, stay.t + 1 / 30, 1);
    expect(trial.results[1]).toMatchObject({ target: 7, selected: 7, correct: true });
  });

  it('kilitli hücre yeni hedefse kilit kalkar', () => {
    const trial = new DwellTrial([6, 7]);
    const first = hold(trial, 7, 0, 1);
    hold(trial, 7, first.t + 1 / 30, 2);
    expect(trial.results[1]).toMatchObject({ target: 7, selected: 7, correct: true });
  });

  it('10 denemeyi sayar ve süreyi hedef gösterildiği andan ölçer', () => {
    const targets = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const trial = new DwellTrial(targets);
    let t = 0;
    for (const target of targets) {
      const looked = target < 8 ? target : target + 2; // son ikisi yanlış
      const { t: end } = hold(trial, looked, t, 2);
      t = end + 1; // aradan sonra
    }
    expect(trial.done).toBe(true);
    expect(trial.correctCount).toBe(8);
    trial.results.forEach((r) => expect(r.timeMs).toBeGreaterThanOrEqual(700));
  });
});
