from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.incident import Incident
from app.models.monitor import Monitor
from app.models.incident_event import IncidentEvent
from app.schemas.monitoring import IncidentRead, IncidentEventRead

router = APIRouter()

@router.get("", response_model=list[IncidentRead])
def list_incidents(status_filter: str | None = Query(default=None, pattern="^(open|resolved)$"), db: Session = Depends(get_db), user=Depends(get_current_user)):
    query = select(Incident).join(Monitor).where(Monitor.user_id == user.id).order_by(Incident.started_at.desc())
    if status_filter:
        query = query.where(Incident.status == status_filter)
    return list(db.scalars(query))


@router.get("/{incident_id}/events", response_model=list[IncidentEventRead])
def list_incident_events(incident_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    incident = db.scalar(
        select(Incident).join(Monitor).where(
            Incident.id == incident_id, Monitor.user_id == user.id
        )
    )
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return list(
        db.scalars(
            select(IncidentEvent)
            .where(IncidentEvent.incident_id == incident_id)
            .order_by(IncidentEvent.created_at.asc())
        )
    )
