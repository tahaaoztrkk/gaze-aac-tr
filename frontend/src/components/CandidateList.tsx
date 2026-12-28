/**
 * Aday cümle listesi.
 *
 * Yalnızca geri kontrolden geçen adaylar gösterilir: kısaltması girdiyle
 * eşleşmeyen bir cümleyi kullanıcıya sunmak, seçtiğinde yanlış cümle
 * söyletir.
 *
 * Adayların dwell hedefleri ekrandaki konumlarından ölçülür. Liste akışta
 * yer aldığı için konumu üstündeki alanlara (durum çubuğu, hedef cümle,
 * kısaltma) bağlı; sabit koordinat verilirse kullanıcı bir adaya bakar,
 * dwell başkasını seçer.
 *
 * Adaylar tek satırda, yan yana durur (26 Aralık). Kalibrasyon eşiği θ harf
 * tuşunun kısa kenarından hesaplanır (docs/hipotezler.md, Bölüm 5); kısa kenarı
 * tuşunkinden küçük bir hedef, θ'yı geçen kalibrasyonda bile kayar. Önceden
 * adaylar alt alta (ya da iki sütunda üç satır) diziliyordu ve kutucuğun
 * yüksekliği tuşunkinin %24–46'sıydı; dikey hata büyük olduğu için bakış komşu
 * adaya geçiyordu. Tek satırda her aday üst alanın bütün yüksekliğini alır.
 * Yuva sayısı istenen aday sayısıdır: az aday gelirse sağda boş yuva kalır,
 * adayların yeri değişmez.
 *
 * 6×2 ızgarada (28 Aralık) tuşun kısa kenarı eni oldu ve büyüdü. Adayın hem
 * eni hem boyu bu kenardan küçük olmamalı: deneyde hedef cümle bu yüzden
 * adayların üstünde değil, sol sütunda (App.tsx), sol sütun da dar
 * (global.css `.composer`).
 */

import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';

import { CANDIDATE_COUNT } from '@/hooks/useGazeSession';
import type { Candidate, GazeTarget } from '@/types/messages';

interface Props {
  candidates: Candidate[];
  dwellTargetId: string | null;
  dwellProgress: number;
  /** Genişletme yapıldı ama geçerli aday çıkmadı. */
  noResult: boolean;
  /** Tıklama hedef kimliğiyle bildirilir; seçim dwell ile aynı yoldan geçer. */
  onSelect: (targetId: string) => void;
  /** Adayların ekrandaki konumu değiştiğinde çağrılır. */
  onTargetsChange: (targets: GazeTarget[]) => void;
}

const round = (value: number) => Math.round(value * 10000) / 10000;

/**
 * Bundan uzun bir aday varsa satırın bütün adayları biraz küçük yazılır ve
 * beş satıra kadar iner; yoksa 1280×720'de 57 harflik cümle dört satıra
 * sığmayıp kesiliyordu. Derlemde 5–6 kelimelik cümlelerin %95'i 46–53 harf.
 */
const LONG_TEXT = 40;

function measure(list: HTMLElement | null): GazeTarget[] {
  if (!list) return [];
  const width = window.innerWidth;
  const height = window.innerHeight;
  return Array.from(list.querySelectorAll<HTMLElement>('[data-target-id]')).map((element) => {
    const rect = element.getBoundingClientRect();
    return {
      id: element.dataset.targetId ?? '',
      x: round(Math.max(0, rect.left / width)),
      y: round(Math.max(0, rect.top / height)),
      width: round(Math.min(1, rect.width / width)),
      height: round(Math.min(1, rect.height / height)),
      label: '',
      kind: 'candidate' as const,
    };
  });
}

export function CandidateList({
  candidates,
  dwellTargetId,
  dwellProgress,
  noResult,
  onSelect,
  onTargetsChange,
}: Props) {
  const visible = candidates.filter((candidate) => candidate.valid);
  const listRef = useRef<HTMLDivElement>(null);
  const reported = useRef('');
  const [, remeasure] = useReducer((count: number) => count + 1, 0);

  // Her çizimden sonra ölçülür ama yalnızca değişince bildirilir: konum
  // üstteki alanların yüksekliğiyle de kayar, bunu tek tek izlemek kırılgan.
  useLayoutEffect(() => {
    const targets = measure(listRef.current);
    const key = JSON.stringify(targets);
    if (key !== reported.current) {
      reported.current = key;
      onTargetsChange(targets);
    }
  });

  useEffect(() => {
    window.addEventListener('resize', remeasure);
    return () => window.removeEventListener('resize', remeasure);
  }, []);

  if (visible.length === 0) {
    return (
      <div className="candidates candidates--empty" ref={listRef}>
        <p>
          {noResult
            ? 'Bu kısaltma için aday bulunamadı. Kelimeler arasına Boşluk koymayı deneyin.'
            : 'Harf seçin, ardından “Tamamla” deyin.'}
        </p>
      </div>
    );
  }

  const long = visible.some((candidate) => candidate.text.length > LONG_TEXT);

  return (
    <div className="candidates" ref={listRef}>
      <div
        className={`candidates__grid${long ? ' candidates__grid--long' : ''}`}
        style={{
          gridTemplateColumns: `repeat(${Math.max(CANDIDATE_COUNT, visible.length)}, minmax(0, 1fr))`,
        }}
      >
        {visible.map((candidate, index) => {
          const targetId = `candidate:${index}`;
          const active = dwellTargetId === targetId;
          return (
            <button
              key={candidate.text}
              type="button"
              data-target-id={targetId}
              className={`candidate${active ? ' candidate--active' : ''}`}
              onClick={() => onSelect(targetId)}
            >
              <span className="candidate__index">{index + 1}</span>
              <span className="candidate__text">{candidate.text}</span>
              {active && (
                <span className="candidate__progress" style={{ width: `${dwellProgress * 100}%` }} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
