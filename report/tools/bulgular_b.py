"""Çalışma B bulgularını (Bölüm 4.2) ``study_descriptive`` çıktılarından rapora işler.

Oturumlar bitip anket ve kalibrasyon formu girildikten sonra (README, "Bulgular"):

    python -m gaze_aac.evaluation.study_descriptive --survey data/sessions/anket.csv \\
        --calibration data/sessions/kalibrasyon.csv
    python report/tools/bulgular_b.py data/sessions/analiz --survey data/sessions/anket.csv \\
        --docx report/rapor.docx

Okur: ``<analiz>/katilimci_tablosu.csv``, ``kosul_ozeti.csv``, varsa ``kalibrasyon_tablosu.csv``
ve kısa maddeler için ``anket.csv`` (k1–k5). Yazar: ``<analiz>/sekil_4_2.png`` ve rapordaki 4.2
TODO'sunun yerine giriş cümlesi, Tablo 4.4 (kalibrasyon), Tablo 4.5 (katılımcı başına),
Tablo 4.6 (koşul başına), Şekil 4.2 (katılımcı başına WPM), Tablo 4.7 (kısa maddeler) ve yorum
için TODO. Ön kayda göre (Bölüm 3.3) p değeri yoktur; betik hipotez hakkında karar yazmaz.

Prova: ``--deneme`` yapay verilerle çalışmak içindir; DENEME damgası basar ve yalnızca
``--out`` ile verilen başka bir dosyaya yazar.

Gerekenler: ``pip install python-docx matplotlib``.
"""

from __future__ import annotations

import argparse
import csv
import statistics
import sys
from collections.abc import Sequence
from pathlib import Path

import docx

sys.path.insert(0, str(Path(__file__).resolve().parent))
from docx_tools import Block, Figure, Table, replace_paragraph

MARKER = "[TODO: Participant flow (calibration, exclusions), per-participant table"
MINUS = "\u2212"
DASH = "\u2014"
EN_DASH = "\u2013"
TRIAL_STAMP = "[TODO: DENEME – yapay veri; sonuç değildir]"
SHORT_ITEMS = {
    "k1": "My eyes got tired during the session.",
    "k2": "A target I wanted to look at was often selected without my intending it.",
    "k3": "In B, reading the candidates and finding the right one was hard for me.",
    "k4": "In B, the sentence I had to write was usually in the candidate list.",
    "k5": "If I had to say something, I would prefer B to A.",
}
SUMMARY_LABELS = {
    "WPM (atlananlar hariç)": "WPM, skipped sentences left out",
    "WPM (atlananlara 180 sn)": "WPM, 180 s for each skipped sentence",
    "Cümle başına düzeltme": "Corrections per sentence",
    "Atlanan cümle": "Skipped sentences",
    "Bakış boşluğu (% süre)": "Gaze gaps (% of trial time)",
    "SUS (yalnızca B)": "SUS score (B only)",
}
# Dataviz paletinin mavi rampası: A açık (adım 250), B koyu (adım 600); gri baskıda da ayrılır.
COLOR_A = "#84b9f3"
COLOR_B = "#1757ac"
INK = "#191919"
INK_2 = "#666666"
GRID = "#e7e7e7"
AXIS = "#c2c2c2"


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def number(value: str | None) -> float | None:
    value = (value or "").strip()
    return float(value) if value else None


def fmt(value: float | None, digits: int = 2) -> str:
    if value is None:
        return DASH
    if round(value, digits) == 0:
        return f"{0:.{digits}f}"
    return f"{value:.{digits}f}".replace("-", MINUS)


def faster_with_b(rows: Sequence[dict[str, str]], prefix: str) -> tuple[int, int]:
    pairs = [
        (a, b)
        for row in rows
        if (a := number(row.get(f"{prefix}_A"))) is not None
        and (b := number(row.get(f"{prefix}_B"))) is not None
    ]
    return sum(1 for a, b in pairs if b > a), len(pairs)


def table_calibration(rows: Sequence[dict[str, str]], stamp: str) -> Table:
    thetas = {r["theta_derece"] for r in rows if r.get("theta_derece")}
    theta = f" (θ = {thetas.pop()}°)" if len(thetas) == 1 else ""
    body = []
    previous = None
    for r in rows:
        mean = number(r.get("kabul_ort_derece"))
        limit = number(r.get("theta_derece"))
        # calibration_log ile aynı kural: hata θ'yı aşmadıkça (≤ θ) kalibrasyon geçer.
        within = DASH if mean is None or limit is None else ("Yes" if mean <= limit else "No")
        body.append(
            [
                "" if r["katilimci"] == previous else r["katilimci"],
                "Start" if r.get("kalibrasyon") == "1" else "After break",
                r.get("deneme_sayisi", ""),
                fmt(mean),
                fmt(number(r.get("kabul_yatay_derece"))),
                fmt(number(r.get("kabul_dikey_derece"))),
                fmt(number(r.get("kabul_ort_cm"))),
                within,
            ]
        )
        previous = r["katilimci"]
    return Table(
        caption=f"Table 4.4. Calibration of each participant{theta}{stamp}",
        header=[
            "Participant",
            "Calibration",
            "Attempts",
            "Error (°)",
            "Horizontal (°)",
            "Vertical (°)",
            "Error (cm)",
            "Within θ",
        ],
        rows=body,
        widths_cm=[2.15, 2.15, 1.75, 1.45, 2.1, 1.75, 1.6, 1.55],
        align="llrrrrrl",
        font_pt=9.5,
        merge_first_column=True,
        note=(
            "Error is the mean angular error of the accepted attempt on the six validation "
            "points (Section 3.3.7); error on the screen is 45 cm × tan(error). Within θ: the "
            "error of the accepted attempt is at most θ."
        ),
    )


def _order(value: str | None) -> str:
    value = (value or "").strip()
    return f"{value[0]}{EN_DASH}{value[1]}" if len(value) == 2 else (value or DASH)


def table_participants(rows: Sequence[dict[str, str]], stamp: str) -> Table:
    """Dört katılımcıda sütunlar katılımcı, satırlar ölçü: dar sayfada okunur kalır."""

    def line(label: str, key: str, digits: int = 2) -> list[str]:
        return [label] + [fmt(number(r.get(key)), digits) for r in rows]

    def count(label: str, key: str) -> list[str]:
        return [label] + [(r.get(key) or DASH) for r in rows]

    body = [
        ["Order"] + [_order(r.get("sira")) for r in rows],
        line("WPM, A", "wpm_A"),
        line("WPM, B", "wpm_B"),
        line("B/A", "oran_B_A"),
        line("WPM, A, 180 s for each skipped sentence", "wpm180_A"),
        line("WPM, B, 180 s for each skipped sentence", "wpm180_B"),
        line("B/A, 180 s for each skipped sentence", "oran180_B_A"),
        line("Corrections per sentence, A", "duzeltme_A"),
        line("Corrections per sentence, B", "duzeltme_B"),
        count("Skipped sentences, A", "atlanan_A"),
        count("Skipped sentences, B", "atlanan_B"),
        line("Gaze gaps, A (% of trial time)", "bosluk_yuzde_A", 1),
        line("Gaze gaps, B (% of trial time)", "bosluk_yuzde_B", 1),
        line("SUS score (after B)", "sus", 1),
    ]
    width = (15.3 - 6.5) / len(rows)
    return Table(
        caption=f"Table 4.5. Results of each participant{stamp}",
        header=["Measure", *[r["katilimci"] for r in rows]],
        rows=body,
        widths_cm=[6.5] + [width] * len(rows),
        align="l" + "r" * len(rows),
        note=(
            "WPM leaves skipped sentences out; the rows with 180 s count each skipped sentence "
            "with the time limit (Section 3.3.8). Corrections are selections of Delete and Back. "
            "Gaze gaps are the share of trial time without a gaze sample, an upper bound "
            "(Section 3.3.7)."
        ),
    )


def table_summary(rows: Sequence[dict[str, str]], counts: str, stamp: str) -> Table:
    def cell(r: dict[str, str], condition: str, digits: int) -> str:
        mean = number(r.get(f"ort_{condition}"))
        if mean is None:
            return DASH
        low, high = number(r.get(f"min_{condition}")), number(r.get(f"max_{condition}"))
        return f"{fmt(mean, digits)} ({fmt(low, digits)}{EN_DASH}{fmt(high, digits)})"

    body = []
    for r in rows:
        label = SUMMARY_LABELS.get(r["olcu"], r["olcu"])
        digits = 1 if ("SUS" in r["olcu"] or "%" in r["olcu"]) else 2
        body.append([label, cell(r, "A", digits), cell(r, "B", digits)])
    return Table(
        caption=(
            f"Table 4.6. Summary by condition: mean (smallest{EN_DASH}largest participant){stamp}"
        ),
        header=["Measure", "A: letter by letter", "B: abbreviation expansion"],
        rows=body,
        widths_cm=[6.1, 4.6, 4.6],
        align="lrr",
        note=f"{counts} No hypothesis tests were run (Section 3.3.8).",
    )


def table_short_items(survey: Sequence[dict[str, str]], stamp: str) -> Table:
    people = sorted((r.get("katilimci") or "").strip().upper() for r in survey)
    people = [p for p in people if p.startswith("K")]
    answers = {(r.get("katilimci") or "").strip().upper(): r for r in survey}
    body = []
    for item, text in SHORT_ITEMS.items():
        values = [number(answers[p].get(item)) for p in people]
        given = [v for v in values if v is not None]
        median = statistics.median(given) if given else None
        body.append(
            [item, text]
            + [DASH if v is None else f"{v:.0f}" for v in values]
            + [DASH if median is None else f"{median:g}"]
        )
    width = (15.3 - 1.15 - 6.35) / (len(people) + 1)
    return Table(
        caption=f"Table 4.7. Answers to the short items (1 = strongly disagree, 5 = strongly "
        f"agree){stamp}",
        header=["Item", "Statement", *people, "Median"],
        rows=body,
        widths_cm=[1.15, 6.35] + [width] * (len(people) + 1),
        align="ll" + "r" * (len(people) + 1),
        note="Items k1 to k3 are worded negatively and k4 and k5 positively (Table B.2). "
        "The items are not a validated scale, so no total is computed.",
    )


def draw_figure(rows: Sequence[dict[str, str]], path: Path, trial: bool) -> None:
    """Katılımcı başına A ve B'nin WPM'i (atlananlar hariç), uçlar arasında çizgi."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.lines import Line2D

    plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 8})
    data = [
        (r["katilimci"], number(r.get("wpm_A")), number(r.get("wpm_B")), number(r.get("oran_B_A")))
        for r in rows
    ]
    fig, ax = plt.subplots(figsize=(6.1, 0.55 * len(data) + 0.9), dpi=300)
    fig.subplots_adjust(
        left=0.1,
        right=0.88,
        top=1 - 0.42 / (0.55 * len(data) + 0.9),
        bottom=0.5 / (0.55 * len(data) + 0.9),
    )
    values = [v for _, a, b, _ in data for v in (a, b) if v is not None]
    high = max(values) * 1.12 if values else 1.0
    for y, (_name, a, b, ratio) in enumerate(reversed(data)):
        if a is not None and b is not None:
            ax.plot([a, b], [y, y], color=AXIS, linewidth=2, solid_capstyle="round", zorder=1)
        if a is not None:
            ax.scatter(
                [a],
                [y],
                s=46,
                marker="o",
                color=COLOR_A,
                edgecolors="white",
                linewidths=1.5,
                zorder=3,
            )
        if b is not None:
            ax.scatter(
                [b],
                [y],
                s=40,
                marker="s",
                color=COLOR_B,
                edgecolors="white",
                linewidths=1.5,
                zorder=3,
            )
        if ratio is not None:
            ax.text(
                1.01,
                y,
                f"B/A {ratio:.2f}".replace("-", MINUS),
                transform=ax.get_yaxis_transform(),
                va="center",
                ha="left",
                fontsize=8,
                color=INK_2,
            )
    ax.set_yticks(range(len(data)), [name for name, *_ in reversed(data)])
    ax.set_xlim(0, high)
    ax.set_ylim(-0.6, len(data) - 0.4)
    ax.set_xlabel("Words per minute (skipped sentences left out)", color=INK_2, fontsize=8)
    ax.tick_params(length=0, colors=INK_2, labelsize=8)
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(AXIS)
    ax.xaxis.grid(True, color=GRID, linewidth=0.6)
    ax.set_axisbelow(True)
    handles = [
        Line2D(
            [0],
            [0],
            marker="o",
            linestyle="",
            markersize=6,
            markerfacecolor=COLOR_A,
            markeredgecolor="white",
            label="A: letter by letter",
        ),
        Line2D(
            [0],
            [0],
            marker="s",
            linestyle="",
            markersize=5.5,
            markerfacecolor=COLOR_B,
            markeredgecolor="white",
            label="B: abbreviation expansion",
        ),
    ]
    fig.legend(
        handles=handles,
        loc="upper center",
        ncol=2,
        frameon=False,
        fontsize=8,
        labelcolor=INK_2,
        bbox_to_anchor=(0.5, 1.0),
    )
    if trial:
        fig.text(
            0.5,
            0.45,
            "DENEME · yapay veri · sonuç değil",
            ha="center",
            va="center",
            rotation=8,
            fontsize=15,
            color="#9c9c9c",
            alpha=0.45,
            zorder=10,
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=300, facecolor="white")
    plt.close(fig)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Çalışma B bulgularını rapora işler (4.2)")
    parser.add_argument("analysis", type=Path, help="study_descriptive çıktı klasörü (analiz)")
    parser.add_argument("--survey", type=Path, required=True, help="anket.csv (k1–k5)")
    parser.add_argument("--docx", type=Path, required=True, help="rapor (report/rapor.docx)")
    parser.add_argument("--out", type=Path, default=None, help="çıktı (varsayılan: --docx)")
    parser.add_argument("--deneme", action="store_true", help="prova: DENEME damgası, başka dosya")
    args = parser.parse_args(argv)

    out = args.out or args.docx
    if args.deneme and out.resolve() == args.docx.resolve():
        print("--deneme yalnızca --out ile başka bir dosyaya yazar.")
        return 2
    participants = read_csv(args.analysis / "katilimci_tablosu.csv")
    summary = read_csv(args.analysis / "kosul_ozeti.csv")
    calibration_path = args.analysis / "kalibrasyon_tablosu.csv"
    calibration = read_csv(calibration_path) if calibration_path.exists() else []
    survey = read_csv(args.survey)
    stamp = f" {TRIAL_STAMP}" if args.deneme else ""

    faster, n = faster_with_b(participants, "wpm")
    faster180, n180 = faster_with_b(participants, "wpm180")
    counts = (
        f"With B, {faster} of {n} participants typed faster, and {faster180} of {n180} when each "
        "skipped sentence was counted with 180 s."
    )
    figure_path = args.analysis / "sekil_4_2.png"
    draw_figure(participants, figure_path, args.deneme)

    intro = (
        ("Table 4.4 gives the calibration of each participant, " if calibration else "")
        + "Table 4.5 the results of each participant and Table 4.6 the summary by condition. "
        "Figure 4.2 shows the typing speed of each participant in both conditions, and "
        f"Table 4.7 the answers to the short items. {counts}"
    )
    blocks: list[Block] = [intro + stamp]
    if calibration:
        blocks.append(table_calibration(calibration, stamp))
    else:
        blocks.append("[TODO: calibration table: run study_descriptive with --calibration]")
    blocks += [
        "[TODO: Text: participant flow first (calibration attempts, whether the exclusion rule of "
        "Section 3.3.7 applied under the rule of 21 December), then speed, corrections, SUS "
        "against 68 (H-B2) and the short items. Descriptive only, no p-values; the 6.63 words "
        "per minute of Yıldız and Yorulmaz (2019) only as context.]",
        table_participants(participants, stamp),
        table_summary(summary, counts, stamp),
        Figure(
            figure_path,
            15.5,
            "Figure 4.2. Typing speed of each participant with letter-by-letter typing (A) and "
            "abbreviation expansion (B), skipped sentences left out. The ratio B/A is given on "
            f"the right; Table 4.5 also gives it with 180 s for each skipped sentence.{stamp}",
        ),
        table_short_items(survey, stamp),
    ]
    document = docx.Document(str(args.docx))
    try:
        replace_paragraph(document, MARKER, blocks)
    except ValueError as error:
        print(f"4.2 TODO'su bulunamadı; betik bu raporda zaten çalışmış olabilir ({error}).")
        return 1
    document.save(str(out))
    print(f"Yazıldı: {figure_path}\nYazıldı: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
