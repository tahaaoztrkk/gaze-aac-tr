"""Dilbilgisi süzgeci ve derlem önerileri (ana uygulamaya özgü aday iyileştirme)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from gaze_aac.nlp.expander import ExpansionService
from gaze_aac.nlp.phrasebook import Phrasebook
from gaze_aac.nlp.plausibility import PlausibilityFilter, corpus_words
from gaze_aac.nlp.schemes import get_scheme
from gaze_aac.schemas.expansion import Candidate, ExpansionRequest


class _Scripted:
    name = "scripted"

    def __init__(self, *rounds: list[str]) -> None:
        self.rounds = rounds
        self.attempts: list[int] = []

    async def expand(self, request: ExpansionRequest) -> list[Candidate]:
        self.attempts.append(request.attempt)
        texts = self.rounds[request.attempt] if request.attempt < len(self.rounds) else []
        return [Candidate(text=t, score=-float(i)) for i, t in enumerate(texts)]


@pytest.fixture(scope="module")
def zemberek_filter() -> PlausibilityFilter:
    tagger = get_scheme("S4").tagger
    return PlausibilityFilter(tagger, known_words={"buzdolabında"})


class TestPlausibilityFilter:
    """Kullanıcı testinde görülen "s i" adayları üstünde (1 Aralık)."""

    def test_unknown_word_is_rejected(self, zemberek_filter: PlausibilityFilter) -> None:
        assert zemberek_filter.reason("Salyamımın ilacını.") == "tanınmayan kelime: salyamımın"

    def test_dangling_object_is_rejected(self, zemberek_filter: PlausibilityFilter) -> None:
        assert zemberek_filter.reason("Salyamın ilacını.") == "yüklemsiz cümle"

    @pytest.mark.parametrize("sentence", ["D a.", "d a", "H y s.", "D."])
    def test_echoed_abbreviation_is_rejected(
        self, zemberek_filter: PlausibilityFilter, sentence: str
    ) -> None:
        """Prova, 26 Aralık: "d a" için model kısaltmanın kendisini aday yazdı."""
        assert zemberek_filter.reason(sentence) == "yalnızca tek harf"

    @pytest.mark.parametrize(
        "sentence",
        [
            "O günler çok güzeldi.",
            "Hayır, o değil.",
            "Su istiyorum.",
            "Sesim iyileşiyor.",
            "Sıcak içecek.",
            "Bağışla beni.",
            "Bugün ayın kaçı?",
            "Buzdolabında ne var?",
        ],
    )
    def test_good_sentences_pass(self, zemberek_filter: PlausibilityFilter, sentence: str) -> None:
        assert zemberek_filter(sentence)

    def test_corpus_words(self, tmp_path: Path) -> None:
        path = tmp_path / "train.jsonl"
        path.write_text(json.dumps({"text": "Su istiyorum."}) + "\n", encoding="utf-8")
        assert corpus_words(path) == {"su", "istiyorum"}


class TestPhrasebook:
    def test_matching_sentences_short_first(self) -> None:
        book = Phrasebook(["Sütlaç istiyorum.", "Su istiyorum.", "Su içmek istiyorum."])
        assert book.lookup("s i", "S1", 5) == ["Su istiyorum.", "Sütlaç istiyorum."]
        assert book.lookup("s i", "S1", 1) == ["Su istiyorum."]
        assert book.lookup("s i", "S1", 0) == []
        assert len(book) == 3


class TestServiceExtras:
    async def test_echoed_abbreviation_passes_back_check_but_not_filter(
        self, zemberek_filter: PlausibilityFilter
    ) -> None:
        """Geri kontrol "D a." adayını geçirir; yalnızca uygulamadaki süzgeç gizler.

        Simülasyon ``ExpansionService``'i süzgeçsiz kurar, o yol değişmez.
        """
        request = ExpansionRequest(abbreviation="d a", top_k=2)
        bare = await ExpansionService(_Scripted(["D a.", "Dişim ağrıyor."])).expand(request)
        assert [c.valid for c in bare.candidates] == [True, True]
        filtered = await ExpansionService(
            _Scripted(["D a.", "Dişim ağrıyor."]), max_refills=0, plausibility=zemberek_filter
        ).expand(request)
        assert [(c.text, c.valid) for c in filtered.candidates] == [
            ("Dişim ağrıyor.", True),
            ("D a.", False),
        ]

    async def test_implausible_candidates_are_hidden_and_refilled(self) -> None:
        provider = _Scripted(["Salyamımın ilacını.", "Su istiyorum."], ["Sabun istiyorum."])
        service = ExpansionService(
            provider, plausibility=lambda text: not text.startswith("Salyamımın")
        )
        result = await service.expand(ExpansionRequest(abbreviation="s i", scheme="S1", top_k=2))
        valid = [c.text for c in result.candidates if c.valid]
        assert valid == ["Su istiyorum.", "Sabun istiyorum."]
        assert provider.attempts == [0, 1]

    async def test_phrasebook_sentences_come_first(self) -> None:
        provider = _Scripted(["Salyamı içemiyorum.", "Su istiyorum.", "Sabun istiyorum."])
        service = ExpansionService(
            provider, phrasebook=Phrasebook(["Su istiyorum."]), phrasebook_slots=2
        )
        result = await service.expand(ExpansionRequest(abbreviation="s i", scheme="S1", top_k=3))
        assert [c.text for c in result.candidates] == [
            "Su istiyorum.",
            "Salyamı içemiyorum.",
            "Sabun istiyorum.",
        ]

    async def test_phrasebook_is_sent_early_and_model_asked_for_the_rest(self) -> None:
        seen_top_k: list[int] = []

        class _Recording(_Scripted):
            async def expand(self, request: ExpansionRequest) -> list[Candidate]:
                seen_top_k.append(request.top_k)
                return await super().expand(request)

        partials: list[list[str]] = []

        async def on_partial(candidates: list[Candidate]) -> None:
            partials.append([c.text for c in candidates])

        provider = _Recording(["Sabun istiyorum.", "Sıcak içecek.", "Sus işte."])
        service = ExpansionService(
            provider, phrasebook=Phrasebook(["Su istiyorum."]), phrasebook_slots=2
        )
        result = await service.expand(
            ExpansionRequest(abbreviation="s i", scheme="S1", top_k=3), on_partial=on_partial
        )
        assert partials == [["Su istiyorum."]]
        assert seen_top_k == [2]
        assert [c.text for c in result.candidates] == [
            "Su istiyorum.",
            "Sabun istiyorum.",
            "Sıcak içecek.",
        ]

    async def test_full_phrasebook_skips_the_model(self) -> None:
        provider = _Scripted(["Sabun istiyorum."])
        service = ExpansionService(
            provider,
            phrasebook=Phrasebook(["Su istiyorum.", "Sütlaç istiyorum."]),
            phrasebook_slots=2,
        )
        result = await service.expand(ExpansionRequest(abbreviation="s i", scheme="S1", top_k=2))
        assert [c.text for c in result.candidates] == ["Su istiyorum.", "Sütlaç istiyorum."]
        assert provider.attempts == []
