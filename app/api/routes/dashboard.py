from datetime import datetime, timedelta, timezone
import math
from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.monitor import Monitor
from app.models.check_result import CheckResult
from app.models.incident import Incident

router = APIRouter()

@router.get("/summary")
def dashboard_summary(db: Session = Depends(get_db), user=Depends(get_current_user)):
    monitor_ids = select(Monitor.id).where(Monitor.user_id == user.id)
    total = db.scalar(select(func.count()).select_from(Monitor).where(Monitor.user_id == user.id)) or 0
    active = db.scalar(select(func.count()).select_from(Monitor).where(Monitor.user_id == user.id, Monitor.is_active.is_(True))) or 0
    open_incidents = db.scalar(select(func.count()).select_from(Incident).join(Monitor).where(Monitor.user_id == user.id, Incident.status == "open")) or 0
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    checks = db.scalars(select(CheckResult).where(CheckResult.monitor_id.in_(monitor_ids), CheckResult.checked_at >= since)).all()
    successful = sum(1 for check in checks if check.is_success)
    uptime = round(successful / len(checks) * 100, 2) if checks else None
    latencies = sorted([c.latency_ms for c in checks if c.latency_ms is not None])
    def percentile(p):
        if not latencies: return None
        idx = min(len(latencies) - 1, max(0, math.ceil(p * len(latencies)) - 1))
        return round(latencies[idx], 2)
    return {"total_monitors": total, "active_monitors": active, "open_incidents": open_incidents,
            "checks_last_24h": len(checks), "successful_checks_last_24h": successful,
            "failed_checks_last_24h": len(checks) - successful, "uptime_percentage_24h": uptime,
            "latency_ms": {"p50": percentile(.50), "p75": percentile(.75), "p90": percentile(.90), "p95": percentile(.95), "p99": percentile(.99)}}
