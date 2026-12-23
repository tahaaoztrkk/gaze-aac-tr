"""Çalışma A hipotez testleri (`evaluation/hypotheses_a.py`)."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest

from gaze_aac.evaluation.hypotheses_a import (
    Row,
    holm,
    main,
    mcnemar_top1,
    rank_biserial,
    summarize,
    wilcoxon_selections,
)

FIELDS = [
    "sema",
    "saglayici",
    "baglam",
    "cumle_no",
    "cumle",
    "kelime",
    "harf",
    "secim",
    "ilk_sira",
    "ilk1",
    "ilk5",
    "bulunan_tur",
    "gecikme_ms",
]
OLD = [
    "Su istiyorum.",
    "Çay istiyorum.",
    "Annemi çağır.",
    "Başım ağrıyor.",
    "Kapıyı kapat.",
    "Pencereyi aç.",
]
NEW = ["Yeter.", "Beni çevir."]


def _row(text: str, selections: int, rank: int | None, **kwargs: object) -> Row:
    values: dict[str, object] = {
        "scheme": "S1",
        "provider": "hf_local+lora",
        "context": False,
        "text": text,
        "letters": 10,
        "selections": selections,
        "first_rank": rank,
        "found": True,
        "latency_ms": 100.0,
    }
    values.update(kwargs)
    return Row(**values)  # type: ignore[arg-type]


class TestPieces:
    def test_holm_matches_hand_calculation(self) -> None:
        assert holm([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])

    def test_rank_biserial(self) -> None:
        assert rank_biserial([1, 2, -3, 0]) == pytest.approx(0.0)
        assert rank_biserial([1, 2, 3]) == pytest.approx(1.0)
        assert rank_biserial([-1, -2]) == pytest.approx(-1.0)

    def test_exact_mcnemar_and_direction(self) -> None:
        # Birinci koşulda yalnız 1 cümle, ikincide yalnız 6 cümle doğru: p = 2 * 8/128.
        pairs = [(_row(f"c{i}", 5, 1), _row(f"c{i}", 5, 2)) for i in range(1)]
        pairs += [(_row(f"d{i}", 5, 3), _row(f"d{i}", 5, 1)) for i in range(6)]
        pairs += [(_row(f"e{i}", 5, 1), _row(f"e{i}", 5, 1)) for i in range(3)]
        result = mcnemar_top1("H", "a → b", pairs)
        assert result.p == pytest.approx(0.125)
        assert result.difference == pytest.approx(0.5)  # 0,9 − 0,4
        assert result.ci_low <= result.difference <= result.ci_high

    def test_wilcoxon_counts_zero_differences(self) -> None:
        pairs = [(_row(f"s{i}", 10, 1), _row(f"s{i}", 10 - i, 1)) for i in range(8)]
        result = wilcoxon_selections("H-A1", "S1 → S4", pairs)
        assert result.difference < 0
        assert result.effect == pytest.approx(-1.0)
        assert "sıfır fark 1 cümle" in result.note

    def test_mean_time_of_one_expansion(self) -> None:
        # Üçüncü turda (0 tabanlı 2) bulunan cümle 3 istek, hiç bulunmayan 4 kelimelik
        # cümle 5 istek yapar; ortalama istek süresi toplam süre / toplam istek.
        found_late = _row("a", 9, None, latency_ms=300.0, words=4, found_round=2)
        never = _row("b", 9, None, found=False, latency_ms=500.0, words=4)
        assert (found_late.requests, never.requests) == (3, 5)
        (summary,) = summarize([found_late, never], {"tum": None})
        assert summary.expansion_ms == pytest.approx(800.0 / 8)


def _write_inputs(tmp_path: Path) -> tuple[Path, Path]:
    rows: list[dict[str, object]] = []
    for provider in ("hf_local+lora", "hf_local"):
        for scheme in ("S1", "S2", "S3", "S4"):
            for context in (False, True):
                for number, text in enumerate(OLD + NEW):
                    good = provider == "hf_local+lora" and (scheme == "S4" or context)
                    rank = 1 if good or number % 3 == 0 else (2 if number % 3 == 1 else None)
                    rows.append(
                        {
                            "sema": scheme,
                            "saglayici": provider,
                            "baglam": context,
                            "cumle_no": number,
                            "cumle": text,
                            "kelime": len(text.split()),
                            "harf": 10,
                            "secim": 6 if scheme == "S4" else 9 + number % 2,
                            "ilk_sira": "" if rank is None else rank,
                            "ilk1": rank == 1,
                            "ilk5": rank is not None,
                            "bulunan_tur": 0,
                            "gecikme_ms": 120.0,
                        }
                    )
    per_sentence = tmp_path / "test_cumleler.csv"
    with per_sentence.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    old_corpus = tmp_path / "derlem_eski.jsonl"
    old_corpus.write_text(
        "".join(json.dumps({"text": t}, ensure_ascii=False) + "\n" for t in [*OLD, "Başka."]),
        encoding="utf-8",
    )
    return per_sentence, old_corpus


class TestCommandLine:
    def test_writes_tests_on_primary_set_only(self, tmp_path: Path) -> None:
        per_sentence, old_corpus = _write_inputs(tmp_path)
        out = tmp_path / "hipotez_a"
        args = [str(per_sentence), "--primary-corpus", str(old_corpus), "--expect-primary", "6"]
        code = main([*args, "--out", str(out)])
        assert code == 0
        with (tmp_path / "hipotez_a_testler.csv").open(encoding="utf-8") as handle:
            tests = list(csv.DictReader(handle))
        assert [t["hipotez"] for t in tests] == ["H-A1", "H-A2", "H-A2", "H-A2", "H-A3", "H-A4"]
        assert all(t["n"] == "6" for t in tests)
        assert tests[0]["p_holm"] == "" and all(t["p_holm"] for t in tests[1:])
        assert float(tests[0]["fark"]) < 0  # S4 daha az seçim
        with (tmp_path / "hipotez_a_betimsel.csv").open(encoding="utf-8") as handle:
            summary = list(csv.DictReader(handle))
        sets = {row["kume"]: row["n"] for row in summary}
        assert sets == {"birincil": "6", "tum": "8", "yeni": "2"}
        # Hepsi ilk turda bulundu: istek başına süre cümle süresine eşit.
        assert {row["istek_ort_ms"] for row in summary} == {"120.0"}
        assert (tmp_path / "hipotez_a.md").read_text(encoding="utf-8").startswith("# Çalışma A")

    def test_stops_when_primary_count_differs(self, tmp_path: Path) -> None:
        per_sentence, old_corpus = _write_inputs(tmp_path)
        args = [str(per_sentence), "--primary-corpus", str(old_corpus), "--expect-primary", "295"]
        assert main([*args, "--out", str(tmp_path / "x")]) == 1
