# Watcher Backend User Guide

## What Watcher does

Watcher is a backend for registering users, configuring HTTP/HTTPS endpoint monitors, recording check results, opening incidents after repeated failures, and resolving incidents after recovery. The frontend is a separate project.

## Included components

- FastAPI application and interactive OpenAPI docs.
- Email/password registration and JSON login.
- Signed JWT bearer-token authentication and password hashing.
- User-owned monitor create/read/update/delete operations.
- Manual HTTP checks using HTTPX.
- A separate polling scheduler for automatic checks.
- PostgreSQL persistence through SQLAlchemy 2.x and Alembic.
- Check-result history per monitor.
- Incident creation after two consecutive failed checks, plus automatic resolution after a successful check.
- Incident event history.
- Dashboard totals, last-24-hour success/failure counts, uptime percentage, and approximate latency percentiles.
- CORS configuration for local frontend origins.

## Requirements

- Python 3.11 or newer.
- PostgreSQL database. The project was configured for Neon, but any compatible PostgreSQL database can be used.
- Redis is only needed if you intend to run the optional RQ worker. The current scheduler does not enqueue jobs to it.

## Local setup

Run these commands from the folder containing `main.py`:

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
cp .env.example .env
```

On Windows PowerShell, activate with:

```powershell
.venv\Scripts\Activate.ps1
```

Edit `.env` locally:

- `DATABASE_URL`: Neon connection string in SQLAlchemy Psycopg 3 format, normally `postgresql+psycopg://...`. Preserve the SSL query parameters provided by Neon.
- `SECRET_KEY`: replace the example with a long, random secret. Never commit or send `.env` to anyone.
- `CORS_ORIGINS_RAW`: comma-separated frontend origins, such as `http://localhost:5173`.
- `REDIS_URL`: only needed for the optional RQ worker.

Do not paste database URLs, passwords, JWT secrets, or provider API keys into chat or source control.

## Create the database schema

```bash
alembic upgrade head
```

This applies the initial migration and creates `users`, `monitors`, `check_results`, `incidents`, and `incident_events`.

## Start the API

```bash
uvicorn main:app --reload
```

Open:

- Health check: `http://127.0.0.1:8000/health`
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

The health endpoint only confirms that the API process responds. It does not verify the database or scheduler.

## Start automatic monitoring

In a second terminal, activate the same virtual environment and run:

```bash
python -m app.scheduler.scheduler
```

Keep exactly one scheduler process running for this starter implementation. It polls active monitors and performs due checks serially. It is not yet a distributed, queue-backed scheduler.

## Basic usage flow

1. Register a user with `POST /api/v1/auth/register`.
2. Log in with `POST /api/v1/auth/login`.
3. Copy `access_token` from the response and send it as `Authorization: Bearer <token>` on protected endpoints.
4. Create a monitor with `POST /api/v1/monitors`.
5. Trigger a one-off check with `POST /api/v1/monitors/{monitor_id}/check`, or leave the monitor active for the scheduler.
6. Read recent results with `GET /api/v1/monitors/{monitor_id}/checks`.
7. Read dashboard metrics with `GET /api/v1/dashboard/summary`.
8. Read incidents with `GET /api/v1/incidents` and their event timeline with `GET /api/v1/incidents/{incident_id}/events`.

## Monitor example

```json
{
  "name": "Public API",
  "url": "https://example.com/health",
  "interval_seconds": 60,
  "timeout_seconds": 10,
  "expected_status_code": 200
}
```

Current validation bounds: interval 30 to 86,400 seconds, timeout 1 to 60 seconds, and expected HTTP status 100 to 599.

## Incident behaviour

- A check is successful only when the received HTTP status exactly matches `expected_status_code`.
- A failed check increments the monitor's consecutive-failure counter.
- Two consecutive failed checks open an incident if one is not already open.
- A successful check resets the counter and resolves an open incident.
- Incident events are stored for opening and resolution.
- Email or SMS delivery is not implemented; events are database records only.

## Running tests

```bash
pytest -q
```

The repository currently contains a health-endpoint test and password/JWT helper tests. A complete test run has not yet been verified in this environment because some dependencies are not installed here. Database-backed API integration tests still need to be added and run against a test PostgreSQL database.

## Important safety note

Do not expose this service publicly yet. User-supplied monitor URLs are fetched by the backend, and robust SSRF protections (private/internal IP blocking, safe redirect handling, and DNS-rebinding-resistant connection pinning) have not been implemented. Add and test those controls before a public deployment.
