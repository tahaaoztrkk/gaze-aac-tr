"""Ekran genişliğinin otomatik okunması (gaze/display.py)."""

from __future__ import annotations

import pytest

from gaze_aac.config import Settings
from gaze_aac.gaze import display
from gaze_aac.gaze.display import parse_wmi_output, pick_width, resolve_screen_width


class TestParse:
    def test_reads_one_number_per_line(self) -> None:
        assert parse_wmi_output("36\r\n") == [36]
        assert parse_wmi_output("36\n52\n") == [36, 52]

    def test_ignores_noise(self) -> None:
        assert parse_wmi_output("\n  \nhata\n36\n") == [36]


class TestPick:
    def test_single_monitor(self) -> None:
        assert pick_width([36]) == 36.0

    def test_multiple_monitors_are_ambiguous(self) -> None:
        # Tarayıcının hangi ekranda olduğu bilinemez.
        assert pick_width([36, 52]) is None

    def test_zero_reporting_monitor_is_ignored(self) -> None:
        # Projektörler ve bazı sanal ekranlar 0 bildirir.
        assert pick_width([0, 36]) == 36.0
        assert pick_width([0]) is None
        assert pick_width([]) is None


class TestResolve:
    @pytest.fixture(autouse=True)
    def _no_cache(self) -> None:
        display.detect_screen_width_cm.cache_clear()

    def test_env_value_wins(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(display, "detect_screen_width_cm", lambda: 36.0)
        result = resolve_screen_width(Settings(screen_width_cm=35.2))
        assert (result.cm, result.source) == (35.2, "env")

    def test_auto_when_env_empty(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(display, "detect_screen_width_cm", lambda: 36.0)
        result = resolve_screen_width(Settings(screen_width_cm=None))
        assert (result.cm, result.source) == (36.0, "auto")

    def test_fallback_when_detection_fails(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(display, "detect_screen_width_cm", lambda: None)
        result = resolve_screen_width(Settings(screen_width_cm=None, screen_width_fallback_cm=30.0))
        assert (result.cm, result.source) == (30.0, "default")

    def test_non_windows_does_not_call_powershell(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(display.sys, "platform", "linux")

        def boom(*_args: object, **_kwargs: object) -> None:
            raise AssertionError("powershell çağrılmamalı")

        monkeypatch.setattr(display.subprocess, "run", boom)
        assert display.detect_screen_width_cm() is None
