from pydantic_settings import BaseSettings, SettingsConfigDict
from functools import lru_cache

class Settings(BaseSettings):
    app_name: str = "Watcher"
    environment: str = "development"
    secret_key: str = "CHANGE_ME_TO_A_LONG_RANDOM_SECRET"
    access_token_expire_minutes: int = 60
    database_url: str = "postgresql+psycopg://USER:PASSWORD@HOST/DB?sslmode=require"
    redis_url: str = "redis://localhost:6379/0"
    cors_origins_raw: str = "http://localhost:3000,http://localhost:5173"
    check_worker_enabled: bool = False
    check_interval_seconds: int = 30
    email_provider_api_key: str | None = None
    alert_from_email: str | None = None

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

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
