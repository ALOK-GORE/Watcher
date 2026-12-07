"""Simple polling scheduler. Run as a separate process: python -m app.scheduler.scheduler"""
import time
from datetime import datetime, timezone
from sqlalchemy import select, func
from app.db.database import SessionLocal
from app.models.monitor import Monitor
from app.models.check_result import CheckResult
from app.services.monitoring import run_monitor_check
from app.core.config import settings

def run():
    while True:
        with SessionLocal() as db:
            now = datetime.now(timezone.utc)
            monitors = db.scalars(select(Monitor).where(Monitor.is_active.is_(True))).all()
            for monitor in monitors:
                last_check = db.scalar(select(func.max(CheckResult.checked_at)).where(CheckResult.monitor_id == monitor.id))
                if last_check is None or (now - last_check).total_seconds() >= monitor.interval_seconds:
                    run_monitor_check(db, monitor)
        time.sleep(settings.check_interval_seconds)

if __name__ == "__main__":
    run()
