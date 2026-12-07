from datetime import datetime
from pydantic import BaseModel, Field, HttpUrl, ConfigDict, field_validator
from app.core.ssrf import validate_url_syntax_and_host

class MonitorCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    url: HttpUrl
    interval_seconds: int = Field(default=60, ge=30, le=86400)
    timeout_seconds: int = Field(default=10, ge=1, le=60)
    expected_status_code: int = Field(default=200, ge=100, le=599)

    @field_validator("url")
    @classmethod
    def validate_safe_url(cls, v: HttpUrl) -> HttpUrl:
        validate_url_syntax_and_host(str(v))
        return v

class MonitorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    url: HttpUrl | None = None
    interval_seconds: int | None = Field(default=None, ge=30, le=86400)
    timeout_seconds: int | None = Field(default=None, ge=1, le=60)
    expected_status_code: int | None = Field(default=None, ge=100, le=599)
    is_active: bool | None = None

    @field_validator("url")
    @classmethod
    def validate_safe_url(cls, v: HttpUrl | None) -> HttpUrl | None:
        if v is not None:
            validate_url_syntax_and_host(str(v))
        return v

class MonitorRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    url: str
    interval_seconds: int
    timeout_seconds: int
    expected_status_code: int
    is_active: bool
    created_at: datetime
