/**
 * Ekran boyutu sorusu (kamera modu, kalibrasyondan önce).
 *
 * Kullanıcı köşegeni listeden seçer. "Bilmiyorum" altında, tarayıcıdan tespit
 * edilen işletim sistemine göre kopyalanabilir komut ya da menü yolu çıkar;
 * sistem yanlış tespit edildiyse sekmeden değiştirilir. Seçim tarayıcıda
 * saklanır (screenSize.ts). backend/.env'de SCREEN_WIDTH_CM yazılıysa bu ekran
 * hiç açılmaz.
 *
 * Asıl kullanıcı konuşamayan ve hareket edemeyen biri olduğu için bu adımı
 * yanındaki kişi (bakıcı ya da deneyi yürüten) fareyle yapar; metin ona
 * yazıldı.
 */

import { useMemo, useState } from 'react';

import {
  MAX_INCHES,
  MIN_INCHES,
  PLATFORMS,
  PLATFORM_HELP,
  PLATFORM_LABEL,
  SCREEN_INCHES,
  detectPlatform,
  formatInches,
  isValidInches,
  widthCmFromInches,
  type Platform,
} from '@/features/gaze/screenSize';

interface Props {
  /** Daha önce seçilen değer (değiştirme için açıldıysa). */
  initial: number | null;
  onConfirm: (inches: number) => void;
  /** Yalnızca daha önce seçilmiş bir değer varsa vazgeçilebilir. */
  onCancel?: () => void;
}

const OTHER = 'other';

export function ScreenSizeDialog({ initial, onConfirm, onCancel }: Props) {
  const detected = useMemo(() => detectPlatform(), []);
  const [platform, setPlatform] = useState<Platform>(detected ?? 'windows');
  const [choice, setChoice] = useState<string>(() => {
    if (initial === null) return '';
    return SCREEN_INCHES.includes(initial) ? String(initial) : OTHER;
  });
  const [custom, setCustom] = useState(() =>
    initial !== null && !SCREEN_INCHES.includes(initial) ? formatInches(initial) : '',
  );
  const [showHelp, setShowHelp] = useState(false);
  const [copied, setCopied] = useState(false);

  const inches = choice === OTHER ? Number(custom.replace(',', '.')) : Number(choice);
  const valid = choice !== '' && isValidInches(inches);
  const widthCm = valid ? widthCmFromInches(inches, window.screen.width, window.screen.height) : 0;
  const help = PLATFORM_HELP[platform];

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Pano izni yoksa kullanıcı komutu kutudan seçip kopyalayabilir.
    }
  };

  return (
    <div className="screen-size" role="dialog" aria-modal="true" aria-labelledby="screen-size-title">
      <div className="screen-size__panel">
        <h2 id="screen-size-title">Ekranınızın boyutu</h2>
        <p className="calibration__dim">
          Kalibrasyon hatasını dereceye çevirmek için gerekli. Bir kez sorulur, bu tarayıcı
          hatırlar.
        </p>

        <label className="screen-size__field">
          <span>Köşegen (inç)</span>
          <select value={choice} onChange={(event) => setChoice(event.target.value)}>
            <option value="" disabled>
              Seçin…
            </option>
            {SCREEN_INCHES.map((value) => (
              <option key={value} value={String(value)}>
                {formatInches(value)}″
              </option>
            ))}
            <option value={OTHER}>Listede yok, elle yazacağım</option>
          </select>
        </label>

        {choice === OTHER && (
          <label className="screen-size__field">
            <span>
              İnç ({MIN_INCHES}–{MAX_INCHES})
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={custom}
              placeholder="ör. 15,6"
              onChange={(event) => setCustom(event.target.value)}
            />
          </label>
        )}

        <p className="calibration__dim screen-size__result">
          {valid
            ? `Genişlik ≈ ${widthCm.toFixed(1).replace('.', ',')} cm (ekran oranından hesaplandı)`
            : ' '}
        </p>

        <button
          type="button"
          className="screen-size__toggle"
          aria-expanded={showHelp}
          onClick={() => setShowHelp((open) => !open)}
        >
          {showHelp ? 'Yardımı gizle' : 'Bilmiyorum, nasıl öğrenirim?'}
        </button>

        {showHelp && (
          <div className="screen-size__help">
            <div className="screen-size__tabs" role="tablist">
              {PLATFORMS.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={item === platform}
                  className={item === platform ? 'is-active' : undefined}
                  onClick={() => setPlatform(item)}
                >
                  {PLATFORM_LABEL[item]}
                </button>
              ))}
            </div>
            <ol>
              {help.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {help.command && (
              <>
                <div className="screen-size__command">
                  <code>{help.command}</code>
                  <button type="button" onClick={() => void copy(help.command ?? '')}>
                    {copied ? 'Kopyalandı ✓' : 'Kopyala'}
                  </button>
                </div>
                {help.commandNote && <p className="calibration__dim">{help.commandNote}</p>}
              </>
            )}
          </div>
        )}

        <div className="calibration__actions">
          <button type="button" disabled={!valid} onClick={() => onConfirm(inches)}>
            Devam
          </button>
          {onCancel && (
            <button type="button" className="calibration__secondary" onClick={onCancel}>
              Vazgeç
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
