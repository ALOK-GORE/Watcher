from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.user import User
from app.models.monitor import Monitor
from app.models.check_result import CheckResult
from app.schemas.monitoring import CheckResultRead
from app.schemas.monitor import MonitorCreate, MonitorUpdate, MonitorRead
from app.services.monitoring import run_monitor_check

router = APIRouter()

@router.post("", response_model=MonitorRead, status_code=status.HTTP_201_CREATED)
def create_monitor(payload: MonitorCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    monitor = Monitor(user_id=user.id, **payload.model_dump())
    monitor.url = str(payload.url)
    db.add(monitor)
    db.commit()
    db.refresh(monitor)
    return monitor

@router.get("", response_model=list[MonitorRead])
def list_monitors(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return list(db.scalars(select(Monitor).where(Monitor.user_id == user.id).order_by(Monitor.id.desc())))

@router.get("/{monitor_id}", response_model=MonitorRead)
def get_monitor(monitor_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    monitor = db.scalar(select(Monitor).where(Monitor.id == monitor_id, Monitor.user_id == user.id))
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")
    return monitor

@router.patch("/{monitor_id}", response_model=MonitorRead)
def update_monitor(monitor_id: int, payload: MonitorUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    monitor = db.scalar(select(Monitor).where(Monitor.id == monitor_id, Monitor.user_id == user.id))
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(monitor, key, str(value) if key == "url" and value is not None else value)
    db.commit()
    db.refresh(monitor)
    return monitor

@router.delete("/{monitor_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_monitor(monitor_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    monitor = db.scalar(select(Monitor).where(Monitor.id == monitor_id, Monitor.user_id == user.id))
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")
    db.delete(monitor)
    db.commit()

@router.get("/{monitor_id}/checks", response_model=list[CheckResultRead])
def list_monitor_checks(
    monitor_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    monitor = db.scalar(select(Monitor).where(Monitor.id == monitor_id, Monitor.user_id == user.id))
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")
    query = (
        select(CheckResult)
        .where(CheckResult.monitor_id == monitor_id)
        .order_by(CheckResult.checked_at.desc())
        .limit(limit)
    )
    return list(db.scalars(query))

@router.post("/{monitor_id}/check", status_code=status.HTTP_200_OK)
def check_now(monitor_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    monitor = db.scalar(select(Monitor).where(Monitor.id == monitor_id, Monitor.user_id == user.id))
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")
    result = run_monitor_check(db, monitor)
    return {"message": "Check completed", "result_id": result.id, "is_success": result.is_success}
