/**
 * WebSocket oturumunun React tarafı.
 *
 * Tüm sunucu mesajları tek yerde işlenir ve bileşenlerin kullanacağı sade
 * bir durum nesnesine indirgenir. Bileşenler WebSocket'i hiç görmez.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { GazeSocket, type ConnectionState } from '@/lib/ws';
import type {
  Candidate,
  ClientMessage,
  GazeTarget,
  ServerMessage,
  ServerStudyPlan,
} from '@/types/messages';

/**
 * İstenen aday sayısı (`top_k`). Ön kayıttaki ilk-5 ölçütü bu sayıya bağlıdır
 * (docs/hipotezler.md); aday listesi de bu kadar yuvayı tek satıra dizer.
 */
export const CANDIDATE_COUNT = 5;

export interface ScreenInfo {
  /** backend/.env SCREEN_WIDTH_CM (cetvelle); `null` ise ekran boyutu kullanıcıya sorulur. */
  widthCm: number | null;
  distanceCm: number;
}

export interface SessionState {
  connection: ConnectionState;
  sessionId: string | null;
  gazeSource: string | null;
  expanderProvider: string | null;
  dwellMs: number;
  /** Ekranın fiziksel ölçüleri (backend/.env); kalibrasyon hatasını dereceye çevirmek için. */
  screen: ScreenInfo | null;
  gaze: { x: number; y: number } | null;
  dwellTargetId: string | null;
  dwellProgress: number;
  candidates: Candidate[];
  /** Son aday listesinin ait olduğu kısaltma; boş sonucu "istenmedi"den ayırır. */
  candidatesFor: string | null;
  lastLatencyMs: number | null;
  calibrationErrorDeg: number | null;
  /** Kullanıcı testi planı; `study_start` sonrası gelir. */
  studyPlan: ServerStudyPlan | null;
  lastError: string | null;
}

const INITIAL: SessionState = {
  connection: 'connecting',
  sessionId: null,
  gazeSource: null,
  expanderProvider: null,
  dwellMs: 700,
  screen: null,
  gaze: null,
  dwellTargetId: null,
  dwellProgress: 0,
  candidates: [],
  candidatesFor: null,
  lastLatencyMs: null,
  calibrationErrorDeg: null,
  studyPlan: null,
  lastError: null,
};

export interface UseGazeSessionResult {
  state: SessionState;
  send: (message: ClientMessage) => void;
  sendTargets: (targets: GazeTarget[]) => void;
  sendGaze: (x: number, y: number, t: number, confidence?: number) => void;
  requestExpansion: (abbreviation: string, scheme: string, context?: string) => void;
  /** Söylenen cümleden sonra eski adaylar ekranda kalmasın. */
  clearCandidates: () => void;
}

export function useGazeSession(
  onSelection: (targetId: string) => void,
): UseGazeSessionResult {
  const [state, setState] = useState<SessionState>(INITIAL);
  const socketRef = useRef<GazeSocket | null>(null);
  /** Yanıtı beklenen son kısaltma; başka kısaltmanın adayları yok sayılır. */
  const pendingExpansionRef = useRef<string | null>(null);

  // Seçim geri çağrısı her render'da değişir; ref ile sabitlenmezse
  // WebSocket her render'da yeniden kurulur.
  const selectionRef = useRef(onSelection);
  selectionRef.current = onSelection;

  useEffect(() => {
    const socket = new GazeSocket({
      onStateChange: (connection) => setState((prev) => ({ ...prev, connection })),
      onOpen: () =>
        socket.send({
          type: 'hello',
          screen_width: window.innerWidth,
          screen_height: window.innerHeight,
        }),
      onMessage: (message: ServerMessage) => {
        switch (message.type) {
          case 'ready':
            setState((prev) => ({
              ...prev,
              sessionId: message.session_id,
              gazeSource: message.gaze_source,
              expanderProvider: message.expander_provider,
              dwellMs: message.dwell_ms,
              screen: {
                widthCm: message.screen_width_cm ?? null,
                distanceCm: message.screen_distance_cm,
              },
            }));
            break;

          case 'gaze':
            setState((prev) => ({ ...prev, gaze: { x: message.x, y: message.y } }));
            break;

          case 'dwell_progress':
            setState((prev) => ({
              ...prev,
              dwellTargetId: message.target_id,
              dwellProgress: message.progress,
            }));
            break;

          case 'selection':
            setState((prev) => ({ ...prev, dwellTargetId: null, dwellProgress: 0 }));
            selectionRef.current(message.target_id);
            break;

          case 'candidates':
            // Sunucu derlem önerilerini önce, tam listeyi sonra yollar. Bu arada
            // cümle söylenip liste temizlendiyse geç gelen liste gösterilmez.
            if (message.abbreviation !== pendingExpansionRef.current) break;
            setState((prev) => ({
              ...prev,
              candidates: message.candidates,
              candidatesFor: message.abbreviation,
              lastLatencyMs: message.latency_ms,
            }));
            break;

          case 'calibration_result':
            setState((prev) => ({
              ...prev,
              calibrationErrorDeg: message.mean_error_deg ?? null,
              lastError: message.ok ? null : (message.message ?? 'Kalibrasyon başarısız'),
            }));
            break;

          case 'study_plan':
            setState((prev) => ({ ...prev, studyPlan: message, lastError: null }));
            break;

          case 'error':
            setState((prev) => ({ ...prev, lastError: message.detail }));
            break;
        }
      },
    });

    socketRef.current = socket;
    socket.connect();

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, []);

  const send = useCallback((message: ClientMessage) => {
    socketRef.current?.send(message);
  }, []);

  const sendTargets = useCallback(
    (targets: GazeTarget[]) => send({ type: 'targets', targets }),
    [send],
  );

  const sendGaze = useCallback(
    (x: number, y: number, t: number, confidence = 1) =>
      send({ type: 'gaze', point: { x, y, t, confidence } }),
    [send],
  );

  const requestExpansion = useCallback(
    (abbreviation: string, scheme: string, context?: string) => {
      pendingExpansionRef.current = abbreviation;
      send({
        type: 'expand',
        abbreviation,
        scheme,
        context: context ?? null,
        top_k: CANDIDATE_COUNT,
      });
    },
    [send],
  );

  const clearCandidates = useCallback(() => {
    pendingExpansionRef.current = null;
    setState((prev) => ({ ...prev, candidates: [], candidatesFor: null }));
  }, []);

  return { state, send, sendTargets, sendGaze, requestExpansion, clearCandidates };
}
