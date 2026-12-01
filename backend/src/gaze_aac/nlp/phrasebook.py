"""Derlemdeki hazır cümlelerden kısaltmaya uyanlar.

Derlem, AAC kullanıcısının sık ihtiyaçları için elle yazılmış cümlelerden
oluşur. Kullanıcı "s i" girdiğinde "Su istiyorum." derlemde hazırken bunu
modelin örneklemesine bırakmak gereksiz: model aynı harflerle "Salyamı
içemiyorum." da üretebilir. Bu yüzden ana uygulama, eğitim kümesinde
kısaltması birebir uyan cümleleri adayların başına koyar
(``EXPANDER_PHRASEBOOK_SLOTS`` kadar).

Simülasyon bunu kullanmaz: değerlendirme cümleleri eğitim kümesinde
olmadığı için ölçülen şey modelin kendisi kalır. Kullanıcı testindeki
deney cümleleri de derlemde yoktur; orada ayar 0 yapılabilir.
"""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

from .schemes import get_scheme, normalize_abbreviation, tokenize


class Phrasebook:
    """Kelime sayısına göre dizinlenmiş hazır cümleler."""

    def __init__(self, sentences: list[str]) -> None:
        self._by_length: dict[int, list[str]] = defaultdict(list)
        seen: set[str] = set()
        for sentence in sentences:
            text = sentence.strip()
            if text and text not in seen:
                seen.add(text)
                self._by_length[len(tokenize(text))].append(text)
        # Kısa cümle önce: "Su istiyorum." "Sütlaç istiyorum."dan daha genel bir istek.
        for group in self._by_length.values():
            group.sort(key=len)

    @classmethod
    def from_file(cls, path: Path) -> Phrasebook:
        """``text`` alanı olan JSONL dosyasından (``train.jsonl``)."""
        with path.open(encoding="utf-8") as handle:
            texts = [str(json.loads(line)["text"]) for line in handle if line.strip()]
        return cls(texts)

    def __len__(self) -> int:
        return sum(len(group) for group in self._by_length.values())

    def lookup(self, abbreviation: str, scheme: str, limit: int) -> list[str]:
        """Kısaltmaya birebir uyan en fazla ``limit`` cümle, kısa olan önce."""
        if limit <= 0:
            return []
        pieces = normalize_abbreviation(abbreviation).split()
        matcher = get_scheme(scheme)
        found: list[str] = []
        for sentence in self._by_length.get(len(pieces), []):
            if matcher.matches(sentence, abbreviation):
                found.append(sentence)
                if len(found) == limit:
                    break
        return found

    def warm_up(self, scheme: str = "S4") -> None:
        """Şemanın kısaltmalarını önceden hesaplar.

        S4 her cümleyi Zemberek'le çözümler; önbellek boşken ilk arama
        saniyeler sürer. Açılışta arka planda çağrılır.
        """
        matcher = get_scheme(scheme)
        for group in self._by_length.values():
            for sentence in group:
                matcher.abbreviate(sentence)
