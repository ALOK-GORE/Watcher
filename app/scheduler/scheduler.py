"""Simple polling scheduler. Run as a separate process: python -m app.scheduler.scheduler"""
import logging
import time
from datetime import datetime, timezone
from sqlalchemy import select, func
from app.db.database import SessionLocal
from app.models.monitor import Monitor
from app.models.check_result import CheckResult
from app.services.monitoring import run_monitor_check
from app.core.config import settings

logger = logging.getLogger(__name__)

def run_once(db) -> int:
    """Execute due checks for all active monitors once. Returns count of checks run."""
    now = datetime.now(timezone.utc)
    checks_run = 0
    monitors = db.scalars(select(Monitor).where(Monitor.is_active.is_(True))).all()
    for monitor in monitors:
        try:
            last_check = db.scalar(
                select(func.max(CheckResult.checked_at)).where(CheckResult.monitor_id == monitor.id)
            )
            if last_check is not None and last_check.tzinfo is None:
                last_check = last_check.replace(tzinfo=timezone.utc)
            if last_check is None or (now - last_check).total_seconds() >= monitor.interval_seconds:
                run_monitor_check(db, monitor)
                checks_run += 1
        except Exception as exc:
            logger.exception("Error checking monitor id=%s: %s", monitor.id, exc)
            db.rollback()
    return checks_run

def run():
    while True:
        with SessionLocal() as db:
            run_once(db)
        time.sleep(settings.check_interval_seconds)

if __name__ == "__main__":
    run()
