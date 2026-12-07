from datetime import datetime
from pydantic import BaseModel, ConfigDict

class CheckResultRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    monitor_id: int
    is_success: bool
    status_code: int | None
    latency_ms: float | None
    error_message: str | None
    checked_at: datetime

class IncidentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    monitor_id: int
    title: str
    status: str
    started_at: datetime
    resolved_at: datetime | None
    latest_error: str | None


class IncidentEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    incident_id: int
    event_type: str
    message: str
    created_at: datetime
