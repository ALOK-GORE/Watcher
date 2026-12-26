from functools import lru_cache
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_SECRET_KEY = "CHANGE_ME_TO_A_LONG_RANDOM_SECRET"

class Settings(BaseSettings):
    app_name: str = "Watcher"
    environment: str = "development"
    secret_key: str = DEFAULT_SECRET_KEY
    access_token_expire_minutes: int = 60
    database_url: str = "postgresql+psycopg://USER:PASSWORD@HOST/DB?sslmode=require"
    cors_origins_raw: str = "http://localhost:3000,http://localhost:5173"
    check_interval_seconds: int = 30

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @model_validator(mode="after")
    def validate_production_secret(self) -> "Settings":
        if self.environment.strip().lower() == "production":
            key = self.secret_key.strip()
            if not key or key == DEFAULT_SECRET_KEY or len(key) < 32:
                raise ValueError(
                    "SECRET_KEY must be set to a non-default value of at least 32 characters in production"
                )
        return self

    @property
    def cors_origins(self) -> list[str]:
        origins: list[str] = []
        for origin in self.cors_origins_raw.split(","):
            cleaned = origin.strip().strip('"').strip("'").rstrip("/")
            if cleaned:
                origins.append(cleaned)
        return origins

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url.strip().strip('"').strip("'")
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        return url

@lru_cache
def get_settings():
    return Settings()

settings = get_settings()
