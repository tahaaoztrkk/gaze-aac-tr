/**
 * `?kamera`: yüz koordinatlarını bir referansla karşılaştırma paneli.
 *
 * 1. Kullanıcı sabit noktaya bakar, R ile referans alınır.
 * 2. Yüzünü oynatır (kaş, kapak, baş); fark canlı görünür.
 * 3. C ile o anki fark sütun olarak dondurulur, denemeler yan yana durur.
 *
 * Ölçüm tuşa basınca hemen değil 2 sn sonra başlar: kullanıcı tuştan gözünü
 * alıp noktaya dönebilsin. Değerler yalnızca bellektedir (KVKK).
 */

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';

import {
  FACE_POINTS,
  SIGNALS,
  buildReference,
  compareFace,
  faceAxes,
  fromFace,
  measureFace,
  summarize,
  type FaceDiff,
  type FaceMeasure,
  type FaceReference,
} from './faceCoords';
import type { FaceFrame } from './useFaceTracking';

export type FrameListener = (frame: FaceFrame, canvas: HTMLCanvasElement | null) => void;

const DELAY_S = 2;
const COLLECT_S = 1.5;
const LIVE_FRAMES = 8;
const LIVE_PERIOD_S = 0.2;
const MIN_FRAMES = 10;
const MAX_SNAPSHOTS = 5;
const LABELS = [
  'Kaş kaldırma',
  'Gözü kocaman açma',
  'Gözü kısma',
  'Başı eğme',
  'Başı çevirme',
  'Yaklaşma / uzaklaşma',
  'Hiç oynamadan (kontrol)',
  'Diğer',
];

interface Job {
  kind: 'reference' | 'compare';
  label: string;
  start: number;
  frames: FaceMeasure[];
}

interface Snapshot {
  id: number;
  label: string;
  diff: FaceDiff;
}

function signed(value: number, digits = 2): string {
  const text = Math.abs(value).toFixed(digits).replace('.', ',');
  return Number(value.toFixed(digits)) === 0 ? text : `${value > 0 ? '+' : '−'}${text}`;
}

/** Eksenler, 10 mm'lik çentikler ve referanstan şimdiki yere oklar. */
function drawAxes(canvas: HTMLCanvasElement, frame: FaceFrame, reference: FaceReference | null) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !frame.landmarks) return;
  const aspect = frame.videoWidth / frame.videoHeight;
  const axes = faceAxes(frame.landmarks, aspect);
  const now = measureFace(frame.landmarks, aspect);
  if (!axes || !now) return;
  const px = (point: readonly [number, number]): [number, number] => {
    const [x, y] = fromFace(point, axes);
    return [x * canvas.width, y * aspect * canvas.height];
  };
  const line = (from: readonly [number, number], to: readonly [number, number]) => {
    ctx.beginPath();
    ctx.moveTo(...px(from));
    ctx.lineTo(...px(to));
    ctx.stroke();
  };
  // Tuval CSS ile aynalanır; yazı düz okunsun diye burada ters çevrilir.
  const text = (value: string, at: readonly [number, number]) => {
    const [x, y] = px(at);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.fillText(value, 0, 0);
    ctx.restore();
  };

  ctx.lineWidth = 2;
  ctx.strokeStyle = '#4c8dff';
  ctx.fillStyle = '#4c8dff';
  ctx.font = `${Math.round(canvas.width / 70)}px sans-serif`;
  line([-80, 0], [80, 0]);
  line([0, -110], [0, 70]);
  for (let mm = -80; mm <= 80; mm += 10) line([mm, -1.5], [mm, 1.5]);
  for (let mm = -110; mm <= 70; mm += 10) line([-1.5, mm], [1.5, mm]);
  text('+x (sağın)', [84, 2]);
  text('+y', [2, 73]);
  if (!reference) return;

  const diff = compareFace(reference, now);
  reference.points.forEach((point, i) => {
    const changed = diff.points[i]?.changed ?? false;
    const current = now.points[i];
    if (!current) return;
    ctx.strokeStyle = changed ? '#ff6b6b' : '#f4f6fa';
    ctx.lineWidth = changed ? 3 : 1;
    const [x, y] = px(point);
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.stroke();
    if (changed) line(point, current);
  });
}

interface Props {
  listenerRef: MutableRefObject<FrameListener>;
  running: boolean;
}

export function FaceCompare({ listenerRef, running }: Props) {
  const [reference, setReference] = useState<FaceReference | null>(null);
  const [live, setLive] = useState<FaceMeasure | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [label, setLabel] = useState(LABELS[0] ?? '');
  const [message, setMessage] = useState('');
  const referenceRef = useRef<FaceReference | null>(null);
  const jobRef = useRef<Job | null>(null);
  const recentRef = useRef<FaceMeasure[]>([]);
  const liveAtRef = useRef(0);
  const nextIdRef = useRef(1);

  listenerRef.current = (frame, canvas) => {
    if (canvas) drawAxes(canvas, frame, referenceRef.current);
    const measure = frame.landmarks
      ? measureFace(frame.landmarks, frame.videoWidth / frame.videoHeight)
      : null;

    if (measure) {
      recentRef.current = [...recentRef.current.slice(1 - LIVE_FRAMES), measure];
    } else {
      recentRef.current = [];
    }
    if (frame.t - liveAtRef.current > LIVE_PERIOD_S) {
      liveAtRef.current = frame.t;
      setLive(summarize(recentRef.current));
    }

    const job = jobRef.current;
    if (!job) return;
    const elapsed = frame.t - job.start;
    if (elapsed < DELAY_S) {
      setMessage(`Noktaya bak… ${Math.ceil(DELAY_S - elapsed)}`);
      return;
    }
    if (measure) job.frames.push(measure);
    if (elapsed < DELAY_S + COLLECT_S) {
      setMessage('Ölçülüyor, kıpırdama…');
      return;
    }
    jobRef.current = null;
    if (job.frames.length < MIN_FRAMES) {
      setMessage('Yüz yeterince görünmedi, yeniden dene.');
      return;
    }
    if (job.kind === 'reference') {
      referenceRef.current = buildReference(job.frames);
      setReference(referenceRef.current);
      setSnapshots([]);
      setMessage('Referans alındı. Şimdi yüzünü oynat, farkı izle; C ile sütun olarak kaydet.');
      return;
    }
    const now = summarize(job.frames);
    if (!now || !referenceRef.current) return;
    const diff = compareFace(referenceRef.current, now);
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    setSnapshots((prev) => [...prev, { id, label: job.label, diff }].slice(-MAX_SNAPSHOTS));
    setMessage(`"${job.label}" eklendi.`);
  };

  const start = useCallback(
    (kind: Job['kind']) => {
      if (!running || jobRef.current || (kind === 'compare' && !referenceRef.current)) return;
      jobRef.current = { kind, label, start: performance.now() / 1000, frames: [] };
    },
    [running, label],
  );

  useEffect(() => {
    if (!running) jobRef.current = null;
  }, [running]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.target instanceof HTMLSelectElement) return;
      const key = event.key.toLowerCase();
      if (key === 'r') start('reference');
      else if (key === 'c') start('compare');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [start]);

  const diff = reference && live ? compareFace(reference, live) : null;
  const cell = (changed: boolean | undefined) => (changed ? 'is-changed' : undefined);

  return (
    <section className="face-compare">
      <div className="face-compare__target" aria-hidden="true">
        <span />
      </div>
      <p className="face-compare__message" role="status">
        {message || 'Kırmızı noktaya bak, yüzün rahatken R’ye bas: referans alınır.'}
      </p>

      <div className="face-compare__actions">
        <button type="button" disabled={!running} onClick={() => start('reference')}>
          1. Referans al (R)
        </button>
        <label>
          Ne değiştireceksin?{' '}
          <select
            value={label}
            onChange={(event) => {
              setLabel(event.target.value);
              // Odak seçimde kalırsa C tuşu çalışmaz.
              event.target.blur();
            }}
          >
            {LABELS.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!running || !reference} onClick={() => start('compare')}>
          2. Karşılaştır (C)
        </button>
        <button type="button" disabled={snapshots.length === 0} onClick={() => setSnapshots([])}>
          Sütunları temizle
        </button>
      </div>

      <div className="face-compare__scroll">
        <table>
          <thead>
            <tr>
              <th>Bakış ölçümleri</th>
              <th>Referans</th>
              <th>Şimdi</th>
              <th>Fark</th>
              {snapshots.map((snapshot) => (
                <th key={snapshot.id}>{snapshot.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SIGNALS.map((signal, i) => (
              <tr key={signal.key}>
                <th>
                  {signal.name} ({signal.unit})
                </th>
                <td>{reference ? signed(reference.signals[i] ?? 0) : '–'}</td>
                <td>{live ? signed(live.signals[i] ?? 0) : '–'}</td>
                <td className={cell(diff?.signals[i]?.changed)}>
                  {diff ? signed(diff.signals[i]?.delta ?? 0) : '–'}
                </td>
                {snapshots.map((snapshot) => (
                  <td key={snapshot.id} className={cell(snapshot.diff.signals[i]?.changed)}>
                    {signed(snapshot.diff.signals[i]?.delta ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <thead>
            <tr>
              <th>Yüz noktaları (x ; y, mm)</th>
              <th>Referans</th>
              <th>Şimdi</th>
              <th>Fark</th>
              {snapshots.map((snapshot) => (
                <th key={snapshot.id}>{snapshot.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FACE_POINTS.map((point, i) => {
              const pair = (value: readonly [number, number] | undefined) =>
                value ? `${signed(value[0], 1)} ; ${signed(value[1], 1)}` : '–';
              const change = (entry: FaceDiff['points'][number] | undefined) =>
                entry ? `${signed(entry.dx, 1)} ; ${signed(entry.dy, 1)}` : '–';
              return (
                <tr key={point.index}>
                  <th>{point.name}</th>
                  <td>{pair(reference?.points[i])}</td>
                  <td>{pair(live?.points[i])}</td>
                  <td className={cell(diff?.points[i]?.changed)}>{change(diff?.points[i])}</td>
                  {snapshots.map((snapshot) => (
                    <td key={snapshot.id} className={cell(snapshot.diff.points[i]?.changed)}>
                      {change(snapshot.diff.points[i])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="face-compare__note">
        Kırmızı: referanstaki titremeden belirgin büyük değişim. Merkez iki dış göz köşesinin
        ortası; x artı senin sağın, y artı yukarı. mm yaklaşıktır (dış köşeler arası 90 mm
        sayılır). Baş dönünce burun ve çene gibi noktalar yüzün oynamasa da kayar. Hiçbir değer
        kaydedilmez.
      </p>
    </section>
  );
}
