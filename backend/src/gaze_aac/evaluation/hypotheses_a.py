"""Çalışma A'nın ön kayıtlı hipotez testleri (`docs/hipotezler.md`, Bölüm 1.1 ve 3.2).

    git show 4795668:data/corpus/aac_sentences.jsonl > derlem_4795668.jsonl
    python -m gaze_aac.evaluation.hypotheses_a results/test_cumleler.csv \\
        --primary-corpus derlem_4795668.jsonl --expect-primary 295 --out results/hipotez_a

Girdi, ``simulate.py``'nin cümle başına dosyalarıdır (``*_cumleler.csv``); birden çok
dosya verilebilir (ör. sıfır atış ve ince ayarlı model ayrı koşulduysa). Modeller
``saglayici`` sütunundan ayrılır: ince ayarlı ``hf_local+lora`` (llama.cpp ile
koşulduysa ``--finetuned llamacpp``), sıfır atış ``hf_local``, alt sınır ``ngram``.

Hipotez testleri yalnızca **birincil kümede** yapılır: #64'ten önceki derlemde de bulunan
test cümleleri (commit ``4795668``, 295 cümle). 325 cümlenin tamamı ve yalnızca yeni
cümleler betimsel tabloda ayrıca verilir.

- **H-A1** (birincil, düzeltmesiz): ince ayarlı, bağlamsız; cümle başına toplam seçim,
  S4 ile S1, Wilcoxon işaretli sıralar (iki yönlü; farkı sıfır olan cümleler testten
  çıkar, sayısı raporlanır). Etki: eşleştirilmiş sıra-iki serili korelasyon, medyan fark
  ve bootstrap %95 GA.
- **H-A2**: ince ayarlı, bağlamsız; ilk denemede ilk-1, S1 ile S2, S3 ve S4 ayrı ayrı
  (3 kesin McNemar). Nominal tasarruf koddan hesaplanır, test edilmez.
- **H-A3**: S1, bağlamsız; ilk-1, ince ayarlı ile sıfır atış (kesin McNemar).
- **H-A4**: ince ayarlı, S1; ilk-1, bağlamlı ile bağlamsız (kesin McNemar).
- H-A2'nin 3 testi + H-A3 + H-A4 = 5 p değeri tek aile olarak Holm ile düzeltilir.

Bootstrap: cümleler üzerinden 10.000 yeniden örnekleme, tohum 42, yüzdelik aralık.
Oran farkının güven aralığı da aynı yöntemle hesaplanır.

Betimsel tabloda gecikme iki türlüdür: ``istek_ort_ms`` bir genişletmenin (ek istek dahil)
ortalama süresidir, raporun "latency" tanımı budur ve ``simulate.py``'nin ``istek_ms``
sütunuyla aynı hesaptır; ``gecikme_medyan_ms`` cümle başına toplam model süresinin
medyanıdır (bütün turlar).
"""

from __future__ import annotations

import argparse
import csv
import dataclasses
import json
import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from ..nlp.schemes import get_scheme, tokenize
from .metrics import theoretical_savings

SCHEMES = ("S1", "S2", "S3", "S4")
SETS = ("birincil", "tum", "yeni")
BOOTSTRAP_RESAMPLES = 10_000
BOOTSTRAP_SEED = 42
ALPHA = 0.05


def sentence_key(text: str) -> str:
    """Cümleyi karşılaştırmak için tek biçim: Türkçe küçük harf, noktalamasız, tek boşluk."""
    return " ".join(tokenize(text))


@dataclass(frozen=True)
class Row:
    """Cümle başına dosyanın bir satırı (bir koşul x bir cümle)."""

    scheme: str
    provider: str
    context: bool
    text: str
    letters: int
    selections: int
    first_rank: int | None
    found: bool
    latency_ms: float
    words: int = 0
    found_round: int | None = None

    @property
    def key(self) -> str:
        return sentence_key(self.text)

    @property
    def requests(self) -> int:
        """Cümle için yapılan genişletme sayısı (tur sınırı yok, ``MAX_ROUNDS = 0``).

        Bulunduysa bulunduğu tura kadar (0 tabanlı tur + 1), bulunmadıysa bütün
        turlar: tam kısaltma ve her kelimenin açıldığı birer tur (kelime + 1).
        ``gecikme_ms`` bu isteklerin toplam süresidir.
        """
        return self.found_round + 1 if self.found_round is not None else self.words + 1

    @property
    def top1(self) -> bool:
        return self.first_rank == 1

    @property
    def top5(self) -> bool:
        return self.first_rank is not None and self.first_rank <= 5


def _flag(value: str) -> bool:
    return value.strip().lower() in {"true", "1", "evet"}


def load_rows(paths: Iterable[Path]) -> list[Row]:
    """Cümle başına CSV'leri okur."""
    rows: list[Row] = []
    for path in paths:
        with path.open(encoding="utf-8", newline="") as handle:
            for record in csv.DictReader(handle):
                rank = record["ilk_sira"].strip()
                found_round = record["bulunan_tur"].strip()
                rows.append(
                    Row(
                        scheme=record["sema"].strip().upper(),
                        provider=record["saglayici"].strip(),
                        context=_flag(record["baglam"]),
                        text=record["cumle"],
                        letters=int(record["harf"]),
                        selections=int(record["secim"]),
                        first_rank=int(rank) if rank else None,
                        found=bool(found_round),
                        latency_ms=float(record["gecikme_ms"] or 0.0),
                        words=int(record["kelime"]),
                        found_round=int(found_round) if found_round else None,
                    )
                )
    return rows


def load_texts(path: Path) -> set[str]:
    """JSONL derlemdeki cümlelerin anahtarları."""
    keys: set[str] = set()
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                text = json.loads(line).get("text")
                if isinstance(text, str) and text.strip():
                    keys.add(sentence_key(text))
    return keys


def condition(
    rows: Sequence[Row], provider: str, scheme: str, context: bool, keys: set[str] | None
) -> dict[str, Row]:
    """Tek koşulun satırları, cümle anahtarına göre; ``keys`` verilirse yalnızca onlar."""
    picked: dict[str, Row] = {}
    for row in rows:
        if row.provider != provider or row.scheme != scheme or row.context != context:
            continue
        if keys is not None and row.key not in keys:
            continue
        if row.key in picked:
            raise ValueError(
                f"{provider}/{scheme}/bağlam={context}: tekrar eden cümle {row.text!r}"
            )
        picked[row.key] = row
    if not picked:
        raise ValueError(f"Koşul bulunamadı: {provider}/{scheme}/bağlam={context}")
    return picked


def paired(first: dict[str, Row], second: dict[str, Row]) -> list[tuple[Row, Row]]:
    """İki koşulu aynı cümlelerde eşleştirir; cümleler birebir aynı olmalı."""
    if first.keys() != second.keys():
        missing = sorted(first.keys() ^ second.keys())[:3]
        raise ValueError(f"Koşulların cümleleri farklı (ör. {missing})")
    return [(first[key], second[key]) for key in sorted(first)]


def bootstrap_ci(
    differences: Sequence[float],
    statistic: Literal["median", "mean"],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> tuple[float, float]:
    """Eşleştirilmiş farklar (ikinci − birinci) üzerinden yüzdelik bootstrap %95 GA.

    Cümleler yerine koyarak yeniden örneklenir. İlk-1 için fark 0/1 değerlerin farkı
    olduğundan ortalaması oran farkıdır; seçim için medyan fark kullanılır.
    """
    import numpy as np

    values = np.asarray(differences, dtype=float)
    rng = np.random.default_rng(seed)
    samples = values[rng.integers(0, len(values), size=(resamples, len(values)))]
    estimates = np.median(samples, axis=1) if statistic == "median" else samples.mean(axis=1)
    low, high = np.percentile(estimates, [2.5, 97.5])
    return float(low), float(high)


def rank_biserial(differences: Sequence[float]) -> float:
    """Eşleştirilmiş sıra-iki serili korelasyon: (T+ − T−) / (T+ + T−), sıfır farklar hariç.

    Pozitif değer, farkların (ikinci − birinci) çoğunlukla pozitif olduğunu gösterir.
    """
    from scipy.stats import rankdata

    nonzero = [d for d in differences if d != 0]
    if not nonzero:
        return 0.0
    ranks = rankdata([abs(d) for d in nonzero])
    positive = float(sum(r for r, d in zip(ranks, nonzero, strict=True) if d > 0))
    negative = float(sum(r for r, d in zip(ranks, nonzero, strict=True) if d < 0))
    return (positive - negative) / (positive + negative)


@dataclass(frozen=True)
class TestResult:
    """Tek bir testin sonucu. Fark hep ``ikinci − birinci`` yönündedir."""

    hypothesis: str
    comparison: str
    test: str
    n: int
    first_value: float
    second_value: float
    difference: float
    ci_low: float
    ci_high: float
    effect: float
    effect_name: str
    statistic: float
    p: float
    p_holm: float | None = None
    note: str = ""

    def as_row(self) -> dict[str, str]:
        def fmt(value: float | None, digits: int = 4) -> str:
            return "" if value is None or math.isnan(value) else f"{value:.{digits}f}"

        return {
            "hipotez": self.hypothesis,
            "karsilastirma": self.comparison,
            "test": self.test,
            "n": str(self.n),
            "birinci": fmt(self.first_value),
            "ikinci": fmt(self.second_value),
            "fark": fmt(self.difference),
            "ga_alt": fmt(self.ci_low),
            "ga_ust": fmt(self.ci_high),
            "etki": fmt(self.effect),
            "etki_adi": self.effect_name,
            "istatistik": fmt(self.statistic),
            "p": fmt(self.p, 6),
            "p_holm": fmt(self.p_holm, 6),
            "not": self.note,
        }


def wilcoxon_selections(
    hypothesis: str, comparison: str, pairs: Sequence[tuple[Row, Row]]
) -> TestResult:
    """Cümle başına toplam seçim; ikinci − birinci; Wilcoxon işaretli sıralar."""
    import statistics

    from scipy.stats import wilcoxon

    values = [(float(a.selections), float(b.selections)) for a, b in pairs]
    differences = [b - a for a, b in values]
    zeros = sum(1 for d in differences if d == 0)
    if zeros == len(differences):
        statistic, p = 0.0, 1.0
    else:
        result = wilcoxon(differences, zero_method="wilcox", alternative="two-sided")
        statistic, p = float(result.statistic), float(result.pvalue)
    low, high = bootstrap_ci(differences, "median")
    return TestResult(
        hypothesis=hypothesis,
        comparison=comparison,
        test="Wilcoxon işaretli sıralar",
        n=len(values),
        first_value=sum(a for a, _ in values) / len(values),
        second_value=sum(b for _, b in values) / len(values),
        difference=float(statistics.median(differences)),
        ci_low=low,
        ci_high=high,
        effect=rank_biserial(differences),
        effect_name="sıra-iki serili r",
        statistic=statistic,
        p=p,
        note=f"birinci/ikinci: ortalama seçim; fark: medyan; sıfır fark {zeros} cümle",
    )


def mcnemar_top1(hypothesis: str, comparison: str, pairs: Sequence[tuple[Row, Row]]) -> TestResult:
    """İlk denemede ilk-1 doğru/yanlış; kesin McNemar (uyuşmayan çiftlerde iki terimli test)."""
    from scipy.stats import binomtest

    values = [(float(a.top1), float(b.top1)) for a, b in pairs]
    only_first = sum(1 for a, b in values if a and not b)
    only_second = sum(1 for a, b in values if b and not a)
    discordant = only_first + only_second
    p = 1.0 if discordant == 0 else float(binomtest(only_first, discordant, 0.5).pvalue)
    low, high = bootstrap_ci([b - a for a, b in values], "mean")
    first = sum(a for a, _ in values) / len(values)
    second = sum(b for _, b in values) / len(values)
    return TestResult(
        hypothesis=hypothesis,
        comparison=comparison,
        test="kesin McNemar",
        n=len(values),
        first_value=first,
        second_value=second,
        difference=second - first,
        ci_low=low,
        ci_high=high,
        effect=second - first,
        effect_name="oran farkı",
        statistic=float(min(only_first, only_second)),
        p=p,
        note=f"yalnız birinci doğru {only_first}, yalnız ikinci doğru {only_second}",
    )


def holm(pvalues: Sequence[float]) -> list[float]:
    """Holm düzeltmesi; sıra korunur."""
    order = sorted(range(len(pvalues)), key=lambda i: pvalues[i])
    adjusted = [0.0] * len(pvalues)
    running = 0.0
    for position, index in enumerate(order):
        value = min(1.0, (len(pvalues) - position) * pvalues[index])
        running = max(running, value)
        adjusted[index] = running
    return adjusted


def run_tests(
    rows: Sequence[Row], primary: set[str], finetuned: str, zeroshot: str
) -> list[TestResult]:
    """Ön kayıttaki beş aileyi ve birincil testi birincil kümede koşar."""

    def cond(provider: str, scheme: str, context: bool) -> dict[str, Row]:
        return condition(rows, provider, scheme, context, primary)

    results = [
        wilcoxon_selections(
            "H-A1",
            "S1 → S4 (ince ayarlı, bağlamsız)",
            paired(cond(finetuned, "S1", False), cond(finetuned, "S4", False)),
        )
    ]
    family = [
        mcnemar_top1(
            "H-A2",
            f"S1 → {other} (ince ayarlı, bağlamsız)",
            paired(cond(finetuned, "S1", False), cond(finetuned, other, False)),
        )
        for other in ("S2", "S3", "S4")
    ]
    family.append(
        mcnemar_top1(
            "H-A3",
            "sıfır atış → ince ayarlı (S1, bağlamsız)",
            paired(cond(zeroshot, "S1", False), cond(finetuned, "S1", False)),
        )
    )
    family.append(
        mcnemar_top1(
            "H-A4",
            "bağlamsız → bağlamlı (ince ayarlı, S1)",
            paired(cond(finetuned, "S1", False), cond(finetuned, "S1", True)),
        )
    )
    adjusted = holm([result.p for result in family])
    results.extend(
        dataclasses.replace(result, p_holm=value)
        for result, value in zip(family, adjusted, strict=True)
    )
    return results


@dataclass(frozen=True)
class Summary:
    """Bir koşulun bir kümedeki betimsel özeti."""

    sentence_set: str
    provider: str
    scheme: str
    context: bool
    n: int
    ksr: float
    nominal: float
    top1: float
    top5: float
    mrr: float
    found: float
    latency_median_ms: float
    expansion_ms: float


def summarize(rows: Sequence[Row], keys_by_set: dict[str, set[str] | None]) -> list[Summary]:
    """Her küme x sağlayıcı x şema x bağlam için betimsel ölçütler (simülasyon KSR'si)."""
    import statistics

    from .metrics import keystroke_savings_rate

    combos = sorted({(r.provider, r.scheme, r.context) for r in rows})
    summaries: list[Summary] = []
    for set_name, keys in keys_by_set.items():
        for provider, scheme, context in combos:
            picked = [
                r
                for r in rows
                if (r.provider, r.scheme, r.context) == (provider, scheme, context)
                and (keys is None or r.key in keys)
            ]
            if not picked:
                continue
            n = len(picked)
            summaries.append(
                Summary(
                    sentence_set=set_name,
                    provider=provider,
                    scheme=scheme,
                    context=context,
                    n=n,
                    ksr=keystroke_savings_rate(
                        sum(r.selections for r in picked), sum(r.letters for r in picked)
                    ),
                    nominal=theoretical_savings(get_scheme(scheme), [r.text for r in picked]),
                    top1=100.0 * sum(r.top1 for r in picked) / n,
                    top5=100.0 * sum(r.top5 for r in picked) / n,
                    mrr=sum(0.0 if r.first_rank is None else 1.0 / r.first_rank for r in picked)
                    / n,
                    found=100.0 * sum(r.found for r in picked) / n,
                    latency_median_ms=float(statistics.median(r.latency_ms for r in picked)),
                    expansion_ms=sum(r.latency_ms for r in picked)
                    / sum(r.requests for r in picked),
                )
            )
    return summaries


def _write_csv(path: Path, rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)


def write_outputs(out: Path, tests: list[TestResult], summaries: list[Summary]) -> list[Path]:
    """``<out>_testler.csv``, ``<out>_betimsel.csv`` ve okunur ``<out>.md`` yazar."""
    tests_path = out.with_name(f"{out.name}_testler.csv")
    summary_path = out.with_name(f"{out.name}_betimsel.csv")
    report_path = out.with_name(f"{out.name}.md")
    _write_csv(tests_path, [t.as_row() for t in tests])
    _write_csv(
        summary_path,
        [
            {
                "kume": s.sentence_set,
                "saglayici": s.provider,
                "sema": s.scheme,
                "baglam": str(s.context),
                "n": str(s.n),
                "ksr": f"{s.ksr:.2f}",
                "nominal": f"{s.nominal:.2f}",
                "ilk1": f"{s.top1:.2f}",
                "ilk5": f"{s.top5:.2f}",
                "mrr": f"{s.mrr:.4f}",
                "bulunan": f"{s.found:.2f}",
                "gecikme_medyan_ms": f"{s.latency_median_ms:.1f}",
                "istek_ort_ms": f"{s.expansion_ms:.1f}",
            }
            for s in summaries
        ],
    )
    lines = [
        "# Çalışma A: ön kayıtlı testler",
        "",
        "Fark yönü: ikinci − birinci. H-A1 düzeltmesiz; H-A2–H-A4 Holm ile (5 p değeri).",
        "",
        "| Hipotez | Karşılaştırma | n | Birinci | İkinci | Fark [%95 GA] | Etki | p | p (Holm) |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for t in tests:
        holm_text = "" if t.p_holm is None else f"{t.p_holm:.4g}"
        lines.append(
            f"| {t.hypothesis} | {t.comparison} | {t.n} | {t.first_value:.3f} | "
            f"{t.second_value:.3f} | {t.difference:.3f} [{t.ci_low:.3f}, {t.ci_high:.3f}] | "
            f"{t.effect_name} = {t.effect:.3f} | {t.p:.4g} | {holm_text} |"
        )
    lines += ["", "Notlar:"] + [f"- {t.hypothesis}, {t.comparison}: {t.note}" for t in tests]
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return [report_path, tests_path, summary_path]


def main(argv: Sequence[str] | None = None) -> int:
    """Komut satırı: ``python -m gaze_aac.evaluation.hypotheses_a``."""
    parser = argparse.ArgumentParser(description="Çalışma A'nın ön kayıtlı hipotez testleri")
    parser.add_argument("files", nargs="+", type=Path, help="simulate.py cümle başına CSV'leri")
    parser.add_argument(
        "--primary-corpus",
        type=Path,
        required=True,
        help="Birincil kümeyi tanımlayan derlem (commit 4795668'deki aac_sentences.jsonl)",
    )
    parser.add_argument(
        "--expect-primary",
        type=int,
        default=None,
        help="Birincil kümede beklenen cümle sayısı (test kümesi için 295); uymazsa durur",
    )
    parser.add_argument("--finetuned", default="hf_local+lora", help="ince ayarlı modelin adı")
    parser.add_argument("--zeroshot", default="hf_local", help="sıfır atış modelin adı")
    parser.add_argument("--out", type=Path, required=True, help="çıktı öneki (uzantısız)")
    args = parser.parse_args(argv)

    rows = load_rows(args.files)
    old = load_texts(args.primary_corpus)
    sentences = {row.key for row in rows}
    primary = {key for key in sentences if key in old}
    new = len(sentences) - len(primary)
    print(f"{len(sentences)} cümle; birincil kümede {len(primary)}, yeni {new}")
    if args.expect_primary is not None and len(primary) != args.expect_primary:
        print(f"Birincil kümede {args.expect_primary} cümle bekleniyordu, {len(primary)} var.")
        return 1

    tests = run_tests(rows, primary, args.finetuned, args.zeroshot)
    summaries = summarize(rows, {"birincil": primary, "tum": None, "yeni": sentences - primary})
    for path in write_outputs(args.out, tests, summaries):
        print(f"Yazıldı: {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
