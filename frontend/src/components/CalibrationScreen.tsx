/**
 * Kamera modunda kalibrasyon ekranı ve canlı bakış uyarısı.
 *
 * Kalibrasyon tam ekran yapılır; klavye de aynı pencere boyutunda kullanılmalı
 * (K4d). Akış ?bakis ile aynı: baş sabitken 9 nokta, sonra dört baş pozunda
 * beşer nokta. Sonra modele girmeyen 6 doğrulama noktasında hata ölçülür ve
 * derece olarak θ ile karşılaştırılır (ön kayıt: θ = atan((k/2)/mesafe)).
 * Deneyi yürüten sonucu not formuna yazar; kabul ya da yeniden kalibrasyon
 * kararı onundur, arayüz yalnızca sayar ve gösterir.
 *
 * Ekran boyutu kalibrasyondan önce ScreenSizeDialog ile sorulur (.env'de
 * SCREEN_WIDTH_CM yoksa); kurulum ekranında gösterilir ve değiştirilebilir.
 *
 * İmleç durduğunda nedeni yazılır: sessizce donmak en kötüsü.
 */

import type { HeadShift, HoldReason, PostureWarning } from '@/features/gaze/browserGaze';
import { formatInches } from '@/features/gaze/screenSize';
import {
  MAX_CALIBRATION_ATTEMPTS,
  type CalibrationCheck,
  type RecenterDiagnostic,
  type ScreenSize,
  type WebcamGaze,
} from '@/features/gaze/useWebcamGaze';

interface Props {
  gaze: WebcamGaze;
  /** Hesapta kullanılacak ekran ölçüsü (kurulum ekranında gösterilir). */
  screen?: ScreenSize | null;
  /** Ekran boyutu kullanıcı seçimiyse değiştirme; .env'den geliyorsa yok. */
  onChangeScreen?: () => void;
  /** Yalnızca `?bakis`: kalibrasyonun ham sayılarını indir (teşhis). */
  onDownload?: () => void;
}

/** "16″ (≈ 35,4 cm genişlik)" ya da "35,4 cm (cetvelle, .env)". */
function screenText(
  widthCm: number,
  source: ScreenSize['widthSource'],
  inches: number | null,
): string {
  const cm = fmt(widthCm);
  return source === 'user' && inches !== null
    ? `${formatInches(inches)}″ (≈ ${cm} cm genişlik, siz seçtiniz)`
    : `${cm} cm genişlik (cetvelle ölçülmüş, backend/.env)`;
}

function trackingText(gaze: WebcamGaze): string {
  const { status } = gaze;
  if (status.state === 'running') return `Kamera hazır (${status.delegate}).`;
  if (status.state === 'error') return status.message;
  if (status.state === 'loading') return `${status.step}…`;
  return 'Kamera bekleniyor…';
}

export function CalibrationScreen({ gaze, screen = null, onChangeScreen, onDownload }: Props) {
  const { phase, view } = gaze;
  if (phase === 'off' || phase === 'live') return null;

  if (phase === 'needs_calibration') {
    const ready = gaze.status.state === 'running';
    return (
      <div className="calibration calibration--setup">
        <h2>Kalibrasyon</h2>
        <p>
          Yaklaşık 90 saniye sürer. Önce başın sabitken dokuz noktaya bakacaksın, sonra yazının
          istediği gibi başını hafifçe çevirip beşer noktaya, en son başın düzken birkaç noktaya daha. Nokta yeşilken bakmaya devam et.
        </p>
        <p className={gaze.status.state === 'error' ? 'calibration__error' : 'calibration__dim'}>
          {trackingText(gaze)}
        </p>
        {gaze.message && <p className="calibration__error">{gaze.message}</p>}
        <button type="button" disabled={!ready} onClick={gaze.calibrate}>
          Kalibrasyonu başlat
        </button>
        {screen && (
          <p className="calibration__dim">
            Ekran: {screenText(screen.widthCm, screen.widthSource, screen.inches)}
            {onChangeScreen && (
              <>
                {' '}
                <button type="button" className="calibration__link" onClick={onChangeScreen}>
                  Değiştir
                </button>
              </>
            )}
          </p>
        )}
      </div>
    );
  }

  if (phase === 'validated') {
    return <CheckResult gaze={gaze} onDownload={onDownload} />;
  }

  const point = view?.point ?? null;
  const label =
    phase === 'recentering' ? 'Ortalama' : phase === 'validating' ? 'Doğrulama' : 'Kalibrasyon';
  return (
    <div className="calibration">
      {view?.pose && (
        <div className="calibration__pose">
          <h2>
            Başını hafifçe <strong>{view.pose}</strong> çevir.
          </h2>
          <p>
            {view.poseReady
              ? 'Tamam, böyle kal…'
              : view.poseWrongWay
                ? 'Ters yöne döndün, diğer tarafa çevir.'
                : view.directionChecked
                  ? 'Yeterince dönünce çubuk dolar ve kendiliğinden devam eder.'
                  : 'Yeterince dönünce çubuk dolar ve kendiliğinden devam eder. (Bu adımda yön ' +
                    'otomatik denetlenmiyor; yazıdaki yöne döndüğünden emin ol.)'}
          </p>
          <div className="calibration__meter" aria-hidden="true">
            <div style={{ width: `${(view.poseProgress ?? 0) * 100}%` }} />
          </div>
        </div>
      )}

      {phase === 'recentering' && (
        <h2 className="calibration__hint">
          Kafanı/mesafeni değiştirmeden şu iki noktaya bak; baş pozun buna göre ayarlanacak.
        </h2>
      )}

      {view?.settling && (
        <h2 className="calibration__hint">
          Başını düzelt, ilk dokuz noktadaki gibi otur. Birazdan noktalar yeniden çıkacak.
        </h2>
      )}

      {gaze.posture && !view?.pose && (
        <div className="gaze-hold" role="status">
          {POSTURE_TEXT[gaze.posture]}
        </div>
      )}

      {point && (
        <div
          className={`calibration__dot${view?.collecting ? ' calibration__dot--collecting' : ''}`}
          style={{ left: `${point[0] * 100}%`, top: `${point[1] * 100}%` }}
          aria-hidden="true"
        />
      )}

      <p className="calibration__footer">
        {label} · adım {view?.step ?? 0}/{view?.totalSteps ?? 0} · Esc: iptal
      </p>
    </div>
  );
}

/** Ondalık virgülle: 2.345 → "2,3". */
function fmt(value: number, digits = 1): string {
  return value.toFixed(digits).replace('.', ',');
}

type Verdict = 'pass' | 'fail' | 'exclude' | 'unknown';

export function verdictOf(check: CalibrationCheck): Verdict {
  if (!check.result || check.thetaDeg === null) return 'unknown';
  if (check.result.meanDeg <= check.thetaDeg) return 'pass';
  return check.attempt >= MAX_CALIBRATION_ATTEMPTS ? 'exclude' : 'fail';
}

/** 0,052 → "+5,2". */
function percentText(value: number): string {
  return `${value >= 0 ? '+' : '−'}${fmt(Math.abs(value) * 100)}`;
}

/** Baş farkı, yüz boyunun yüzdesi olarak (derece değil; kabaca karşılaştırmak için). */
function headText(shift: HeadShift | null): string {
  if (!shift) return 'ölçülemedi';
  return `yatay ${percentText(shift.yaw)}, dikey ${percentText(shift.pitch)}`;
}

function RecenterDetails({ info }: { info: RecenterDiagnostic }) {
  const { report, withoutDeg, withDeg, headAtRecenter, headAtValidation } = info;
  const outcome =
    report.outcome === 'applied'
      ? 'uygulandı'
      : report.outcome === 'rejected'
        ? `REDDEDİLDİ (sınırı aşan: ${report.rejectedBy.join(', ')})`
        : 'yapılamadı (yeterli örnek yok)';
  const deg = (value: number | null) => (value === null ? '–' : `${fmt(value)}°`);
  return (
    <p className="calibration__details calibration__diagnostic">
      Ortalama düzeltmesi (teşhis): {outcome}. Hata düzeltmesiz {deg(withoutDeg)}, düzeltmeyle{' '}
      {deg(withDeg)}.
      <br />
      Başın ilk 9 noktaya göre farkı (yüz boyunun %’si): ortalamada {headText(headAtRecenter)} ·
      doğrulamada {headText(headAtValidation)}.
    </p>
  );
}

function CheckResult({ gaze, onDownload }: Props) {
  const check = gaze.check;
  if (!check) return null;
  const { result, thetaDeg, keyShortCm, attempt, screenWidthCm, screenWidthSource, screenInches } =
    check;
  const verdict = verdictOf(check);

  return (
    <div className="calibration calibration--setup calibration--result">
      <h2>Kalibrasyon sonucu</h2>
      <p className="calibration__dim">
        Deneme {attempt}/{MAX_CALIBRATION_ATTEMPTS} · sonucu not formuna yazın
      </p>

      {result ? (
        <p className="calibration__score">
          Ortalama hata: <strong>{fmt(result.meanDeg)}°</strong>
          {thetaDeg !== null && <> · sınır θ: {fmt(thetaDeg)}°</>}
        </p>
      ) : (
        <p className="calibration__error">
          Hata ölçülemedi: bir doğrulama noktasında geçerli kare yok (gözler kapalı mıydı?).
        </p>
      )}

      {verdict === 'pass' && <p className="calibration__ok">✓ Sınırın altında.</p>}
      {verdict === 'fail' && (
        <p className="calibration__error">
          ✗ Sınırın üstünde: yeniden kalibre edin (kalan hak:{' '}
          {MAX_CALIBRATION_ATTEMPTS - attempt}).
        </p>
      )}
      {verdict === 'exclude' && (
        <p className="calibration__error">
          ✗ {MAX_CALIBRATION_ATTEMPTS}. denemede de sınır aşıldı. Ön kayıt kuralına göre katılımcı
          iki koşuldan da dışlanır.
        </p>
      )}
      {result && thetaDeg === null && (
        <p className="calibration__error">
          Ekran ölçüsü bilinmiyor: sunucuya bağlı mısınız?
        </p>
      )}

      {result && (
        <p className="calibration__details">
          Yatay {fmt(result.horizontalDeg)}° · dikey {fmt(result.verticalDeg)}° · medyan{' '}
          {fmt(result.medianDeg)}° · {result.frames} kare ({result.skipped} kırpış atlandı)
          {screenWidthCm !== null && screenWidthSource !== null && (
            <>
              <br />
              Ekran: {screenText(screenWidthCm, screenWidthSource, screenInches)}.
            </>
          )}
          {keyShortCm !== null && (
            <>
              <br />θ, tuşun kısa kenarından ({fmt(keyShortCm)} cm) hesaplandı; deney ekranında
              cetvelle doğrulayın.
            </>
          )}
        </p>
      )}

      {result && (
        <p className="calibration__details calibration__diagnostic">
          Nokta başına (teşhis, madde 1 kapanınca kaldırılır):{' '}
          {result.perPoint
            .map(
              (p) =>
                `(${Math.round(p.target[0] * 100)}%,${Math.round(p.target[1] * 100)}%) dikey ${fmt(
                  p.verticalDeg,
                )}°${p.dyDeg >= 0 ? '↓' : '↑'} yatay ${fmt(p.horizontalDeg)}°`,
            )
            .join(' · ')}
        </p>
      )}

      {gaze.videoSize && (
        <p className="calibration__details calibration__diagnostic">
          Kamera: {gaze.videoSize.width}×{gaze.videoSize.height}
          {gaze.stats && <> · {gaze.stats.fps.toFixed(0)} fps</>}
        </p>
      )}

      {check.recenter && <RecenterDetails info={check.recenter} />}
      {!check.recenter && (
        <p className="calibration__details calibration__diagnostic">
          {result && check.legacy && (
            <>
              Aynı karelerde: eski ölçüm {fmt(check.legacy.meanDeg)}° (dikey{' '}
              {fmt(check.legacy.verticalDeg)}°), yeni ölçüm (dengeli karma) {fmt(result.meanDeg)}° (dikey{' '}
              {fmt(result.verticalDeg)}°).
              <br />
            </>
          )}
          İnce ayar (5 nokta):{' '}
          {check.fineTune.applied ? (
            <>
              uygulandı, kaydırma yatay {percentText(check.fineTune.shiftX)}, dikey{' '}
              {percentText(check.fineTune.shiftY)} (ekranın %’si).
              {result && check.fineTune.withoutDeg !== null && (
                <>
                  {' '}
                  Hata ince ayarsız {fmt(check.fineTune.withoutDeg)}°, ince ayarla{' '}
                  {fmt(result.meanDeg)}°.
                </>
              )}
            </>
          ) : (
            'yapılamadı (yeterli geçerli nokta yok).'
          )}
          <br />
          Otomatik ortalama kapalı (deneme). Doğrulamada başın ilk 9 noktaya göre farkı (yüz
          boyunun %’si): {headText(check.headAtValidation)}.
        </p>
      )}

      <div className="calibration__actions">
        <button type="button" onClick={gaze.calibrate}>
          Yeniden kalibre et (K)
        </button>
        <button type="button" className="calibration__secondary" onClick={gaze.accept}>
          Devam et (Enter)
        </button>
        {onDownload && (
          <button type="button" className="calibration__secondary" onClick={onDownload}>
            Sayıları indir
          </button>
        )}
      </div>
    </div>
  );
}

const HOLD_TEXT: Record<HoldReason, string> = {
  no_face: 'Yüzün bulunamıyor: kameranın görüş alanına gel.',
  blink: 'Gözlerin kapalı görünüyor.',
  head: 'Başın kalibrasyondaki konumdan uzaklaştı: biraz geri getir ya da Boşluk ile ortala.',
  window: 'Pencere boyutu kalibrasyondakinden farklı: tam ekrana dön ya da yeniden kalibre et.',
};

const POSTURE_TEXT: Record<PostureWarning, string> = {
  near: 'Ekrana yaklaştın: biraz geri git.',
  far: 'Ekrandan uzaklaştın: biraz yaklaş.',
  head: 'Başın ilk konumundan kaydı: baştaki gibi düz tut.',
};

export function GazeHoldBanner({ gaze }: Props) {
  if (gaze.phase !== 'live') return null;
  if (!gaze.hold) {
    return gaze.posture ? (
      <div className="gaze-hold" role="status">
        {POSTURE_TEXT[gaze.posture]}
      </div>
    ) : null;
  }
  return (
    <div className="gaze-hold" role="status">
      <span>{HOLD_TEXT[gaze.hold]}</span>
      {gaze.hold === 'window' && (
        <button
          type="button"
          onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}
        >
          Tam ekran
        </button>
      )}
    </div>
  );
}
