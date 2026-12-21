"""Çift giriş denetimi: aynı kâğıt formun iki kişi tarafından ayrı ayrı girilmiş
iki CSV kopyasını hücre hücre karşılaştırır (oturum yönergesi; anket ve
kalibrasyon not formu).

Kullanım (backend klasöründen)::

    python -m gaze_aac.evaluation.double_entry anket_polat.csv anket_taha.csv --key katilimci
    python -m gaze_aac.evaluation.double_entry kal_polat.csv kal_taha.csv \\
        --key katilimci,kalibrasyon,deneme

Fark yoksa 0, varsa 1 ile çıkar ve farklı hücreleri listeler. Farklar kâğıt
forma bakılarak düzeltilir; analiz yalnızca farksız kopyayla çalıştırılır.
"""

from __future__ import annotations

import argparse
import csv
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Mismatch:
    """İki kopya arasındaki bir fark. ``column`` boşsa satırın kendisi eksiktir."""

    key: tuple[str, ...]
    column: str
    first: str
    second: str


def _normalize(value: str | None) -> str:
    """Boşluk, büyük/küçük harf ve ondalık virgül farkını yok sayar."""
    text = (value or "").strip().replace(",", ".")
    return text.lower()


def _read(
    path: Path, key: Sequence[str]
) -> tuple[list[str], dict[tuple[str, ...], dict[str, str]]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        columns = list(reader.fieldnames or [])
        missing = [name for name in key if name not in columns]
        if missing:
            raise ValueError(f"{path}: anahtar sütunu yok: {', '.join(missing)}")
        rows: dict[tuple[str, ...], dict[str, str]] = {}
        for row in reader:
            row_key = tuple(_normalize(row.get(name)) for name in key)
            if not any(row_key):
                continue
            if row_key in rows:
                raise ValueError(f"{path}: aynı anahtar iki kez: {row_key}")
            rows[row_key] = {name: row.get(name) or "" for name in columns}
    return columns, rows


def compare(first: Path, second: Path, key: Sequence[str]) -> list[Mismatch]:
    """İki kopyayı karşılaştırır; sütun adları da aynı olmalıdır."""
    columns_a, rows_a = _read(first, key)
    columns_b, rows_b = _read(second, key)
    if columns_a != columns_b:
        raise ValueError(f"Sütunlar farklı: {columns_a} / {columns_b}")
    mismatches: list[Mismatch] = []
    for row_key in sorted(set(rows_a) | set(rows_b)):
        a, b = rows_a.get(row_key), rows_b.get(row_key)
        if a is None or b is None:
            mismatches.append(Mismatch(row_key, "", "var" if a else "yok", "var" if b else "yok"))
            continue
        for column in columns_a:
            if _normalize(a[column]) != _normalize(b[column]):
                mismatches.append(Mismatch(row_key, column, a[column], b[column]))
    return mismatches


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("first", type=Path)
    parser.add_argument("second", type=Path)
    parser.add_argument("--key", default="katilimci", help="virgülle ayrılmış anahtar sütunları")
    args = parser.parse_args(argv)
    key = [name.strip() for name in args.key.split(",") if name.strip()]
    mismatches = compare(args.first, args.second, key)
    if not mismatches:
        print("Fark yok: iki giriş aynı.")
        return
    for item in mismatches:
        where = "/".join(item.key)
        if item.column:
            print(f"{where} · {item.column}: {item.first!r} ≠ {item.second!r}")
        else:
            print(f"{where}: satır birinde {item.first}, diğerinde {item.second}")
    print(f"{len(mismatches)} fark. Kâğıt forma bakıp düzeltin.", file=sys.stderr)
    raise SystemExit(1)


if __name__ == "__main__":
    main()
