# Watcher API

Watcher is a FastAPI backend for API monitoring and incident management. The frontend is intentionally separate.

## Quick start

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set DATABASE_URL and a strong SECRET_KEY in .env
alembic upgrade head
uvicorn main:app --reload
```

API docs: `http://127.0.0.1:8000/docs`  
Health: `http://127.0.0.1:8000/health`  
API prefix: `/api/v1`

Run automatic checks in a second terminal:

```bash
python -m app.scheduler.scheduler
```

Run only one scheduler instance. The current scheduler polls and executes checks serially. The RQ worker is a scaffold and is not yet wired to the scheduler.

## Included features

- Registration, JSON login, JWT bearer authentication, and password hashing.
- User-scoped monitor CRUD.
- Manual HTTP checks and persisted check results.
- Monitor check history.
- Basic automatic polling scheduler.
- Incident creation after two consecutive failures and automatic resolution after recovery.
- Incident event history.
- Dashboard summary with 24-hour uptime, check counts, and approximate latency percentiles.
- PostgreSQL, SQLAlchemy 2.x, and Alembic.

## Documentation

- [User Guide](docs/USER_GUIDE.md)
- [Frontend Handoff Guide](docs/FRONTEND_HANDOFF.md)
- [Backend Status and Outstanding Work](docs/BACKEND_STATUS.md)

## Important

This is a portfolio/starter backend, not a production-audited SaaS. Do not expose it publicly until robust SSRF protection is implemented for user-submitted monitor URLs. Email delivery, rate limiting, email verification/password reset, per-user quotas, durable queue integration, operational observability, pagination/retention, and comprehensive integration/security/load tests remain outstanding. See `docs/BACKEND_STATUS.md`.

Never commit `.env` or share database credentials/secrets.
