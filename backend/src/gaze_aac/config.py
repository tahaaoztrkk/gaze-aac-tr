"""Uygulama yapılandırması.

Tüm ayarlar ortam değişkeninden okunur; kodun içine sabit değer yazılmaz.
Yerel geliştirmede ``.env`` dosyası kullanılır (``.env.example`` kopyalanarak).
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

GazeSource = Literal["mouse", "webcam"]
HfDecoding = Literal["beam_sample", "beam", "sample", "greedy"]
ExpanderProvider = Literal["mock", "ngram", "hf_local", "llamacpp", "openai_compatible"]

_BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_BACKEND_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Göz Takibiyle Türkçe İletişim"
    debug: bool = True
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    # Bakış hattı
    gaze_source: GazeSource = "mouse"
    smoothing_window: int = Field(default=5, ge=1, le=30)

    # Dwell
    dwell_ms: int = Field(default=700, ge=200, le=3000)
    dwell_cancel_ms: int = Field(
        default=150,
        ge=0,
        description="Bakış hedeften ayrıldıktan sonra ilerlemenin korunduğu süre",
    )

    # Kalibrasyon
    calibration_points: int = Field(default=9, ge=4, le=25)
    calibration_hold_ms: int = 1200
    calibration_discard_ms: int = 300
    screen_distance_cm: float = Field(
        default=45.0, description="Göz–ekran mesafesi; dereceye çevirmede kullanılır"
    )
    screen_width_cm: float | None = Field(
        default=None,
        gt=0,
        description="Ekranın cetvelle ölçülen fiziksel genişliği. Yazılırsa arayüz ekran "
        "boyutunu sormaz, bunu kullanır (deney bilgisayarı). Boşsa kullanıcı tarayıcıda seçer.",
    )
    screen_width_fallback_cm: float = Field(
        default=34.5,
        gt=0,
        description="SCREEN_WIDTH_CM yoksa sunucu tarafı değerlendirmede (GazeMapper) kullanılır",
    )

    # Genişletici
    expander_provider: ExpanderProvider = "mock"
    expander_top_k: int = Field(default=5, ge=1, le=10)
    expander_max_refills: int = Field(
        default=1,
        ge=0,
        le=3,
        description="Geri kontrolden sonra top_k'dan az geçerli aday kalırsa en fazla kaç ek istek",
    )
    expander_timeout_s: float = 2.0
    # Ana uygulama: Türkçe olarak bozuk adayları (tanınmayan kelime, yüklemsiz
    # cümle) gizle. Simülasyon bunu kullanmaz.
    expander_grammar_filter: bool = True
    # Ana uygulama: eğitim derleminde kısaltması birebir uyan en fazla bu kadar
    # cümle adayların başına konur. 0: kapalı. Simülasyon bunu kullanmaz.
    expander_phrasebook_slots: int = Field(default=2, ge=0, le=10)

    hf_model_id: str = "ytu-ce-cosmos/Turkish-Gemma-9b-v0.1"
    hf_load_in_4bit: bool = True
    hf_adapter_path: str = ""
    # Üretim ayarları; gecikmeyi en çok bunlar belirler. Aday cümleler kısa
    # olduğu için 24 belirteç yeter; model satır sonunda da durur.
    hf_max_new_tokens: int = Field(default=24, ge=4, le=128)
    hf_decoding: HfDecoding = "beam_sample"
    hf_num_beams: int = Field(default=0, ge=0, le=16, description="0: aday sayısı kadar (en az 4)")

    # llamacpp: ince ayarlı GGUF modeli çalıştıran llama-server adresi
    llamacpp_url: str = "http://127.0.0.1:8080"
    # llama-server'da yüklü olması beklenen GGUF dosyasının adı. Açılışta
    # sunucuya sorulur, farklıysa günlüğe uyarı düşer. Boş bırakılırsa denetlenmez.
    # Eski sürüm: turkish-gemma-aac-Q4_K_M.gguf
    llamacpp_model: str = "turkish-gemma-aac-v2-Q4_K_M.gguf"
    llamacpp_max_tokens: int = Field(default=24, ge=4, le=128)
    llamacpp_temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    # top_k'ya ek kaç aday üretilip model olasılığıyla elenecek. 0: eleme yok.
    llamacpp_extra_samples: int = Field(default=3, ge=0, le=10)
    # llama-server --parallel ile aynı olmalı. İstek sayısı bunu aşmaz: aşan
    # istekler ikinci tura kalır ve gecikme neredeyse ikiye katlanır. 0: sınır yok.
    llamacpp_parallel: int = Field(default=5, ge=0, le=16)
    # Ortalama log olasılığı bunun altındaki adaylar gösterilmez. Boş: eşik yok.
    llamacpp_min_mean_logprob: float | None = None

    @field_validator("llamacpp_min_mean_logprob", mode="before")
    @classmethod
    def _empty_is_none(cls, value: object) -> object:
        """``.env``'de boş bırakılan eşik "eşik yok" demektir."""
        return None if value == "" else value

    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = ""

    data_dir: Path = _BACKEND_ROOT.parent / "data"

    @property
    def source_corpus_path(self) -> Path:
        """Elle derlenen ham cümleler. Repoda tutulur, ekip PR ile genişletir."""
        return self.data_dir / "corpus" / "aac_sentences.jsonl"

    @property
    def corpus_path(self) -> Path:
        return self.data_dir / "processed" / "aac_corpus.jsonl"

    @property
    def train_path(self) -> Path:
        return self.data_dir / "processed" / "train.jsonl"

    @property
    def val_path(self) -> Path:
        return self.data_dir / "processed" / "val.jsonl"

    @property
    def test_path(self) -> Path:
        """Ön kayıt kilidine (`onkayit-v1`) kadar kapalı; yalnızca sızıntı denetiminde okunur."""
        return self.data_dir / "processed" / "test.jsonl"

    @property
    def pairs_path(self) -> Path:
        return self.data_dir / "processed" / "training_pairs.jsonl"

    @property
    def study_sentences_path(self) -> Path:
        """Kullanıcı testi cümleleri. Repoda tutulur, derleme girmez."""
        return self.data_dir / "study" / "sentences.json"

    @property
    def sessions_dir(self) -> Path:
        """Deney kayıtları. Kişisel veri: deney bilgisayarında kalır, repoya girmez."""
        return self.data_dir / "sessions"

    @property
    def adapter_dir(self) -> Path:
        """İnce ayar çıktısının varsayılan yeri. ``models/`` repoya girmez."""
        return self.data_dir.parent / "models" / "turkish-gemma-qlora"


@lru_cache
def get_settings() -> Settings:
    """Tek örnek ayar nesnesi. FastAPI bağımlılığı olarak da kullanılır."""
    return Settings()
