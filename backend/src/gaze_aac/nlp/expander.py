"""Kısaltmayı cümleye genişleten sağlayıcı arayüzü.

Sağlayıcılar takılıp çıkarılabilir: geliştirmede ``mock``, taban çizgisi
ölçümünde ``ngram``, asıl sistemde ``hf_local``, üst sınır karşılaştırmasında
``openai_compatible``. Hepsi aynı protokolü uygular, bu yüzden simülasyon ve
API kodu hangisinin çalıştığını bilmek zorunda değildir.

Geri kontrol (back-check) burada, sağlayıcıdan bağımsız olarak uygulanır:
üretilen cümlenin kısaltması girdiyle eşleşmiyorsa aday geçersiz işaretlenir.
"""

from __future__ import annotations

import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Protocol, runtime_checkable

from ..schemas.expansion import Candidate, ExpansionRequest, ExpansionResult
from .phrasebook import Phrasebook
from .schemes import get_scheme


@runtime_checkable
class ExpansionProvider(Protocol):
    """Bir kısaltmaya karşılık aday cümleler üreten bileşen."""

    name: str

    async def expand(self, request: ExpansionRequest) -> list[Candidate]:
        """Aday cümleleri üretir. Sıralama güven puanına göre yapılır."""
        ...


def back_check(candidates: list[Candidate], request: ExpansionRequest) -> list[Candidate]:
    """Adayların kısaltmasını yeniden hesaplayıp girdiyle karşılaştırır.

    Eşleşmeyen aday atılmaz, ``valid=False`` işaretlenir: arayüz bunları
    göstermez ama değerlendirme sırasında modelin ne kadar saptığını ölçmek
    için kayıtta kalmaları gerekir.
    """
    scheme = get_scheme(request.scheme)
    return [
        candidate.model_copy(update={"valid": scheme.matches(candidate.text, request.abbreviation)})
        for candidate in candidates
    ]


class ExpansionService:
    """Sağlayıcıyı çağırır, geri kontrolü uygular, süreyi ölçer."""

    def __init__(
        self,
        provider: ExpansionProvider,
        max_refills: int = 1,
        plausibility: Callable[[str], bool] | None = None,
        phrasebook: Phrasebook | None = None,
        phrasebook_slots: int = 0,
    ) -> None:
        """
        Args:
            provider: Adayları üreten sağlayıcı.
            max_refills: Geri kontrolden sonra ``top_k``'dan az geçerli aday
                kalırsa sağlayıcıya en fazla kaç ek istek gideceği.
            plausibility: Verilirse geri kontrolden geçen ama Türkçe olarak
                bozuk adaylar (``plausibility.PlausibilityFilter``) geçersiz
                sayılır; arayüz göstermez, eksik kalırsa ek istek gider.
            phrasebook: Verilirse derlemde kısaltması birebir uyan cümleler
                adayların başına konur, en fazla ``phrasebook_slots`` tane.
                Simülasyon bunu vermez; ölçülen şey sağlayıcı kalır.
        """
        if max_refills < 0:
            raise ValueError("max_refills negatif olamaz")
        if phrasebook_slots < 0:
            raise ValueError("phrasebook_slots negatif olamaz")
        self._provider = provider
        self.max_refills = max_refills
        self._plausibility = plausibility
        self._phrasebook = phrasebook
        self.phrasebook_slots = phrasebook_slots

    @property
    def provider(self) -> ExpansionProvider:
        return self._provider

    @property
    def provider_name(self) -> str:
        return self._provider.name

    async def expand(
        self,
        request: ExpansionRequest,
        on_partial: Callable[[list[Candidate]], Awaitable[None]] | None = None,
    ) -> ExpansionResult:
        """Kısaltmayı genişletir ve doğrulanmış adayları döner.

        Arayüz geçersiz adayları gizler. Model beş adaydan üçünü kısaltmaya
        uymayan cümleler olarak üretirse kullanıcı iki seçenek görür; doğru
        cümle o turda hiç çıkmayabilir. Bu yüzden geçerli aday ``top_k``'dan
        azsa sağlayıcıdan ``attempt`` artırılarak ek aday istenir. Ek istek
        süreye eklenir, ölçülen gecikme bunu içerir.

        Derlem önerileri varsa model beklenmeden ``on_partial`` ile hemen
        bildirilir (arayüz onları anında gösterir) ve sağlayıcıdan yalnızca
        kalan yer kadar aday istenir: llama-server'da bir tur az istek, daha
        kısa süre demektir.
        """
        started = time.perf_counter()
        # (deneme sırası, aday): önceki denemenin adayı sonrakinin önünde kalır,
        # çünkü puanlar ayrı çağrılardan gelir ve karşılaştırılamaz.
        collected: list[tuple[int, Candidate]] = []
        seen: set[str] = set()
        pinned = self._pinned(request)
        seen.update(candidate.text for candidate in pinned)
        needed = request.top_k - len(pinned)
        if pinned and on_partial is not None:
            await on_partial(list(pinned))
        for attempt in range(self.max_refills + 1):
            if needed <= 0:
                break
            update: dict[str, int] = {"top_k": needed} if pinned else {}
            if attempt > 0:
                update["attempt"] = attempt
            current = request.model_copy(update=update) if update else request
            raw = await self._provider.expand(current)
            for candidate in back_check(raw, request):
                if candidate.text in seen:
                    continue
                seen.add(candidate.text)
                if (
                    candidate.valid
                    and self._plausibility
                    and not self._plausibility(candidate.text)
                ):
                    candidate = candidate.model_copy(update={"valid": False})
                collected.append((attempt, candidate))
            if sum(c.valid for _, c in collected) >= needed:
                break

        # Geçerli adaylar öne; kendi içlerinde önce deneme sırası, sonra puan.
        ordered = [
            candidate
            for _, candidate in sorted(
                collected, key=lambda item: (not item[1].valid, item[0], -item[1].score)
            )
        ]

        return ExpansionResult(
            candidates=(pinned + ordered)[: request.top_k],
            provider=self._provider.name,
            latency_ms=(time.perf_counter() - started) * 1000.0,
            model_id=getattr(self._provider, "model_id", None),
        )

    def _pinned(self, request: ExpansionRequest) -> list[Candidate]:
        """Derlemden gelen hazır adaylar; en üstte durur, geri kontrolden geçmiş sayılır."""
        if self._phrasebook is None or self.phrasebook_slots == 0:
            return []
        limit = min(self.phrasebook_slots, request.top_k)
        texts = self._phrasebook.lookup(request.abbreviation, request.scheme, limit)
        return [Candidate(text=text, score=0.0, valid=True) for text in texts]


def default_corpus_path(settings: object) -> Path | None:
    """Derlem tabanlı sağlayıcıların okuyacağı dosya.

    İşlenmiş derlem varsa o, yoksa repodaki ham derlem kullanılır; böylece
    ``build_corpus`` hiç çalıştırılmamış bir klonda da ``ngram`` aday üretir.
    """
    for name in ("corpus_path", "source_corpus_path"):
        path = getattr(settings, name, None)
        if isinstance(path, Path) and path.exists():
            return path
    return None


def build_provider(
    provider_name: str, settings: object, corpus_path: Path | None = None
) -> ExpansionProvider:
    """Ayarlara göre sağlayıcı örneği üretir.

    ``corpus_path`` yalnızca derlem tabanlı sağlayıcılar (mock, ngram) için
    anlamlıdır. Simülasyon buraya eğitim kümesini verir: değerlendirme
    cümlelerini gören bir n-gram modelinin sonucu ölçüm değil ezberdir.

    İçe aktarmalar işlev içinde yapılır: ``torch`` ve ``transformers`` ağır
    paketlerdir, ``mock`` sağlayıcıyla çalışan bir geliştiricinin bunları
    kurmuş olması gerekmez.

    Raises:
        ValueError: Bilinmeyen sağlayıcı adı.
    """
    if provider_name == "mock":
        from .providers.mock import MockProvider

        return MockProvider(corpus_path or default_corpus_path(settings))

    if provider_name == "ngram":
        from .providers.ngram import NGramProvider

        return NGramProvider(corpus_path or default_corpus_path(settings))

    if provider_name == "hf_local":
        from .providers.hf_local import HuggingFaceProvider

        return HuggingFaceProvider(
            model_id=getattr(settings, "hf_model_id", ""),
            load_in_4bit=getattr(settings, "hf_load_in_4bit", True),
            adapter_path=getattr(settings, "hf_adapter_path", "") or None,
            max_new_tokens=getattr(settings, "hf_max_new_tokens", 24),
            decoding=getattr(settings, "hf_decoding", "beam_sample"),
            num_beams=getattr(settings, "hf_num_beams", 0),
        )

    if provider_name == "llamacpp":
        from .providers.llamacpp import LlamaCppProvider

        return LlamaCppProvider(
            base_url=getattr(settings, "llamacpp_url", "http://127.0.0.1:8080"),
            max_tokens=getattr(settings, "llamacpp_max_tokens", 24),
            expected_model=getattr(settings, "llamacpp_model", ""),
            temperature=getattr(settings, "llamacpp_temperature", 0.7),
            extra_samples=getattr(settings, "llamacpp_extra_samples", 0),
            parallel=getattr(settings, "llamacpp_parallel", 0),
            min_mean_logprob=getattr(settings, "llamacpp_min_mean_logprob", None),
        )

    if provider_name == "openai_compatible":
        from .providers.openai_compatible import OpenAICompatibleProvider

        return OpenAICompatibleProvider(
            base_url=getattr(settings, "llm_base_url", ""),
            api_key=getattr(settings, "llm_api_key", ""),
            model=getattr(settings, "llm_model", ""),
        )

    raise ValueError(
        f"Bilinmeyen genişletici sağlayıcı: {provider_name!r}. "
        "Seçenekler: mock, ngram, hf_local, llamacpp, openai_compatible"
    )
