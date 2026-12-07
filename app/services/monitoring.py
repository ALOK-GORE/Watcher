import time
import httpx
from datetime import datetime, timezone
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.ssrf import SSRFError, safe_http_get
from app.models.monitor import Monitor
from app.models.check_result import CheckResult
from app.models.incident import Incident
from app.models.incident_event import IncidentEvent

def run_monitor_check(db: Session, monitor: Monitor) -> CheckResult:
    started = time.perf_counter()
    status_code = None
    error = None
    success = False
    try:
        response = safe_http_get(monitor.url, timeout_seconds=monitor.timeout_seconds)
        status_code = response.status_code
        success = status_code == monitor.expected_status_code
        if not success:
            error = f"Expected HTTP {monitor.expected_status_code}, received HTTP {status_code}"
    except (httpx.HTTPError, SSRFError) as exc:
        error = str(exc)[:2000]
    latency = round((time.perf_counter() - started) * 1000, 2)
    result = CheckResult(monitor_id=monitor.id, is_success=success, status_code=status_code, latency_ms=latency, error_message=error)
    db.add(result)
    if success:
        monitor.consecutive_failures = 0
        open_incidents = db.scalars(
            select(Incident)
            .where(Incident.monitor_id == monitor.id, Incident.status == "open")
            .order_by(Incident.started_at.desc())
        ).all()
        for incident in open_incidents:
            incident.status = "resolved"
            incident.resolved_at = datetime.now(timezone.utc)
            db.add(IncidentEvent(incident_id=incident.id, event_type="resolved", message="Monitor recovered"))
    else:
        monitor.consecutive_failures += 1
        if monitor.consecutive_failures >= 2:
            incident = db.scalar(select(Incident).where(Incident.monitor_id == monitor.id, Incident.status == "open"))
            if not incident:
                incident = Incident(monitor_id=monitor.id, title=f"{monitor.name} is failing", latest_error=error)
                db.add(incident)
                db.flush()
                db.add(IncidentEvent(incident_id=incident.id, event_type="opened", message=error or "Monitor check failed"))
            else:
                incident.latest_error = error
    db.commit()
    db.refresh(result)
    return result
