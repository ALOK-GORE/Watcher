# Watcher

Full-stack API Monitoring and Incident Management platform built with Python FastAPI, SQLAlchemy 2.0, PostgreSQL, and React + TypeScript (Vite & Tailwind CSS).

## Features

- **Endpoint Monitoring**: Configure HTTP/HTTPS endpoints, custom polling intervals, request timeouts, and expected HTTP status codes.
- **Incident State Machine**: Automatically opens an incident after consecutive probe failures and resolves it when the service recovers.
- **Telemetry & Percentiles**: Tracks 24-hour uptime percentages, check histories, and latency percentiles (P50, P75, P90, P95, P99).
- **SSRF Protection**: Multi-hop URL and DNS resolution validation blocking loopback, private network ranges, and cloud metadata addresses.
- **JWT Authentication**: Argon2 password hashing and bearer token authentication with user-scoped data isolation.

## Local Setup

### 1. Backend (FastAPI + PostgreSQL)

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
uvicorn main:app --reload
```

Run the background check scheduler in a separate terminal:

```bash
python -m app.scheduler.scheduler
```

Optional — seed a shareable demo account with 15 public API endpoints (and run one live check on each active endpoint):

```bash
DEMO_USER_EMAIL=demo@watcher.dev DEMO_USER_PASSWORD='your-strong-password' python -m app.db.seed --check
```

### 2. Frontend (React + TypeScript + Vite)

```bash
npm install
npm run dev
```

## Running Tests

```bash
pytest -q
npm test
```
