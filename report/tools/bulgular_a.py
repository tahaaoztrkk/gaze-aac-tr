"""Çalışma A bulgularını (Bölüm 4.1) ``hypotheses_a.py`` çıktılarından rapora işler.

Test kümesi bir kez koşulup ``hypotheses_a`` çalıştırıldıktan sonra (README, "Bulgular"):

    python report/tools/bulgular_a.py results/hipotez_a --docx report/rapor.docx

Okur: ``<önek>_betimsel.csv`` ve ``<önek>_testler.csv``. Yazar: ``<önek>_sekil_4_1.png`` ve
rapordaki 4.1 TODO'sunun yerine giriş cümlesi, Tablo 4.1 (birincil kümede bütün koşullar),
Tablo 4.2 (ön kayıtlı testler), Şekil 4.1 (bağlamsız; ilk-1 ve KSR, nominal tasarrufla),
Tablo 4.3 (ince ayarlı, bağlamsız: birincil, bütün ve yeni cümleler) ve yorum için iki TODO.
Sayılar elle yazılmaz; tablolar, şekil ve giriş cümlesindeki sayılar bu iki dosyadan gelir.
Yorum (hangi hipotez desteklendi) yazarlarındır; betik karar yazmaz.

Prova: ``--deneme`` doğrulama çıktılarıyla çalışmak içindir; başlıklara ve şekle DENEME
damgası basar ve yalnızca ``--out`` ile verilen başka bir dosyaya yazar.

Koşulamayan koşullar (ön kayıt 3.2, 25 Aralık: test koşusu önce testlerin 6 koşulunu koşar,
kalan betimsel koşullar zaman kalırsa): betimsel tabloda olmayan koşul Tablo 4.1'de "not run"
satırı, Şekil 4.1'de sütunsuz "not run" yazısı olur; giriş cümlesi kaç koşulun koşulduğunu
söyler. Testlerin 6 koşulundan biri eksikse betik durur.

Gerekenler: ``pip install python-docx matplotlib``.
"""

from __future__ import annotations

import argparse
import colorsys
import csv
import re
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import docx

sys.path.insert(0, str(Path(__file__).resolve().parent))
from docx_tools import Block, Figure, Table, replace_paragraph

MARKER = "[TODO: Main table (one row per condition)"
SCHEMES = ("S1", "S2", "S3", "S4")
MINUS = "\u2212"
DASH = "\u2014"
TRIAL_STAMP = "[TODO: DENEME – doğrulama verisi ve vekil modeller; sonuç değildir]"

# Kategorik renkler: dataviz varsayılan paletinin ilk üç yuvası (beyaz zeminde, bütün
# çiftlerde renk körlüğü denetiminden geçmiş). Gri baskıda ayrılsın diye ikinci ve üçüncü
# modele 45° ve 135° tarama da verilir.
COLORS = ("#257de0", "#f47230", "#00b894")
HATCHES = (None, "////", "\\\\\\\\")
INK = "#191919"
INK_2 = "#666666"
GRID = "#e7e7e7"
AXIS = "#c2c2c2"

# hypotheses_a.py'nin yazdığı karşılaştırmalar ve rapordaki adları.
COMPARISONS = {
    ("H-A1", "S1 → S4 (ince ayarlı, bağlamsız)"): "S1 vs S4: selections per sentence",
    ("H-A2", "S1 → S2 (ince ayarlı, bağlamsız)"): "S1 vs S2: top-1 accuracy (%)",
    ("H-A2", "S1 → S3 (ince ayarlı, bağlamsız)"): "S1 vs S3: top-1 accuracy (%)",
    ("H-A2", "S1 → S4 (ince ayarlı, bağlamsız)"): "S1 vs S4: top-1 accuracy (%)",
    ("H-A3", "sıfır atış → ince ayarlı (S1, bağlamsız)"): "Zero-shot vs fine-tuned (S1): "
    "top-1 accuracy (%)",
    ("H-A4", "bağlamsız → bağlamlı (ince ayarlı, S1)"): "Without vs with context (S1): "
    "top-1 accuracy (%)",
}


@dataclass(frozen=True)
class Model:
    provider: str
    label: str


@dataclass(frozen=True)
class Summary:
    """``<önek>_betimsel.csv``'nin bir satırı."""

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
    expansion_ms: float


@dataclass(frozen=True)
class Test:
    """``<önek>_testler.csv``'nin bir satırı (fark: ikinci − birinci)."""

    hypothesis: str
    comparison: str
    first: float
    second: float
    difference: float
    ci_low: float
    ci_high: float
    effect: float
    p: float
    p_holm: float | None
    note: str


def read_summaries(path: Path) -> dict[tuple[str, str, str, bool], Summary]:
    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if not rows or "istek_ort_ms" not in rows[0]:
        raise SystemExit(f"{path}: 'istek_ort_ms' yok; hypotheses_a.py'nin güncel sürümüyle üretin")
    summaries = [
        Summary(
            sentence_set=r["kume"],
            provider=r["saglayici"],
            scheme=r["sema"],
            context=r["baglam"] == "True",
            n=int(r["n"]),
            ksr=float(r["ksr"]),
            nominal=float(r["nominal"]),
            top1=float(r["ilk1"]),
            top5=float(r["ilk5"]),
            mrr=float(r["mrr"]),
            found=float(r["bulunan"]),
            expansion_ms=float(r["istek_ort_ms"]),
        )
        for r in rows
    ]
    return {(s.sentence_set, s.provider, s.scheme, s.context): s for s in summaries}


def read_tests(path: Path) -> list[Test]:
    def optional(value: str) -> float | None:
        return float(value) if value.strip() else None

    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    tests = [
        Test(
            hypothesis=r["hipotez"],
            comparison=r["karsilastirma"],
            first=float(r["birinci"]),
            second=float(r["ikinci"]),
            difference=float(r["fark"]),
            ci_low=float(r["ga_alt"]),
            ci_high=float(r["ga_ust"]),
            effect=float(r["etki"]),
            p=float(r["p"]),
            p_holm=optional(r["p_holm"]),
            note=r["not"],
        )
        for r in rows
    ]
    unknown = [
        (t.hypothesis, t.comparison)
        for t in tests
        if (t.hypothesis, t.comparison) not in COMPARISONS
    ]
    if unknown or len(tests) != len(COMPARISONS):
        raise SystemExit(f"{path}: beklenen 6 test yok ya da tanınmayan karşılaştırma: {unknown}")
    return tests


def get(
    index: dict[tuple[str, str, str, bool], Summary],
    sentence_set: str,
    provider: str,
    scheme: str,
    context: bool,
) -> Summary:
    try:
        return index[(sentence_set, provider, scheme, context)]
    except KeyError:
        raise SystemExit(
            f"Betimsel tabloda yok: küme={sentence_set} model={provider} şema={scheme} "
            f"bağlam={context}. --finetuned/--zeroshot/--bigram adlarını denetleyin."
        ) from None


def find(
    index: dict[tuple[str, str, str, bool], Summary],
    sentence_set: str,
    provider: str,
    scheme: str,
    context: bool,
) -> Summary | None:
    """``get`` gibi, ama koşulamamış (betimsel tabloda olmayan) koşul için None."""
    return index.get((sentence_set, provider, scheme, context))


# Testlerin kullandığı 6 koşul (ön kayıt 3.2): hepsi koşulmuş olmalı.
def required(models: Sequence[Model]) -> list[tuple[str, str, bool]]:
    finetuned, zeroshot = models[0].provider, models[1].provider
    rows = [(finetuned, scheme, False) for scheme in SCHEMES]
    return rows + [(finetuned, "S1", True), (zeroshot, "S1", False)]


def missing_conditions(
    index: dict[tuple[str, str, str, bool], Summary], models: Sequence[Model]
) -> list[tuple[str, str, bool]]:
    """Birincil kümede koşulamamış koşullar (model adı, şema, bağlam)."""
    return [
        (m.provider, s, c)
        for m in models
        for s in SCHEMES
        for c in (False, True)
        if find(index, "birincil", m.provider, s, c) is None
    ]


def num(value: float, digits: int = 1, sign: bool = False) -> str:
    """Sayı; eksi işareti tipografik, sıfır işaretsiz."""
    if round(value, digits) == 0:
        return f"{0:.{digits}f}"
    text = f"{value:+.{digits}f}" if sign else f"{value:.{digits}f}"
    return text.replace("-", MINUS)


def ms(value: float) -> str:
    return f"{value:.1f}" if value < 10 else f"{value:,.0f}"


def p_text(value: float | None) -> str:
    if value is None:
        return DASH
    return "< 0.001" if value < 0.001 else f"{value:.3f}"


def set_size(index: dict[tuple[str, str, str, bool], Summary], sentence_set: str) -> int:
    sizes = {s.n for key, s in index.items() if key[0] == sentence_set}
    if len(sizes) > 1:
        raise SystemExit(f"'{sentence_set}' kümesinde koşulların cümle sayıları farklı: {sizes}")
    return sizes.pop() if sizes else 0


def table_4_1(
    index: dict[tuple[str, str, str, bool], Summary], models: Sequence[Model], n: int, stamp: str
) -> Table:
    rows: list[list[str]] = []
    not_run = 0
    for model in models:
        for position, (scheme, context) in enumerate(
            (s, c) for s in SCHEMES for c in (False, True)
        ):
            label = [model.label if position == 0 else "", scheme, "Yes" if context else "No"]
            s = find(index, "birincil", model.provider, scheme, context)
            if s is None:
                # Nominal tasarruf yalnızca şemaya ve cümlelere bağlı: ince ayarlı modelin
                # bağlamsız koşulundan alınır (o koşul testlerin koşulu, her zaman koşulur).
                nominal = get(index, "birincil", models[0].provider, scheme, False).nominal
                rows.append(label + [num(nominal)] + [DASH] * 6)
                not_run += 1
                continue
            rows.append(
                label
                + [
                    num(s.nominal),
                    num(s.ksr),
                    num(s.top1),
                    num(s.top5),
                    num(s.mrr, 3),
                    num(s.found),
                    ms(s.expansion_ms),
                ]
            )
    bigram = models[-1].provider
    pairs = [
        (find(index, "birincil", bigram, sc, False), find(index, "birincil", bigram, sc, True))
        for sc in SCHEMES
    ]
    same = all(a is not None and b is not None and _measures(a) == _measures(b) for a, b in pairs)
    bigram_note = (
        " The bigram model does not use the context, so its two rows for each scheme differ "
        "at most in latency."
        if same
        else ""
    )
    not_run_note = (
        f" {DASH}: not run; the condition was not finished before 29 December, as the "
        "pre-registered order of the test run allowed (Section 3.2.2)."
        if not_run
        else ""
    )
    return Table(
        caption=f"Table 4.1. Results of all conditions on the {n} primary test sentences{stamp}",
        header=[
            "Model",
            "Scheme",
            "Context",
            "Nominal saving (%)",
            "KSR (%)",
            "Top-1 (%)",
            "Top-5 (%)",
            "MRR",
            "Found (%)",
            "Latency (ms)",
        ],
        rows=rows,
        widths_cm=[2.0, 1.6, 1.6, 1.75, 1.3, 1.3, 1.3, 1.3, 1.6, 1.6],
        align="lll" + "r" * 7,
        merge_first_column=True,
        note=(
            "Nominal saving depends only on the scheme and the sentences, so it is the same for "
            "every model. Latency is the mean time of one expansion, including a refill, on the "
            "machine used for the test run." + bigram_note + not_run_note
        ),
    )


def _measures(s: Summary) -> tuple[float, ...]:
    return (s.ksr, s.nominal, s.top1, s.top5, s.mrr, s.found)


def table_4_2(tests: Sequence[Test], n: int, stamp: str) -> Table:
    rows: list[list[str]] = []
    discordant: list[str] = []
    zeros = ""
    effect = ""
    for t in tests:
        label = COMPARISONS[(t.hypothesis, t.comparison)]
        if t.hypothesis == "H-A1":
            first, second = f"{t.first:.2f}", f"{t.second:.2f}"
            diff = f"{num(t.difference, 1, sign=True)} [{num(t.ci_low)}, {num(t.ci_high)}]"
            effect = num(t.effect, 2)
            found = re.search(r"sıfır fark (\d+) cümle", t.note)
            zeros = found.group(1) if found else "?"
        else:
            first, second = num(100 * t.first), num(100 * t.second)
            diff = (
                f"{num(100 * t.difference, 1, sign=True)} "
                f"[{num(100 * t.ci_low)}, {num(100 * t.ci_high)}]"
            )
            pair = re.search(r"yalnız birinci doğru (\d+), yalnız ikinci doğru (\d+)", t.note)
            short = label.split(":")[0]
            discordant.append(f"{short} {pair.group(1)}/{pair.group(2)}" if pair else short)
        rows.append([t.hypothesis, label, first, second, diff, p_text(t.p), p_text(t.p_holm)])
    note = (
        f"All tests on the {n} primary test sentences, with the fine-tuned model and without "
        "context unless named. Differences are second minus first, with bootstrap 95% "
        "confidence intervals. H-A1: mean selections per sentence and the median of the paired "
        f"differences; rank-biserial r = {effect}; {zeros} sentences with no difference were left "
        "out of the Wilcoxon test, which is not corrected. H-A2 to H-A4: top-1 accuracy on the "
        "first attempt; the difference, in percentage points, is the effect size; exact McNemar "
        "tests with Holm's correction over the five tests. Discordant pairs (only first right / "
        "only second right): "
        + "; ".join(discordant)
        + ". Values are rounded separately, so a difference can differ by 0.1 from the "
        "difference of the rounded values."
    )
    return Table(
        caption=f"Table 4.2. Pre-registered tests of Study A{stamp}",
        header=[
            "Hypothesis",
            "Comparison",
            "First",
            "Second",
            "Difference [95% CI]",
            "p",
            "p (Holm)",
        ],
        rows=rows,
        widths_cm=[2.1, 4.25, 1.35, 1.6, 3.05, 1.25, 1.5],
        align="llrrrrr",
        note=note,
    )


def table_4_3(
    index: dict[tuple[str, str, str, bool], Summary],
    finetuned: str,
    sizes: dict[str, int],
    stamp: str,
) -> Table:
    sets = [("birincil", "primary"), ("tum", "all"), ("yeni", "new")]
    sets = [(key, name) for key, name in sets if sizes.get(key)]
    header = ["Scheme"]
    header += [f"KSR, {name} ({sizes[key]})" for key, name in sets]
    header += [f"Top-1, {name} ({sizes[key]})" for key, name in sets]
    rows = []
    for scheme in SCHEMES:
        cells = [get(index, key, finetuned, scheme, False) for key, _ in sets]
        rows.append([scheme] + [num(c.ksr) for c in cells] + [num(c.top1) for c in cells])
    width = (15.2 - 1.75) / (len(header) - 1)
    return Table(
        caption=(
            "Table 4.3. Fine-tuned model without context on the primary set, on all test "
            f"sentences and on the new sentences only (%){stamp}"
        ),
        header=header,
        rows=rows,
        widths_cm=[1.75] + [width] * (len(header) - 1),
        align="l" + "r" * (len(header) - 1),
        note=(
            "The new sentences are the test sentences added to the corpus on 11 December; "
            "they have no context (Section 3.1.6)."
        ),
    )


def _darker(color: str, factor: float = 0.62) -> tuple[float, float, float]:
    r, g, b = (int(color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    h, lightness, s = colorsys.rgb_to_hls(r, g, b)
    return colorsys.hls_to_rgb(h, lightness * factor, s)


def draw_figure(
    index: dict[tuple[str, str, str, bool], Summary],
    models: Sequence[Model],
    path: Path,
    trial: bool,
) -> None:
    """İki panel: (a) ilk-1, (b) KSR ve her şemanın nominal tasarrufu (kesikli çizgi)."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.lines import Line2D
    from matplotlib.patches import Patch, PathPatch
    from matplotlib.path import Path as MplPath

    plt.rcParams.update(
        {
            "font.family": "DejaVu Sans",
            "font.size": 8,
            "hatch.linewidth": 0.6,
            "axes.unicode_minus": True,
        }
    )
    fig, axes = plt.subplots(1, 2, figsize=(6.1, 2.8), dpi=300)
    fig.subplots_adjust(left=0.07, right=0.99, bottom=0.11, top=0.78, wspace=0.18)
    group = 0.8
    slot = group / len(models)
    width = slot * 0.86

    def values(metric: str) -> list[list[float | None]]:
        """Koşulamamış koşul None (sütun çizilmez, yerine "not run" yazılır)."""
        out: list[list[float | None]] = []
        for m in models:
            row: list[float | None] = []
            for s in SCHEMES:
                summary = find(index, "birincil", m.provider, s, False)
                row.append(None if summary is None else getattr(summary, metric))
            out.append(row)
        return out

    top1, ksr = values("top1"), values("ksr")
    nominal = [get(index, "birincil", models[0].provider, s, False).nominal for s in SCHEMES]
    low = min([0.0] + [v for series in ksr for v in series if v is not None])
    low = -10.0 * ((-low + 9.99) // 10) if low < 0 else 0.0
    panels = [
        (axes[0], top1, "(a) Top-1 accuracy (%)", (0.0, 100.0)),
        (axes[1], ksr, "(b) KSR (%) and nominal saving", (low, 100.0)),
    ]
    for ax, _data, title, limits in panels:
        ax.set_xlim(-0.55, len(SCHEMES) - 0.45)
        ax.set_ylim(*limits)
        ax.set_xticks(range(len(SCHEMES)), SCHEMES)
        ax.set_yticks([t for t in (-50, -25, 0, 25, 50, 75, 100) if limits[0] <= t <= 100])
        ax.tick_params(length=0, colors=INK_2, labelsize=8)
        for side in ("top", "right", "left", "bottom"):
            ax.spines[side].set_visible(False)
        ax.yaxis.grid(True, color=GRID, linewidth=0.6)
        ax.set_axisbelow(True)
        ax.axhline(0, color=AXIS, linewidth=0.8, zorder=1)
        ax.set_title(title, loc="left", fontsize=9, color=INK, pad=6)

    fig.canvas.draw()
    radius_pt = 3.0
    for ax, data, _, _ in panels:
        inverse = ax.transData.inverted()
        x0, y0 = inverse.transform((0, 0))
        x1, y1 = inverse.transform((1, 1))
        per_pt = fig.dpi / 72
        rx, ry = abs(x1 - x0) * per_pt * radius_pt, abs(y1 - y0) * per_pt * radius_pt
        for k, series in enumerate(data):
            for i, height in enumerate(series):
                left = i - group / 2 + k * slot + (slot - width) / 2
                if height is None:
                    ax.text(
                        left + width / 2,
                        2.0,
                        "not run",
                        rotation=90,
                        ha="center",
                        va="bottom",
                        fontsize=6,
                        color=INK_2,
                        zorder=3,
                    )
                    continue
                if round(height, 6) == 0:
                    continue
                ax.add_patch(
                    PathPatch(
                        _bar_path(MplPath, left, width, height, rx, ry),
                        facecolor=COLORS[k],
                        edgecolor=_darker(COLORS[k]),
                        linewidth=0,
                        hatch=HATCHES[k],
                        zorder=2,
                    )
                )
    # (a) yalnızca ince ayarlı modelin değerleri yazılır; geri kalanı eksende ve Tablo 4.1'de.
    for i, value in enumerate(top1[0]):
        if value is None:  # olmaz: ince ayarlı bağlamsız koşullar testlerin koşulları
            continue
        x = i - group / 2 + slot / 2
        axes[0].text(
            x, value + 1.5, f"{value:.0f}", ha="center", va="bottom", fontsize=7, color=INK
        )
    # (b) her şemanın nominal tasarrufu: grubun üstünde kesikli çizgi ve değeri.
    for i, value in enumerate(nominal):
        axes[1].plot(
            [i - group / 2, i + group / 2],
            [value, value],
            color=INK_2,
            linewidth=1.1,
            linestyle=(0, (4.5, 3)),
            zorder=3,
        )
        axes[1].text(
            i, value + 1.5, f"{value:.0f}", ha="center", va="bottom", fontsize=7, color=INK_2
        )

    handles: list[Patch | Line2D] = [
        Patch(
            facecolor=COLORS[k],
            edgecolor=_darker(COLORS[k]),
            linewidth=0,
            hatch=HATCHES[k],
            label=m.label,
        )
        for k, m in enumerate(models)
    ]
    handles.append(
        Line2D(
            [0], [0], color=INK_2, linewidth=1.1, linestyle=(0, (4.5, 3)), label="Nominal saving"
        )
    )
    fig.legend(
        handles=handles,
        loc="upper center",
        ncol=len(handles),
        frameon=False,
        fontsize=8,
        bbox_to_anchor=(0.5, 1.0),
        handlelength=1.6,
        columnspacing=1.4,
        labelcolor=INK_2,
    )
    if trial:
        fig.text(
            0.5,
            0.45,
            "DENEME · doğrulama verisi, vekil modeller · sonuç değil",
            ha="center",
            va="center",
            rotation=10,
            fontsize=15,
            color="#9c9c9c",
            alpha=0.45,
            zorder=10,
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=300, facecolor="white")
    plt.close(fig)


def _bar_path(
    mpl_path: type, left: float, width: float, height: float, rx: float, ry: float
) -> object:
    """Taban düz, veri ucu yuvarlak çubuk (yükseklik eksiyse uç aşağıda)."""
    sign = 1.0 if height > 0 else -1.0
    h = abs(height)
    ry = min(ry, h)
    rx = min(rx, width / 2)
    right = left + width
    points = [
        (left, 0.0),
        (left, h - ry),
        (left, h),
        (left + rx, h),
        (right - rx, h),
        (right, h),
        (right, h - ry),
        (right, 0.0),
        (left, 0.0),
    ]
    codes = [
        mpl_path.MOVETO,
        mpl_path.LINETO,
        mpl_path.CURVE3,
        mpl_path.CURVE3,
        mpl_path.LINETO,
        mpl_path.CURVE3,
        mpl_path.CURVE3,
        mpl_path.LINETO,
        mpl_path.CLOSEPOLY,
    ]
    return mpl_path([(x, sign * y) for x, y in points], codes)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Çalışma A bulgularını rapora işler (4.1)")
    parser.add_argument(
        "prefix", type=Path, help="hypotheses_a --out öneki (ör. results/hipotez_a)"
    )
    parser.add_argument("--docx", type=Path, required=True, help="rapor (report/rapor.docx)")
    parser.add_argument("--out", type=Path, default=None, help="çıktı (varsayılan: --docx)")
    parser.add_argument("--finetuned", default="hf_local+lora", help="ince ayarlı modelin adı")
    parser.add_argument("--zeroshot", default="hf_local", help="sıfır atış modelin adı")
    parser.add_argument("--bigram", default="ngram", help="bigram modelin adı")
    parser.add_argument("--deneme", action="store_true", help="prova: DENEME damgası, başka dosya")
    args = parser.parse_args(argv)

    out = args.out or args.docx
    if args.deneme and out.resolve() == args.docx.resolve():
        print("--deneme yalnızca --out ile başka bir dosyaya yazar.")
        return 2
    prefix: Path = args.prefix
    index = read_summaries(prefix.with_name(f"{prefix.name}_betimsel.csv"))
    tests = read_tests(prefix.with_name(f"{prefix.name}_testler.csv"))
    models = [
        Model(args.finetuned, "Fine-tuned"),
        Model(args.zeroshot, "Zero-shot"),
        Model(args.bigram, "Bigram"),
    ]
    sizes = {name: set_size(index, name) for name in ("birincil", "tum", "yeni")}
    n = sizes["birincil"]
    missing = missing_conditions(index, models)
    lacking = [c for c in required(models) if c in missing]
    if lacking:
        raise SystemExit(f"Testlerin koşulu koşulmamış: {lacking}. Tablo 4.2 yazılamaz.")
    stamp = f" {TRIAL_STAMP}" if args.deneme else ""
    figure_path = prefix.with_name(f"{prefix.name}_sekil_4_1.png")
    draw_figure(index, models, figure_path, args.deneme)

    conditions = 3 * len(SCHEMES) * 2
    if missing:
        first = (
            f"Table 4.1 gives the results of the {conditions - len(missing)} of the {conditions} "
            f"conditions that were run before 29 December, on the {n} primary test sentences; "
            f"the other {len(missing)} were not run (Section 3.2.2)."
        )
    else:
        first = (
            f"Table 4.1 gives the results of all {conditions} conditions on the {n} primary "
            "test sentences."
        )
    intro = (
        first + " Table 4.2 gives the pre-registered tests. Figure 4.1 shows, without context, "
        "how the schemes trade savings for accuracy."
    )
    if sizes.get("tum"):
        intro += (
            " Table 4.3 repeats the main condition, the fine-tuned model without context, on all "
            f"{sizes['tum']} test sentences"
            + (f" and on the {sizes['yeni']} new ones." if sizes.get("yeni") else ".")
        )
    blocks: list[Block] = [
        intro + stamp,
        table_4_1(index, models, n, stamp),
        (
            "[TODO: Text, in the order of the hypotheses. H-A1 first (Table 4.2): direction, median "
            "difference with its interval, r and p, and whether it is supported under the rule of "
            "Section 3.2.5. Then H-A2 (supported only if S1 is lower in all three tests after "
            "correction), H-A3 and H-A4. Analyses that were not pre-registered go under a separate "
            "heading (Appendix A).]"
        ),
        table_4_2(tests, n, stamp),
        Figure(
            figure_path,
            15.5,
            "Figure 4.1. Top-1 accuracy (a) and KSR (b) of the three models with each scheme, "
            f"without context, on the {n} primary test sentences. The dashed line over each "
            "scheme is its nominal saving, the KSR it would reach if every first attempt were "
            "right."
            + (
                " Conditions that were not run have no bar."
                if any(not context for _, _, context in missing)
                else ""
            )
            + stamp,
        ),
        table_4_3(index, args.finetuned, sizes, stamp),
        (
            "[TODO: Text: latency of the fine-tuned model (Table 4.1), and whether the results on "
            "all and on the new sentences point the same way as on the primary set (Table 4.3).]"
        ),
    ]
    document = docx.Document(str(args.docx))
    try:
        replace_paragraph(document, MARKER, blocks)
    except ValueError as error:
        print(f"4.1 TODO'su bulunamadı; betik bu raporda zaten çalışmış olabilir ({error}).")
        return 1
    document.save(str(out))
    print(f"Yazıldı: {figure_path}\nYazıldı: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
