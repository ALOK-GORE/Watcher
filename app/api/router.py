from fastapi import APIRouter
from app.api.routes import auth, monitors, dashboard, incidents

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["authentication"])
api_router.include_router(monitors.router, prefix="/monitors", tags=["monitors"])
api_router.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])
api_router.include_router(incidents.router, prefix="/incidents", tags=["incidents"])
