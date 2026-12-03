"""llama.cpp sunucusu (``llama-server``) üstünden genişletme.

Demo bilgisayarında ince ayarlı model GGUF dosyası olarak llama.cpp ile
çalışır: HuggingFace + bitsandbytes'tan belirgin hızlıdır ve Windows'ta kurulum
gerektirmez. Model Colab'da birleştirilip GGUF'a çevrilir (defterdeki
"GGUF dışa aktarma" bölümü).

Model düz istemle eğitildi; sohbet şablonu kullanılmaz. Bu yüzden
``/chat/completions`` değil, istemi olduğu gibi tamamlayan ``/completion``
uç noktası çağrılır ve istem ``hf_local`` ile birebir aynıdır.

Aday başına bir istek gider ve istekler aynı anda yollanır. Sunucu
``--parallel`` ile birden fazla yuvayla başlatılırsa bunları tek toplu işte
üretir; beş adayın süresi tek adayın süresine yakın olur. İlk aday açgözlü
(sıcaklık 0) üretilir, gerisi örneklemeyle; tekrar eden adaylar atılır.
Ek isteklerde (``attempt`` > 0) açgözlü aday yeniden üretilmez, bütün adaylar
yeni tohumlarla örneklenir.

Örnekleme kısaltmaya uyan ama anlamsız cümleler de üretir ("s i" için
"Salyamı içemiyorum."). Bu yüzden ``top_k``'dan ``extra_samples`` kadar fazla
aday istenir ve her aday modelin kendi olasılığıyla puanlanır: sunucu
``n_probs`` ile seçilen belirteçlerin log olasılığını döner, puan bunların
ortalamasıdır (uzunluğa göre normalize). Sıralama bu puana göre yapılır,
``ExpansionService`` en iyi ``top_k`` adayı tutar. ``min_mean_logprob``
verilirse bu eşiğin altındaki adaylar hiç gösterilmez. Sunucu olasılık
dönmezse eski davranışa (üretim sırası) düşülür.

Hangi GGUF dosyasının yüklü olduğunu llama-server belirler (``-m``); backend
yalnızca adrese istek atar. Yanlış sürümle deney yapılmasın diye
``LLAMACPP_MODEL`` ayarı beklenen dosya adını taşır ve açılışta
``check_model`` sunucunun ``/props`` yanıtıyla karşılaştırır.
"""

from __future__ import annotations

import asyncio
import math
from pathlib import PureWindowsPath
from typing import Any

from ...schemas.expansion import Candidate, ExpansionRequest
from ...utils.logging import get_logger
from ..prompts import build_prompt

logger = get_logger(__name__)


class LlamaCppProvider:
    """``llama-server`` ile aday cümle üretir."""

    name = "llamacpp"

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:8080",
        max_tokens: int = 24,
        temperature: float = 0.7,
        timeout_s: float = 30.0,
        transport: Any = None,
        expected_model: str = "",
        extra_samples: int = 0,
        min_mean_logprob: float | None = None,
        parallel: int = 0,
    ) -> None:
        if not base_url:
            raise ValueError("LLAMACPP_URL ayarlanmalı, örn. http://127.0.0.1:8080")
        self.base_url = base_url.rstrip("/")
        self.max_tokens = max_tokens
        self.temperature = temperature
        self.timeout_s = timeout_s
        # Testler sahte bir httpx taşıyıcısı verir; gerçekte None.
        self._transport = transport
        self.model_id: str | None = None
        self.expected_model = expected_model.strip()
        if extra_samples < 0:
            raise ValueError("extra_samples negatif olamaz")
        self.extra_samples = extra_samples
        # llama-server'ın yuva sayısı (--parallel). Daha fazla istek ikinci tura
        # kalır ve süre neredeyse ikiye katlanır; fazladan örnekler bu sınıra kırpılır.
        self.parallel = parallel
        self.min_mean_logprob = min_mean_logprob
        self._warned_no_scores = False

    def payload(self, prompt: str, index: int, attempt: int = 0, top_k: int = 1) -> dict[str, Any]:
        """Tek aday için istek gövdesi.

        İlk istekte ``index`` 0 açgözlü üretimdir. Tohum her istek ve aday
        için farklıdır: aynı tohum aynı cümleyi verir, ek istek boşa gider.
        """
        greedy = attempt == 0 and index == 0
        per_attempt = self.request_count(top_k)
        return {
            "prompt": prompt,
            "n_predict": self.max_tokens,
            "temperature": 0.0 if greedy else self.temperature,
            "top_p": 0.9,
            "seed": attempt * per_attempt + index,
            # Aday tek satırdır.
            "stop": ["\n"],
            # Aynı istemin önbelleğe alınmış hali sonraki adaylarda kullanılır.
            "cache_prompt": True,
            # Seçilen belirteçlerin olasılığı (puanlama için).
            "n_probs": 1,
        }

    async def expand(self, request: ExpansionRequest) -> list[Candidate]:
        import httpx

        prompt = build_prompt(request.abbreviation, scheme=request.scheme, context=request.context)
        async with httpx.AsyncClient(timeout=self.timeout_s, transport=self._transport) as client:
            responses = await asyncio.gather(
                *(
                    client.post(
                        f"{self.base_url}/completion",
                        json=self.payload(prompt, index, request.attempt, request.top_k),
                    )
                    for index in range(self.request_count(request.top_k))
                )
            )
        texts: list[str] = []
        scores: list[float | None] = []
        for response in responses:
            response.raise_for_status()
            body = response.json()
            if self.model_id is None:
                model = body.get("model") or body.get("generation_settings", {}).get("model")
                self.model_id = str(model) if model else None
            texts.append(str(body.get("content", "")))
            scores.append(mean_logprob(body))
        if any(score is None for score in scores) and not self._warned_no_scores:
            # Sessizce eski sıralamaya düşmek, elemenin çalıştığını sandırır.
            self._warned_no_scores = True
            logger.warning(
                "UYARI: llama-server belirteç olasılığı dönmedi (completion_probabilities). "
                "Adaylar puanlanamıyor, üretim sırasıyla gösteriliyor; eleme ve eşik devre dışı."
            )
        return candidates_from_texts(texts, scores, self.min_mean_logprob)

    def warm_up(self) -> None:
        """Sunucuya ulaşılabildiğini ölçümden önce denetler."""
        import httpx

        try:
            httpx.get(f"{self.base_url}/health", timeout=5.0).raise_for_status()
        except httpx.HTTPError as exc:
            raise RuntimeError(
                f"llama.cpp sunucusuna ulaşılamadı: {self.base_url}. "
                "llama-server çalışıyor mu? (docs/setup.md, 'Demo bilgisayarı')"
            ) from exc

    def request_count(self, top_k: int) -> int:
        """Bir denemede gönderilecek istek sayısı: ``top_k`` + fazladan, yuva sınırında."""
        wanted = top_k + self.extra_samples
        if self.parallel > 0:
            wanted = min(wanted, max(top_k, self.parallel))
        return wanted

    def loaded_model(self) -> str | None:
        """Sunucunun yüklediği GGUF dosyasının adı; öğrenilemezse None."""
        import httpx

        try:
            with httpx.Client(timeout=5.0, transport=self._transport) as client:
                response = client.get(f"{self.base_url}/props")
                response.raise_for_status()
                body = response.json()
        except (httpx.HTTPError, ValueError):
            return None
        path = body.get("model_path") if isinstance(body, dict) else None
        return model_file_name(str(path)) if path else None

    def check_model(self) -> str:
        """Yüklü modeli beklenenle karşılaştırır, sonucu tek satırla döner.

        Hata fırlatmaz: llama-server backend'den sonra da açılabilir.
        """
        loaded = self.loaded_model()
        if loaded is None:
            return (
                f"UYARI: llama-server'a ({self.base_url}) sorulamadı; yüklü model denetlenemedi. "
                f"Beklenen: {self.expected_model or '(belirtilmedi)'}"
            )
        if self.expected_model and loaded != model_file_name(self.expected_model):
            return (
                f"UYARI: llama-server'da {loaded} yüklü, beklenen {self.expected_model}. "
                "Sunucuyu doğru dosyayla yeniden başlatın ya da LLAMACPP_MODEL'i düzeltin."
            )
        return f"llama-server modeli: {loaded}"


def model_file_name(path: str) -> str:
    """Windows ya da POSIX yolundan yalnızca dosya adını alır."""
    return PureWindowsPath(path).name


def mean_logprob(body: dict[str, Any]) -> float | None:
    """Tamamlamadaki belirteçlerin ortalama log olasılığı; yoksa None.

    llama-server'ın iki biçimi de okunur: yeni sürümler her belirteç için
    ``logprob`` verir, eskiler ``probs`` listesinde seçilen belirtecin
    olasılığını.
    """
    items = body.get("completion_probabilities")
    if not isinstance(items, list):
        return None
    values: list[float] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        if "logprob" in item:
            values.append(float(item["logprob"]))
            continue
        token = item.get("content")
        for option in item.get("probs") or []:
            if option.get("tok_str") == token and float(option.get("prob", 0)) > 0:
                values.append(math.log(float(option["prob"])))
                break
    if not values:
        return None
    return sum(values) / len(values)


def candidates_from_texts(
    texts: list[str],
    scores: list[float | None] | None = None,
    min_score: float | None = None,
) -> list[Candidate]:
    """Ham tamamlamaları puana göre sıralı, tekrarsız adaylara çevirir.

    Her adayın puanı varsa (ortalama log olasılık) sıralama ona göre yapılır
    ve ``min_score`` altındakiler atılır. Biri bile eksikse puanlar
    karşılaştırılamaz; üretim sırası puan olur (ilk, açgözlü aday en üstte).
    """
    ranked: list[float] | None = None
    if scores is not None and len(scores) == len(texts):
        present = [score for score in scores if score is not None]
        if len(present) == len(scores):
            ranked = present
    candidates: list[Candidate] = []
    seen: set[str] = set()
    for index, text in enumerate(texts):
        cleaned = text.strip().split("\n")[0].strip()
        if not cleaned or cleaned in seen:
            continue
        seen.add(cleaned)
        score = ranked[index] if ranked is not None else -float(index)
        if ranked is not None and min_score is not None and score < min_score:
            continue
        candidates.append(Candidate(text=cleaned, score=score))
    candidates.sort(key=lambda candidate: -candidate.score)
    return candidates
