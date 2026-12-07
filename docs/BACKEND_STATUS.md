# Watcher Backend Status and Outstanding Work

## Current assessment

The repository is a functional-shape backend starter, not a fully verified or production-ready application. The Python files compile, but compilation does not prove imports, database migrations, API workflows, scheduler behaviour, or deployment readiness.

## Implemented in the repository

- FastAPI app, `/health`, API version prefix `/api/v1`, and configurable CORS.
- SQLAlchemy models and an Alembic initial schema for users, monitors, check results, incidents, and incident events.
- Registration, JSON login, password hashing, JWT creation/verification, and current-user endpoint.
- User-scoped monitor CRUD.
- Manual HTTP checks and check-result persistence.
- Basic polling scheduler.
- Incident opening after two consecutive failures and resolution after recovery.
- Dashboard summary and latency percentile fields.
- Monitor check-history endpoint and incident-event endpoint.
- Basic health/security tests.

## Updates made during this review

1. Replaced the OAuth2 form-oriented bearer dependency with HTTP Bearer authentication. The login route accepts JSON, so this avoids advertising an incompatible Swagger OAuth2 password flow.
2. Replaced the dynamic import in `/auth/me` with a normal `Depends(get_current_user)` dependency.
3. Updated the RQ worker entry point to use the `Worker(..., connection=redis_conn)` style instead of importing `Connection`.
4. Added `GET /monitors/{monitor_id}/checks?limit=50` with ownership checking and a bounded limit (1-200).
5. Added `GET /incidents/{incident_id}/events` with ownership checking.
6. Restricted the incident filter to `open` or `resolved`.
7. Added successful and failed check counts to the dashboard summary.
8. Added a user guide and a frontend handoff guide.

These are source changes and static checks only. They have not yet been runtime-tested in this environment.

## Validation performed in this review

- Inspected the project source files and ZIP contents.
- `python -m compileall -q .` completed successfully after the edits.
- The current execution environment does not have `psycopg`, `pwdlib`, `redis`, or `rq` installed. Consequently, the full application import, test suite, migration, and worker cannot be truthfully reported as passing here.
- No `.env` file is present in the current project folder, and no live Neon database connection was tested during this review.

## Must fix before public deployment

### 1. SSRF protection (critical)

A user can configure a URL that the backend will fetch. The code currently follows redirects and does not block loopback, private, link-local, reserved, or cloud-metadata destinations. It also does not pin DNS-resolved addresses to the actual connection. A malicious user could attempt to make the server access internal services. Implement robust URL/IP validation, redirect-by-redirect validation, DNS-rebinding-resistant connection handling, and tests before exposing this API publicly.

### 2. Scheduler reliability and scale

The scheduler runs checks serially in one process, scans all active monitors, and is not connected to the RQ worker. Long or numerous checks can delay other checks. Add a durable queue, bounded concurrency, distributed locking/leader election, retries, and a process supervisor before scaling. For now, run one scheduler instance only.

### 3. Automated tests

The current tests cover health and security helper basics only. Add database-backed integration tests for registration/login, authorization/ownership, CRUD, check persistence, incident creation/recovery, dashboard metrics, history endpoints, and migrations. Add scheduler and SSRF tests. Run the suite against a disposable test PostgreSQL database.

### 4. Authentication and abuse controls

Add login/register rate limits, email verification, password reset, token revocation/refresh strategy if needed, per-user monitor quotas, and stronger production configuration validation. Ensure the production secret is never the example/default secret.

### 5. Notifications

Email provider environment placeholders exist, but email delivery is not implemented. Add a notification service, provider integration, retry policy, delivery logs, and user notification preferences if email alerts are in scope.

### 6. Product/API gaps

No status-page feature, notification-settings API, per-user settings API, monitor tags/groups, incident acknowledgement, or dedicated aggregated time-series endpoint exists. Decide which are actually needed for the portfolio scope rather than adding everything indiscriminately.

### 7. Operational readiness

Add structured logs, error tracking, metrics, database connection/pool tuning, pagination for monitor/incident lists, check-history retention/cleanup, backups, deployment configuration, health/readiness checks, and load/security testing.

## Known implementation caveats

- Manual checks execute synchronously in the API request; they are not queued background jobs.
- The scheduler executes checks directly and serially; RQ is only a worker scaffold and is not wired to it.
- The health endpoint does not check database connectivity.
- Dashboard percentiles use a simple index selection and should be labelled approximate.
- Dashboard uptime is calculated from recorded checks in the last 24 hours. If there are no checks, it returns `null`.
- The API currently has no dedicated endpoint for time-bucketed chart aggregation. The frontend can plot recent raw monitor checks from the new history endpoint.
- CORS origins must be configured for the actual frontend host.
- Do not share `.env`, Neon credentials, JWT secrets, or email provider keys.

## Suggested next validation sequence

1. Install dependencies from `requirements.txt` in the user's local virtual environment.
2. Configure `.env` privately.
3. Run `alembic upgrade head` against a development/test database.
4. Start `uvicorn main:app --reload` and inspect `/docs`.
5. Run `pytest -q`.
6. Exercise register/login, `/auth/me`, monitor CRUD, manual check, check history, incident creation/recovery, incident events, and dashboard metrics.
7. Fix every failing test before handing the backend to the frontend developer as an integrated service.
8. Implement SSRF protections before any public deployment.
