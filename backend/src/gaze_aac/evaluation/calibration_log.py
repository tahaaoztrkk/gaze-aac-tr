"""Kalibrasyon not formundan katılımcı tablosu (ön kayıt Bölüm 5).

Kalibrasyon sonucu deney kaydına yazılmadığı için (K4a, 11 Aralık son tarihi
geçti) not formu tek kaynaktır. Form iki kişi tarafından ayrı ayrı
``data/study/kalibrasyon_sablonu.csv`` biçiminde girilir, ``double_entry`` ile
karşılaştırılır ve farksız kopya buraya verilir.

Her kalibrasyon (1: başlangıç, 2: moladan sonra) en fazla 3 denemedir. Bir
kalibrasyonun hiçbir denemesi θ'nın altına inmezse katılımcı dışlanır.
Hata dereceyle birlikte ekranda santimetre olarak da verilir:
``cm = mesafe × tan(derece)``. Hata da θ da aynı mesafeyle dereceye çevrildiği
için kural, ekrandaki hatanın tuşun yarısından (k/2) küçük olmasına denktir.
"""

from __future__ import annotations

import csv
import math
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

MAX_ATTEMPTS = 3
_YES = {"evet", "e", "1", "true", "yes", "x"}


@dataclass(frozen=True)
class CalibrationAttempt:
    participant: str
    calibration: int
    attempt: int
    mean_deg: float
    horizontal_deg: float | None
    vertical_deg: float | None
    accepted: bool
    theta_deg: float
    distance_cm: float

    @property
    def below_threshold(self) -> bool:
        return self.mean_deg <= self.theta_deg

    def on_screen_cm(self, degrees: float | None) -> float | None:
        if degrees is None:
            return None
        return self.distance_cm * math.tan(math.radians(degrees))


def _number(value: str | None) -> float | None:
    text = (value or "").strip().replace(",", ".")
    return float(text) if text else None


def load_calibration(path: Path) -> list[CalibrationAttempt]:
    """Şablondaki sütunlarla CSV okur; boş satırları atlar."""
    attempts: list[CalibrationAttempt] = []
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for line, row in enumerate(csv.DictReader(handle), start=2):
            participant = (row.get("katilimci") or "").strip().upper()
            if not participant:
                continue
            mean = _number(row.get("ort_derece"))
            theta = _number(row.get("theta_derece"))
            distance = _number(row.get("mesafe_cm"))
            if mean is None or theta is None or distance is None:
                raise ValueError(
                    f"{path}:{line}: ort_derece, theta_derece ve mesafe_cm dolu olmalı"
                )
            attempts.append(
                CalibrationAttempt(
                    participant=participant,
                    calibration=int(_number(row.get("kalibrasyon")) or 1),
                    attempt=int(_number(row.get("deneme")) or 1),
                    mean_deg=mean,
                    horizontal_deg=_number(row.get("yatay_derece")),
                    vertical_deg=_number(row.get("dikey_derece")),
                    accepted=(row.get("kabul") or "").strip().lower() in _YES,
                    theta_deg=theta,
                    distance_cm=distance,
                )
            )
    return attempts


def _round(value: float | None, digits: int) -> float | None:
    return None if value is None else round(value, digits)


def calibration_table(attempts: Sequence[CalibrationAttempt]) -> list[dict[str, object]]:
    """Katılımcı ve kalibrasyon başına bir satır.

    ``kural_disi`` ön kayıt kuralına göre dışlanması gereken durumu, ``uyari``
    formdaki tutarsızlıkları (θ'nın üstünde kabul, 3'ten fazla deneme,
    kabul edilmiş deneme yok) gösterir. Dışlama kararını tablo vermez;
    deneyi yürütenin kararı formda yazılıdır, tablo onu denetler.
    """
    groups: dict[tuple[str, int], list[CalibrationAttempt]] = defaultdict(list)
    for attempt in attempts:
        groups[(attempt.participant, attempt.calibration)].append(attempt)

    rows: list[dict[str, object]] = []
    for (participant, calibration), items in sorted(groups.items()):
        items.sort(key=lambda a: a.attempt)
        accepted = [a for a in items if a.accepted]
        chosen = accepted[-1] if accepted else None
        warnings: list[str] = []
        if len(items) > MAX_ATTEMPTS:
            warnings.append(f"{len(items)} deneme (en fazla {MAX_ATTEMPTS})")
        if not accepted:
            warnings.append("kabul edilen deneme yok")
        if len(accepted) > 1:
            warnings.append("birden çok kabul")
        if chosen is not None and not chosen.below_threshold:
            warnings.append("θ'nın üstünde kabul")
        rows.append(
            {
                "katilimci": participant,
                "kalibrasyon": calibration,
                "deneme_sayisi": len(items),
                "theta_derece": chosen.theta_deg if chosen else items[0].theta_deg,
                "kabul_ort_derece": _round(chosen.mean_deg, 2) if chosen else None,
                "kabul_yatay_derece": _round(chosen.horizontal_deg, 2) if chosen else None,
                "kabul_dikey_derece": _round(chosen.vertical_deg, 2) if chosen else None,
                "kabul_ort_cm": _round(chosen.on_screen_cm(chosen.mean_deg), 2) if chosen else None,
                "kabul_dikey_cm": _round(chosen.on_screen_cm(chosen.vertical_deg), 2)
                if chosen
                else None,
                "en_iyi_ort_derece": _round(min(a.mean_deg for a in items), 2),
                "kural_disi": not any(a.below_threshold for a in items[:MAX_ATTEMPTS]),
                "uyari": "; ".join(warnings),
            }
        )
    return rows


def write_table(rows: Sequence[dict[str, object]], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if not rows:
        path.write_text("", encoding="utf-8")
        return
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
