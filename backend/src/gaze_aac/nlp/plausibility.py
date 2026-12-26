"""Kısaltmaya uyan ama Türkçe olarak bozuk adayları ayıklar.

Geri kontrol yalnızca baş harflere bakar; dil modeli harflere uyan her şeyi
üretebilir. Kullanıcı testinde "s i" için "Salyamımın ilacını." gibi adaylar
göründü: ilk kelime Türkçede yok (çift iyelik), cümlenin yüklemi yok. Bu
modül üç kaba ama güvenli kural uygular:

1. **Tanınmayan kelime.** Zemberek'in çözümleyemediği ve eğitim derleminde de
   geçmeyen kelime içeren aday atılır. Derlemdeki kelimeler serbesttir:
   Zemberek "buzdolabı", "blender" gibi gerçek kelimeleri de tanımıyor.
2. **Yalnızca tek harf.** Model bazen kısaltmanın kendisini geri yazar ("d a"
   için "D a."). Geri kontrol açık yazılmış kelimeyi kabul ettiği için bu aday
   geçer, Zemberek de tek harfi kısaltma sayar. Bütün kelimeleri tek harfli aday
   atılır. Tek harfli kelime ("O günler…", "Hayır, o değil.") başka kelimelerle
   birlikte geçtiği sürece serbesttir (26 Aralık, prova).
3. **Yüklemsiz cümle.** Son kelime belirtme (-ı) ya da tamlayan (-ın) hali
   almış bir *isimse* cümle yarım kalmıştır ("... ilacını."). Zamirler
   ("Bağışla beni.") ve sıfat kökenliler ("ayın kaçı?") muaftır.

Derlemin 3.207 cümlesinde bu kurallar hiçbir cümleyi atmıyor (derlem
kelimeleri serbest olduğu için 1. kural, derlemde bütün kelimeleri tek harfli
cümle olmadığı için 2. kural, muafiyetlerle 3. kural).

"Salyamı içemiyorum." gibi dilbilgisi doğru ama anlamca garip adayları bu
modül yakalamaz; onlar için model olasılığı eşiği
(``LLAMACPP_MIN_MEAN_LOGPROB``) ve derlem önerileri vardır.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from .schemes import tokenize

# Son kelimede bu hal ekleri, isim kökünde, cümleyi yarım bırakır.
_DANGLING_CASES = frozenset({"Acc", "Gen"})


class PlausibilityFilter:
    """Adayın Türkçe olarak kabul edilebilir olup olmadığına karar verir."""

    def __init__(self, analyzer: Any, known_words: Iterable[str] = ()) -> None:
        """
        Args:
            analyzer: ``analyze_words(words) -> list | None`` sunan çözümleyici
                (``morphology.ZemberekTagger``).
            known_words: Zemberek tanımasa da geçerli sayılacak kelimeler
                (küçük harf, ``schemes.tokenize`` çıktısı).
        """
        self._analyzer = analyzer
        self._known = frozenset(known_words)

    def reason(self, sentence: str) -> str | None:
        """Aday atılacaksa nedeni, kabul edilebilirse None."""
        words = tokenize(sentence)
        if not words:
            return "boş aday"
        if all(len(word) == 1 for word in words):
            return "yalnızca tek harf"
        analyses = self._analyzer.analyze_words(words)
        if analyses is None:
            # Zemberek kelimeleri farklı böldü; karar verilemez, aday kalır.
            return None
        for word, analysis in zip(words, analyses, strict=True):
            if analysis.is_unknown() and word not in self._known:
                return f"tanınmayan kelime: {word}"
        last = analyses[-1]
        if not last.is_unknown():
            pos = getattr(getattr(last.item, "primary_pos", None), "short_form", "")
            morphemes = [data.morpheme.id_ for data in last.morpheme_data_list]
            if pos == "Noun" and morphemes and morphemes[-1] in _DANGLING_CASES:
                return "yüklemsiz cümle"
        return None

    def __call__(self, sentence: str) -> bool:
        return self.reason(sentence) is None


def corpus_words(path: Path) -> set[str]:
    """Derlem dosyasındaki (``text`` alanı) bütün kelimeler."""
    words: set[str] = set()
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                words.update(tokenize(str(json.loads(line)["text"])))
    return words
