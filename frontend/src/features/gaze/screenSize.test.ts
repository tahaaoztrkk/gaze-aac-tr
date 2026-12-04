import { describe, expect, it } from 'vitest';

import {
  PLATFORM_HELP,
  SCREEN_INCHES,
  detectPlatform,
  formatInches,
  isValidInches,
  loadInches,
  saveInches,
  widthCmFromInches,
} from './screenSize';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('detectPlatform', () => {
  const ua = (userAgent: string, platform?: string) =>
    detectPlatform({ userAgent, userAgentData: platform ? { platform } : undefined });

  it('Windows, macOS ve Linux tarayıcılarını ayırır', () => {
    expect(ua('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131')).toBe('windows');
    expect(ua('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Safari/605')).toBe('mac');
    expect(ua('Mozilla/5.0 (X11; Linux x86_64) Firefox/133')).toBe('linux');
  });

  it('userAgentData varsa onu da kullanır', () => {
    expect(ua('Mozilla/5.0', 'Windows')).toBe('windows');
    expect(ua('Mozilla/5.0', 'macOS')).toBe('mac');
  });

  it('Android ve iOS Linux/Mac sayılmaz (komut yolu yok)', () => {
    expect(ua('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131')).toBeNull();
    expect(ua('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBeNull();
  });
});

describe('widthCmFromInches', () => {
  it('16:9 15,6 inç ≈ 34,5 cm (ölçüm yönergesindeki örnek)', () => {
    expect(widthCmFromInches(15.6, 1920, 1080)).toBeCloseTo(34.54, 1);
  });

  it('yalnızca en-boy oranına bakar, ölçekleme sonucu değiştirmez', () => {
    expect(widthCmFromInches(16, 1536, 864)).toBeCloseTo(widthCmFromInches(16, 1920, 1080), 6);
  });

  it('16:10 ekranda genişlik oranı farklı', () => {
    // 13,3" 16:10 → 28,65 cm
    expect(widthCmFromInches(13.3, 2560, 1600)).toBeCloseTo(28.65, 1);
  });
});

describe('saklama', () => {
  it('kaydedilen değer geri okunur', () => {
    const storage = memoryStorage();
    saveInches(15.6, storage);
    expect(loadInches(storage)).toBe(15.6);
  });

  it('boş ya da saçma değer yok sayılır', () => {
    expect(loadInches(memoryStorage())).toBeNull();
    expect(loadInches(memoryStorage({ 'gaze-aac:screen-inches': 'abc' }))).toBeNull();
    expect(loadInches(memoryStorage({ 'gaze-aac:screen-inches': '500' }))).toBeNull();
  });
});

describe('liste ve yardım', () => {
  it('liste sıralı, tekrarsız ve geçerli aralıkta', () => {
    expect([...SCREEN_INCHES].sort((a, b) => a - b)).toEqual(SCREEN_INCHES);
    expect(new Set(SCREEN_INCHES).size).toBe(SCREEN_INCHES.length);
    expect(SCREEN_INCHES.every(isValidInches)).toBe(true);
  });

  it('komut veren her sistemde ne yaptığı da yazıyor', () => {
    for (const help of Object.values(PLATFORM_HELP)) {
      expect(help.steps.length).toBeGreaterThan(0);
      if (help.command) expect(help.commandNote).toBeTruthy();
    }
  });

  it('Windows komutu denenen biçimde (root\\wmi, köşegen / 2,54)', () => {
    const command = PLATFORM_HELP.windows.command ?? '';
    expect(command).toContain('-Namespace root\\wmi');
    expect(command).toContain('/ 2.54');
  });

  it('Linux komutu kurulum istemez (EDID, od + awk)', () => {
    const command = PLATFORM_HELP.linux.command ?? '';
    expect(command).toContain('/sys/class/drm/*/edid');
    expect(command).not.toMatch(/xrandr|sudo|apt/);
    // sysfs EDID dosyasının boyutunu 0 bildirir; -s ile hepsi atlanıyordu.
    expect(command).not.toContain('-s "$f"');
    // Hiçbir şey okunamazsa sessiz kalmaz.
    expect(command).toContain('END');
  });

  it('inç virgülle yazılır', () => {
    expect(formatInches(15.6)).toBe('15,6');
    expect(formatInches(14)).toBe('14');
  });
});
