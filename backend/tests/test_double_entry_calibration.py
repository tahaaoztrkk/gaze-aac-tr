"""Çift giriş denetimi ve kalibrasyon not formu tablosu."""

from __future__ import annotations

import math
from pathlib import Path

import pytest

from gaze_aac.evaluation.calibration_log import calibration_table, load_calibration
from gaze_aac.evaluation.double_entry import compare, main

HEADER = (
    "katilimci,kalibrasyon,deneme,ort_derece,yatay_derece,dikey_derece,kabul,"
    "theta_derece,k_cm,ekran_genislik_cm,ekran_kaynagi,mesafe_cm\n"
)


def _write(path: Path, body: str) -> Path:
    path.write_text(HEADER + body, encoding="utf-8")
    return path


class TestDoubleEntry:
    def test_identical_ignoring_case_space_and_decimal_comma(self, tmp_path: Path) -> None:
        a = _write(tmp_path / "a.csv", "K01,1,1,2.1,1.0,1.8,evet,2.5,4,34.5,env,45\n")
        b = _write(tmp_path / "b.csv", 'k01 ,1,1,"2,1",1.0,1.8,Evet,2.5,4,34.5,env,45\n')
        assert compare(a, b, ["katilimci", "kalibrasyon", "deneme"]) == []

    def test_reports_cell_and_missing_row(self, tmp_path: Path) -> None:
        a = _write(
            tmp_path / "a.csv",
            "K01,1,1,2.1,1.0,1.8,evet,2.5,4,34.5,env,45\nK02,1,1,1.9,1,1,evet,2.5,4,34.5,env,45\n",
        )
        b = _write(tmp_path / "b.csv", "K01,1,1,2.7,1.0,1.8,evet,2.5,4,34.5,env,45\n")
        result = compare(a, b, ["katilimci", "kalibrasyon", "deneme"])
        assert [(m.key[0], m.column, m.first, m.second) for m in result] == [
            ("k01", "ort_derece", "2.1", "2.7"),
            ("k02", "", "var", "yok"),
        ]

    def test_main_exits_nonzero_on_difference(self, tmp_path: Path) -> None:
        a = _write(tmp_path / "a.csv", "K01,1,1,2.1,,,evet,2.5,4,34.5,env,45\n")
        b = _write(tmp_path / "b.csv", "K01,1,1,2.2,,,evet,2.5,4,34.5,env,45\n")
        with pytest.raises(SystemExit) as exc:
            main([str(a), str(b), "--key", "katilimci,kalibrasyon,deneme"])
        assert exc.value.code == 1


class TestCalibrationTable:
    def test_accepted_attempt_and_on_screen_cm(self, tmp_path: Path) -> None:
        path = _write(
            tmp_path / "k.csv",
            "K01,1,1,2.8,1.1,2.5,hayir,2.5,4,34.5,env,45\n"
            "K01,1,2,2.0,1.0,1.6,evet,2.5,4,34.5,env,45\n",
        )
        (row,) = calibration_table(load_calibration(path))
        assert row["deneme_sayisi"] == 2
        assert row["kabul_ort_derece"] == 2.0
        assert row["kabul_ort_cm"] == pytest.approx(45 * math.tan(math.radians(2.0)), abs=0.01)
        assert row["kural_disi"] is False
        assert row["uyari"] == ""

    def test_rule_exclusion_and_warnings(self, tmp_path: Path) -> None:
        path = _write(
            tmp_path / "k.csv",
            "K02,2,1,3.0,,,hayir,2.5,4,34.5,env,45\n"
            "K02,2,2,2.9,,,hayir,2.5,4,34.5,env,45\n"
            "K02,2,3,2.7,,,evet,2.5,4,34.5,env,45\n",
        )
        (row,) = calibration_table(load_calibration(path))
        assert row["kural_disi"] is True
        assert "θ'nın üstünde kabul" in str(row["uyari"])

    def test_missing_required_value_is_an_error(self, tmp_path: Path) -> None:
        path = _write(tmp_path / "k.csv", "K01,1,1,,1,1,evet,2.5,4,34.5,env,45\n")
        with pytest.raises(ValueError, match="ort_derece"):
            load_calibration(path)
