from functools import lru_cache
from pathlib import Path
from typing import List, Optional, Union
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator


class Settings(BaseSettings):
    app_name: str = "Translate Platform API"
    app_version: str = "1.0.0"
    debug: bool = False
    app_host: str = "0.0.0.0"
    app_port: int = 8000

    cors_origins: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    rate_limit: str = "10000/minute"
    spacy_model: str = "en_core_web_sm"

    # WSD (Word Sense Disambiguation) 5-Method Configuration
    # Method weights (will be normalised to sum=1.0 at runtime)
    # M1: sentence embedding vs synonym-substituted sentence
    wsd_weight_sentence_embed: float = 40.0
    # M2: context window embedding vs synonym-substituted context
    wsd_weight_ctx_synonym: float = 30.0
    wsd_weight_lesk: float = 10.0                  # M3: WordNet Lesk overlap
    # M4: context window embedding vs sense definition
    wsd_weight_ctx_definition: float = 10.0
    # M5: generated example (same word count) similarity
    wsd_weight_generated_example: float = 10.0
    # M6 (Nâng cao): Translated sentence/context embedding similarity (cross-lingual)
    wsd_weight_translated_embed: float = 0.0
    wsd_context_window_size: int = 5
    wsd_top_k: int = 6
    wsd_max_synonyms: int = 5
    # Trust threshold: composite score >= threshold → trusted
    wsd_trust_threshold: float = 0.65

    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "translate_db"

    # AI Feature Toggles (Bật/tắt riêng từng tác vụ AI)
    ai_translate_enable: bool = True
    ai_verify_enable: bool = True
    ai_analysis_enable: bool = True
    ai_admin_enable: bool = True

    # Dedicated Gemini API Keys
    gemini_api_key_translate: str = ""    # 1 API cho việc dịch
    gemini_api_key_analysis: str = ""     # 1 API cho việc phân tích, xác thực
    gemini_api_key_admin: str = ""        # 1 API cho ADMIN
    gemini_api_key_backup: str = ""       # 1 API dự phòng
    gemini_api_key: str = ""              # API key mặc định
    gemini_model: str = "gemini-2.5-flash"
    ai_daily_limit: int = 500

    def get_gemini_key(self, purpose: str = "default") -> str:
        """
        Lấy API key phù hợp theo mục đích sử dụng với cơ chế fallback thông minh:
        - translate: gemini_api_key_translate -> gemini_api_key_backup -> gemini_api_key
        - analysis / verify: gemini_api_key_analysis -> gemini_api_key_backup -> gemini_api_key
        - admin: gemini_api_key_admin -> gemini_api_key_backup -> gemini_api_key
        - backup / default: gemini_api_key_backup -> gemini_api_key
        """
        p = purpose.lower().strip()
        key = ""
        if p in ("translate", "translation"):
            key = self.gemini_api_key_translate
        elif p in ("analysis", "verify", "verification", "vocab"):
            key = self.gemini_api_key_analysis
        elif p in ("admin", "flashcard"):
            key = self.gemini_api_key_admin

        return key or self.gemini_api_key_backup or self.gemini_api_key

    envit5_enable: bool = True
    envit5_model_name: str = "VietAI/envit5-translation"
    envit5_max_length: int = 512

    translation_cache_ttl_days: int = 30

    # Supabase
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_key: str = ""
    admin_emails: List[str] = []

    # Google OAuth
    WEB_CLIENT_ID: str = ""

    # Cookie settings
    cookie_secure: bool = True
    cookie_samesite: str = "lax"
    cookie_max_age: int = 2592000  # 30 days
    cookie_domain: Optional[str] = None

    model_config = SettingsConfigDict(
        env_file=(str(Path(__file__).resolve().parent.parent /
                  ".env"), ".env", "backend/.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",") if i.strip()]
        elif isinstance(v, (list, str)):
            return v
        return ["*"]


@lru_cache()
def get_settings() -> Settings:
    return Settings()
