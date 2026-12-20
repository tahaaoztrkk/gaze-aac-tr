/**
 * Ekranın fiziksel boyutu: kullanıcıya inç olarak sorulur.
 *
 * Tarayıcı ekranın santim ölçüsünü bilemez (yalnızca piksel); sayfalar da
 * işletim sisteminde komut çalıştıramaz. Bu yüzden kullanıcı köşegeni inç
 * olarak listeden seçer; genişlik, tarayıcının bildiği en-boy oranından
 * hesaplanır. Bilmeyen kullanıcıya işletim sistemine göre (tarayıcıdan
 * tespit edilir) kopyalanabilir bir komut ya da menü yolu gösterilir.
 *
 * Seçim tarayıcıda saklanır, her açılışta sorulmaz. backend/.env'de
 * SCREEN_WIDTH_CM yazılıysa (deney bilgisayarı, cetvelle ölçülmüş) hiç
 * sorulmaz, o kullanılır.
 *
 * Bu değer yalnızca kalibrasyon hatasını dereceye çevirmek için gerekir;
 * imlecin nereye gittiğini etkilemez. Yanlış seçim hem hatayı hem θ'yı aynı
 * oranda kaydırdığı için geçti/kaldı kararı neredeyse değişmez.
 */

export type Platform = 'windows' | 'mac' | 'linux';

export const PLATFORMS: readonly Platform[] = ['windows', 'mac', 'linux'];

export const PLATFORM_LABEL: Record<Platform, string> = {
  windows: 'Windows',
  mac: 'macOS',
  linux: 'Linux',
};

/**
 * Yaygın dizüstü ve masaüstü ekran köşegenleri (inç). Komutlar köşegeni bir
 * ondalıkla yazar (Windows tam cm verdiği için birkaç onda bir sapabilir);
 * kullanıcı en yakın değeri seçer.
 */
export const SCREEN_INCHES: readonly number[] = [
  11.6, 12.5, 13.3, 13.6, 14, 14.2, 15.3, 15.6, 16, 16.2, 17.3, 18.5, 19.5, 21.5, 23.8, 24, 27,
  31.5, 32, 34,
];

/** Elle girişte kabul edilen aralık (inç). */
export const MIN_INCHES = 7;
export const MAX_INCHES = 100;

const STORAGE_KEY = 'gaze-aac:screen-inches';

interface NavigatorLike {
  userAgent: string;
  userAgentData?: { platform?: string };
}

/**
 * Tarayıcının bildirdiği işletim sistemi; tanınmazsa `null` (yardım Windows
 * sekmesiyle açılır). Yanılabilir; arayüzde sekmeden değiştirilebilir.
 */
export function detectPlatform(nav: NavigatorLike = navigator as NavigatorLike): Platform | null {
  const text = `${nav.userAgentData?.platform ?? ''} ${nav.userAgent}`.toLowerCase();
  if (/windows|win32|win64/.test(text)) return 'windows';
  // Android ve iOS'ta komut yolu yok.
  if (/android|iphone|ipad/.test(text)) return null;
  if (/mac/.test(text)) return 'mac';
  if (/linux|x11|cros/.test(text)) return 'linux';
  return null;
}

/**
 * Köşegenden (inç) genişliğe (cm): genişlik = köşegen × px_w / √(px_w² + px_h²).
 * Piksel boyutu yalnızca en-boy oranı için kullanılır; ölçekleme (DPI) oranı
 * değiştirmez.
 */
export function widthCmFromInches(inches: number, widthPx: number, heightPx: number): number {
  const diagonalPx = Math.hypot(widthPx, heightPx);
  if (diagonalPx <= 0) return 0;
  return inches * 2.54 * (widthPx / diagonalPx);
}

export function isValidInches(value: number): boolean {
  return Number.isFinite(value) && value >= MIN_INCHES && value <= MAX_INCHES;
}

export function loadInches(storage: Pick<Storage, 'getItem'> = localStorage): number | null {
  try {
    const value = Number(storage.getItem(STORAGE_KEY));
    return isValidInches(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveInches(inches: number, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, String(inches));
  } catch {
    // Gizli sekmede depolama kapalı olabilir; bu oturumda yine çalışır.
  }
}

/** Ondalık virgülle inç: 15.6 → "15,6", 14 → "14". */
export function formatInches(inches: number): string {
  return String(inches).replace('.', ',');
}

/** Bir sistemde boyutu öğrenme yolu. */
export interface PlatformHelp {
  /** Sırayla yapılacaklar. */
  steps: string[];
  /** Kopyalanacak komut; menüden bakılan sistemlerde yok. */
  command?: string;
  /** Komutun ne yaptığı, tek cümle (kullanıcı neyi çalıştırdığını bilsin). */
  commandNote?: string;
}

/**
 * Windows: monitörün bildirdiği görüntü alanından (WmiMonitorBasicDisplayParams,
 * tam cm) köşegen, inç. Yusuf'un dizüstünde 16,2 verdi (26–27 Kasım).
 */
const WINDOWS_COMMAND =
  'Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorBasicDisplayParams | ' +
  'ForEach-Object { [math]::Round([math]::Sqrt([math]::Pow($_.MaxHorizontalImageSize,2) + ' +
  '[math]::Pow($_.MaxVerticalImageSize,2)) / 2.54, 1) }';

/**
 * Linux: monitörün EDID'i (çekirdek /sys/class/drm altında herkese okunur
 * açar). 21. ve 22. baytlar görüntü alanının genişliği ve yüksekliği, tam cm;
 * Windows komutunun okuduğu bilginin aynısı. Yalnızca od ve awk kullanır, her
 * dağıtımda hazır; kurulum ve sudo gerekmez, X11/Wayland farkı yok. İlk sürüm
 * xrandr'dı, kurulum istiyordu (27 Kasım, Yusuf'un denemesi).
 *
 * `[ -s ]` ile boş dosya elenmez: sysfs EDID dosyasının boyutunu 0 bildirir,
 * dolu olsa bile atlanırdı (Kali'de boş çıktı, 27 Kasım). Bağlı olmayan çıkışın
 * EDID'i gerçekten boştur, od onda bir şey yazmaz. Sanal makinede ve WSL'de
 * ekran ölçü bildirmez; çıktı boş kalmasın diye END'de açıklama yazılır.
 */
const LINUX_COMMAND =
  'for f in /sys/class/drm/*/edid; do od -An -tu1 -j21 -N2 "$f" 2>/dev/null; done | ' +
  'awk \'$1>0 {n++; printf "%.1f\\n", sqrt($1*$1+$2*$2)/2.54} ' +
  'END {if (!n) print "not found"}\'';

export const PLATFORM_HELP: Record<Platform, PlatformHelp> = {
  windows: {
    steps: [
      'Başlat menüsüne "PowerShell" yazıp açın.',
      'Aşağıdaki komutu kopyalayıp PowerShell\'e yapıştırın ve Enter\'a basın.',
      'Çıkan sayı ekranınızın inç değeridir; listeden en yakınını seçin. Birden fazla satır ' +
        'çıkarsa bu sayfanın açık olduğu ekranınkini seçin.',
    ],
    command: WINDOWS_COMMAND,
    commandNote: 'Yalnızca monitörün bildirdiği boyutu okur, bilgisayarda hiçbir şeyi değiştirmez.',
  },
  mac: {
    steps: [
      'Ekranın sol üstündeki Elma menüsüne () tıklayın.',
      '"Bu Mac Hakkında"yı seçin.',
      'Ekran satırında inç yazar (ör. "13,6 inç"); listeden aynısını seçin.',
    ],
  },
  linux: {
    steps: [
      'Bir terminal açın (çoğu dağıtımda Ctrl+Alt+T).',
      'Aşağıdaki komutu kopyalayıp yapıştırın ve Enter\'a basın. Kurulum ya da şifre gerekmez.',
      'Çıkan sayı ekranınızın inç değeridir; listeden en yakınını seçin. Birden fazla satır ' +
        'çıkarsa bu sayfanın açık olduğu ekranınkini seçin.',
      '"not found" yazarsa Linux büyük ihtimalle sanal makinede (VirtualBox, VMware) çalışıyor: ' +
        'asıl bilgisayarın ekranının inç değerini seçin (Windows ise Windows sekmesindeki komutla ' +
        'öğrenebilirsiniz).',
    ],
    command: LINUX_COMMAND,
    commandNote: 'Yalnızca ekranın bildirdiği boyutu okur, bilgisayarda hiçbir şeyi değiştirmez.',
  },
};
