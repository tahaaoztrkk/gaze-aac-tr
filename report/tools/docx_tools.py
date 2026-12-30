"""rapor.docx'e betikle parça işlemek için küçük yardımcılar (python-docx).

Metinde üç işaret kullanılır: ``*italik*``, ``**kalın**`` ve ``[TODO: ...]`` /
``[VERIFY: ...]`` (sarı, kalın; CI bunları sayar). Başlıklar bölüm şablonundaki
``Table`` ve ``Figure`` stilleriyle, tek satır aralığıyla yazılır: tablo başlığı
tablonun üstünde, şekil başlığı şeklin altında.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from docx.document import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from docx.table import Table as DocxTable
from docx.text.paragraph import Paragraph

_MARKS = re.compile(r"(\[(?:TODO|VERIFY)[^\]]*\]|\*\*[^*]+\*\*|\*[^*]+\*)")


@dataclass(frozen=True)
class Figure:
    """Resim ve altında başlığı."""

    path: Path
    width_cm: float
    caption: str


@dataclass(frozen=True)
class Table:
    """Başlık (üstte), tablo ve isteğe bağlı not (altta, küçük punto).

    ``align`` her sütun için ``"l"`` (sola) ya da ``"r"`` (sağa); başlık satırı da
    aynı hizayı alır. ``merge_first_column``: ilk sütunda boş bırakılan hücreler
    üstlerindeki dolu hücreyle dikey birleştirilir (ör. model adı bir kez yazılır).
    """

    caption: str
    header: Sequence[str]
    rows: Sequence[Sequence[str]]
    widths_cm: Sequence[float]
    note: str | None = None
    align: str | None = None
    font_pt: float = 10.0
    merge_first_column: bool = False


Block = str | Figure | Table


def find(doc: Document, startswith: str) -> Paragraph:
    """Metni ``startswith`` ile başlayan TEK paragrafı döndürür; yoksa ya da birden çoksa hata."""
    hits = [p for p in doc.paragraphs if p.text.strip().startswith(startswith)]
    if len(hits) != 1:
        raise ValueError(f"{startswith!r} ile başlayan {len(hits)} paragraf var, 1 bekleniyordu")
    return hits[0]


def new_before(anchor: Paragraph, style: str | None = None) -> Paragraph:
    """``anchor``'dan önce boş paragraf."""
    paragraph = anchor.insert_paragraph_before()
    if style:
        paragraph.style = style
    return paragraph


def add_runs(paragraph: Paragraph, text: str) -> None:
    """İşaretli metni runlara çevirip paragrafın sonuna ekler."""
    for part in _MARKS.split(text):
        if not part:
            continue
        if part.startswith(("[TODO", "[VERIFY")):
            run = paragraph.add_run(part)
            run.bold = True
            run.font.highlight_color = WD_COLOR_INDEX.YELLOW
        elif part.startswith("**"):
            paragraph.add_run(part[2:-2]).bold = True
        elif part.startswith("*"):
            paragraph.add_run(part[1:-1]).italic = True
        else:
            paragraph.add_run(part)


def _single(paragraph: Paragraph) -> None:
    paragraph.paragraph_format.line_spacing_rule = WD_LINE_SPACING.SINGLE


def insert_table(doc: Document, anchor: Paragraph, table: Table) -> None:
    """``anchor``'dan önce başlık, tablo ve not. Başlık satırı her sayfada tekrarlanır."""
    if len(table.widths_cm) != len(table.header):
        raise ValueError("Sütun genişliği sayısı başlık sayısına eşit olmalı")
    align = table.align or "l" * len(table.header)
    caption = new_before(anchor, "Table")
    add_runs(caption, table.caption)
    _single(caption)
    caption.paragraph_format.keep_with_next = True

    grid = doc.add_table(rows=1 + len(table.rows), cols=len(table.header))
    grid.style = doc.styles["Table Grid"]
    grid.alignment = WD_TABLE_ALIGNMENT.CENTER
    grid.autofit = False
    for column, width in zip(grid.columns, table.widths_cm, strict=True):
        column.width = Cm(width)
    all_rows = [list(table.header), *[list(r) for r in table.rows]]
    for r_index, values in enumerate(all_rows):
        for c_index, value in enumerate(values):
            cell = grid.cell(r_index, c_index)
            cell.width = Cm(table.widths_cm[c_index])
            paragraph = cell.paragraphs[0]
            add_runs(paragraph, f"**{value}**" if r_index == 0 and value else value)
            fmt = paragraph.paragraph_format
            _single(paragraph)
            fmt.space_before = Pt(1.5)
            fmt.space_after = Pt(1.5)
            fmt.first_line_indent = Cm(0)
            # Küçük tablolar bölünmesin; uzun tabloda başlık satırı zaten tekrarlanır.
            if r_index < len(table.rows) and len(table.rows) <= 12:
                fmt.keep_with_next = True
            paragraph.alignment = (
                WD_ALIGN_PARAGRAPH.RIGHT if align[c_index] == "r" else WD_ALIGN_PARAGRAPH.LEFT
            )
            for run in paragraph.runs:
                run.font.size = Pt(table.font_pt)
    if table.merge_first_column:
        _merge_down(grid, all_rows)
    header_props = grid.rows[0]._tr.get_or_add_trPr()
    repeat = OxmlElement("w:tblHeader")
    repeat.set(qn("w:val"), "true")
    header_props.append(repeat)
    anchor._p.addprevious(grid._tbl)

    if table.note:
        note = new_before(anchor)
        add_runs(note, table.note)
        _single(note)
        note.alignment = WD_ALIGN_PARAGRAPH.LEFT
        note.paragraph_format.space_before = Pt(3)
        note.paragraph_format.first_line_indent = Cm(0)
        for run in note.runs:
            run.font.size = Pt(table.font_pt)


def _merge_down(grid: DocxTable, values: Sequence[Sequence[str]]) -> None:
    """İlk sütunda dolu hücreyi altındaki boş hücrelerle birleştirir (başlık satırı hariç)."""
    row = 1
    while row < len(values):
        end = row
        while end + 1 < len(values) and not values[end + 1][0]:
            end += 1
        if values[row][0] and end > row:
            merged = grid.cell(row, 0).merge(grid.cell(end, 0))
            for extra in merged.paragraphs[1:]:
                if not extra.text.strip():
                    extra._p.getparent().remove(extra._p)
            merged.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
        row = end + 1


def insert_figure(anchor: Paragraph, figure: Figure) -> None:
    """``anchor``'dan önce resim ve başlığı; ikisi aynı sayfada kalır."""
    # Resim paragrafı "Figure" stilini almaz: o stil şekil listesine (TOC \t "Figure;1") girer ve
    # listede boş bir satır bırakır. Görünüşü aynı: Normal + ortalı.
    picture = new_before(anchor)
    picture.alignment = WD_ALIGN_PARAGRAPH.CENTER
    picture.add_run().add_picture(str(figure.path), width=Cm(figure.width_cm))
    picture.paragraph_format.keep_with_next = True
    caption = new_before(anchor, "Figure")
    add_runs(caption, figure.caption)
    _single(caption)
    caption.paragraph_format.space_after = Cm(0.3)


def replace_paragraph(doc: Document, startswith: str, blocks: Sequence[Block]) -> None:
    """``startswith`` ile başlayan paragrafı (genellikle bir TODO) bloklarla değiştirir."""
    anchor = find(doc, startswith)
    after_table = False
    for block in blocks:
        if isinstance(block, Table):
            insert_table(doc, anchor, block)
            after_table = block.note is None
            continue
        if isinstance(block, Figure):
            insert_figure(anchor, block)
        else:
            paragraph = new_before(anchor)
            add_runs(paragraph, block)
            if after_table:
                paragraph.paragraph_format.space_before = Pt(8)
        after_table = False
    anchor._p.getparent().remove(anchor._p)
