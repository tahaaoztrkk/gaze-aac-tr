"""Ekranın fiziksel genişliği.

Tarayıcı ekranın santim cinsinden boyutunu bilemez (yalnızca piksel). Ama
sunucu kullanıcının kendi bilgisayarında çalışıyor ve Windows, monitörün
EDID'de bildirdiği görüntü alanını (``WmiMonitorBasicDisplayParams``) tam
santim olarak verir. Kalibrasyon hatasını dereceye çevirmek için yeter
(16 inçlik ekranda yuvarlama hatası ~%1).

Öncelik: ``SCREEN_WIDTH_CM`` ayarlıysa o (deney ekranında cetvelle ölçülen
değer her zaman kazanır) → Windows'tan otomatik → ``SCREEN_WIDTH_FALLBACK_CM``.
Birden fazla monitör etkinse tarayıcının hangisinde olduğu bilinemez;
otomatik okuma yapılmaz.
"""

from __future__ import annotations

import subprocess
import sys
from dataclasses import dataclass
from functools import lru_cache
from typing import Literal

from ..config import Settings
from ..utils.logging import get_logger

logger = get_logger(__name__)

ScreenWidthSource = Literal["env", "auto", "default"]

# Etkin monitörlerin yatay görüntü alanı (cm), satır başına bir tane.
_WMI_QUERY = (
    "Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorBasicDisplayParams "
    "| Where-Object Active | ForEach-Object { $_.MaxHorizontalImageSize }"
)
_TIMEOUT_S = 5.0


@dataclass(frozen=True)
class ScreenWidth:
    cm: float
    source: ScreenWidthSource


def pick_width(values: list[int]) -> float | None:
    """WMI çıktısından tek monitörün genişliği; belirsizse ``None``.

    Sıfır bildiren (projektör, bazı sanal ekranlar) monitörler sayılmaz.
    """
    valid = [value for value in values if value > 0]
    if len(valid) != 1:
        return None
    return float(valid[0])


def parse_wmi_output(text: str) -> list[int]:
    values: list[int] = []
    for line in text.splitlines():
        line = line.strip()
        if line.isdigit():
            values.append(int(line))
    return values


@lru_cache(maxsize=1)
def detect_screen_width_cm() -> float | None:
    """Windows'tan okur; başka sistemde ya da hata olursa ``None``. Bir kez çalışır."""
    if sys.platform != "win32":
        return None
    try:
        completed = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", _WMI_QUERY],
            capture_output=True,
            text=True,
            timeout=_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        logger.warning("Ekran genişliği okunamadı: %s", exc)
        return None
    values = parse_wmi_output(completed.stdout)
    width = pick_width(values)
    if width is None:
        logger.warning(
            "Ekran genişliği otomatik belirlenemedi (etkin monitörler: %s cm); "
            "SCREEN_WIDTH_CM ayarlayın.",
            values or "yok",
        )
    return width


def resolve_screen_width(settings: Settings) -> ScreenWidth:
    """Kullanılacak ekran genişliği ve nereden geldiği."""
    if settings.screen_width_cm is not None:
        return ScreenWidth(settings.screen_width_cm, "env")
    detected = detect_screen_width_cm()
    if detected is not None:
        return ScreenWidth(detected, "auto")
    return ScreenWidth(settings.screen_width_fallback_cm, "default")
