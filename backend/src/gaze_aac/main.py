"""FastAPI uygulaması.

Çalıştırmak için:

    uvicorn gaze_aac.main:app --reload

Uygulama açılışında genişletici sağlayıcı bir kez kurulur ve
``app.state.expansion`` üstünde paylaşılır; model yükleme pahalı olduğundan
istek başına kurulmaz.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .api.routes import expansion as expansion_routes
from .api.routes import health as health_routes
from .api.ws import router as ws_router
from .config import Settings, get_settings
from .nlp.expander import ExpansionService, build_provider
from .nlp.phrasebook import Phrasebook
from .nlp.plausibility import PlausibilityFilter, corpus_words
from .nlp.schemes import get_scheme, warm_up_schemes
from .utils.logging import get_logger, setup_logging

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Açılış ve kapanışta bir kez çalışır."""
    settings = get_settings()
    setup_logging(settings.debug)

    provider = build_provider(settings.expander_provider, settings)
    # S4 geri kontrolü Zemberek'i kullanır; yüklemesi ilk isteğe kalmasın.
    warm_up_schemes()
    app.state.expansion = ExpansionService(
        provider,
        max_refills=settings.expander_max_refills,
        **expansion_extras(settings),
    )
    check_model = getattr(provider, "check_model", None)
    if callable(check_model):
        # Hangi ince ayar sürümünün yüklü olduğu açılışta görünsün (llamacpp).
        message = await asyncio.to_thread(check_model)
        (logger.warning if message.startswith("UYARI") else logger.info)("%s", message)

    logger.info(
        "Hazır | bakış kaynağı=%s | genişletici=%s | dwell=%d ms | ekran=%s",
        settings.gaze_source,
        settings.expander_provider,
        settings.dwell_ms,
        f"{settings.screen_width_cm:g} cm (env)"
        if settings.screen_width_cm is not None
        else "tarayıcıda sorulur",
    )
    yield
    logger.info("Kapanıyor")


def expansion_extras(settings: Settings) -> dict[str, Any]:
    """Ana uygulamaya özgü aday iyileştirmeleri: dilbilgisi süzgeci, derlem önerileri.

    İkisi de eğitim kümesini (``train.jsonl``) okur; test ve doğrulama
    cümleleri uygulamaya sızmasın. Dosya yoksa ikisi de kapalı kalır.
    """
    extras: dict[str, Any] = {}
    wanted = settings.expander_grammar_filter or settings.expander_phrasebook_slots > 0
    if not wanted:
        return extras
    if not settings.train_path.exists():
        logger.warning(
            "UYARI: %s yok; dilbilgisi süzgeci ve derlem önerileri kapalı. "
            "Önce: python -m gaze_aac.data.build_corpus",
            settings.train_path,
        )
        return extras
    if settings.expander_grammar_filter:
        tagger = getattr(get_scheme("S4"), "tagger", None)
        if tagger is not None and hasattr(tagger, "analyze_words"):
            extras["plausibility"] = PlausibilityFilter(tagger, corpus_words(settings.train_path))
    if settings.expander_phrasebook_slots > 0:
        # S4 önbelleği arka planda doldurulmaz: Zemberek GIL'i tutar ve açılıştan
        # sonraki yarım dakika bakış akışını ve genişletmeyi yavaşlatıyordu.
        extras["phrasebook"] = Phrasebook.from_file(settings.train_path)
        extras["phrasebook_slots"] = settings.expander_phrasebook_slots
    logger.info(
        "Aday iyileştirme | dilbilgisi süzgeci=%s | derlem önerisi=%d",
        "açık" if "plausibility" in extras else "kapalı",
        extras.get("phrasebook_slots", 0),
    )
    return extras


def create_app() -> FastAPI:
    """Uygulama fabrikası. Testler kendi örneğini bununla kurar."""
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=__version__,
        description=(
            "Göz takibiyle Türkçe iletişim sistemi. Kısaltılmış girdiyi "
            "bağlam duyarlı dil modeliyle tam cümleye genişletir."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_routes.router)
    app.include_router(expansion_routes.router)
    app.include_router(ws_router)

    return app


app = create_app()
