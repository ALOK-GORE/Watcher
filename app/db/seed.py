"""Seed script to create a shareable demo Watcher account with 15 public API endpoints.

Usage:
    DEMO_USER_EMAIL=demo@watcher.dev DEMO_USER_PASSWORD='your-strong-password' python -m app.db.seed
    DEMO_USER_EMAIL=demo@watcher.dev DEMO_USER_PASSWORD='your-strong-password' python -m app.db.seed --check

Running with --check executes one real HTTP probe against each active seeded endpoint
via Watcher's SSRF-protected monitoring service.
"""
from __future__ import annotations

import argparse
import os
import sys
from typing import Any

from app.core.ssrf import validate_url_syntax_and_host

DEFAULT_DEMO_EMAIL = "demo@watcher.dev"

DEMO_MONITORS: list[dict[str, Any]] = [
    {
        "name": "GitHub REST API",
        "url": "https://api.github.com",
        "interval_seconds": 60,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "GitHub Status",
        "url": "https://www.githubstatus.com/api/v2/status.json",
        "interval_seconds": 120,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "Cloudflare Status",
        "url": "https://www.cloudflarestatus.com/api/v2/status.json",
        "interval_seconds": 120,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "JSONPlaceholder Posts",
        "url": "https://jsonplaceholder.typicode.com/posts/1",
        "interval_seconds": 60,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "CoinGecko Crypto Ping",
        "url": "https://api.coingecko.com/api/v3/ping",
        "interval_seconds": 180,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "Open-Meteo Weather",
        "url": "https://api.open-meteo.com/v1/forecast?latitude=28.61&longitude=77.23&current_weather=true",
        "interval_seconds": 300,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "REST Countries (India)",
        "url": "https://restcountries.com/v3.1/name/india?fields=name,capital",
        "interval_seconds": 300,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "Public IP (ipify)",
        "url": "https://api.ipify.org?format=json",
        "interval_seconds": 60,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "PyPI Simple Index",
        "url": "https://pypi.org/simple/",
        "interval_seconds": 300,
        "timeout_seconds": 15,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "npm Registry Ping",
        "url": "https://registry.npmjs.org/-/ping",
        "interval_seconds": 120,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "HTTPBin GET Echo",
        "url": "https://httpbin.org/get",
        "interval_seconds": 60,
        "timeout_seconds": 15,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "HTTPBin 204 No Content",
        "url": "https://httpbin.org/status/204",
        "interval_seconds": 120,
        "timeout_seconds": 15,
        "expected_status_code": 204,
        "is_active": True,
    },
    {
        "name": "PokeAPI Pikachu",
        "url": "https://pokeapi.co/api/v2/pokemon/pikachu",
        "interval_seconds": 180,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
    {
        "name": "Open Library Books",
        "url": "https://openlibrary.org/works/OL45804W.json",
        "interval_seconds": 600,
        "timeout_seconds": 15,
        "expected_status_code": 200,
        "is_active": False,
    },
    {
        "name": "Cat Facts API",
        "url": "https://catfact.ninja/fact",
        "interval_seconds": 180,
        "timeout_seconds": 10,
        "expected_status_code": 200,
        "is_active": True,
    },
]


def resolve_demo_credentials(
    email: str | None = None,
    password: str | None = None,
) -> tuple[str, str]:
    """Read and validate demo account credentials from arguments or environment variables."""
    resolved_email = (email if email is not None else os.getenv("DEMO_USER_EMAIL", DEFAULT_DEMO_EMAIL)).strip().lower()
    resolved_password = password if password is not None else os.getenv("DEMO_USER_PASSWORD", "")

    if not resolved_email or "@" not in resolved_email:
        raise ValueError("DEMO_USER_EMAIL must be a valid email address.")
    if len(resolved_password) < 8 or len(resolved_password) > 128:
        raise ValueError("DEMO_USER_PASSWORD must be set and between 8 and 128 characters.")

    return resolved_email, resolved_password


def seed_demo_account(
    email: str,
    password: str,
    run_checks: bool = False,
) -> dict[str, int]:
    """Idempotently create the demo user and attach the predefined public API endpoints."""
    from sqlalchemy import select
    from app.core.security import hash_password
    from app.db.database import SessionLocal
    from app.models.monitor import Monitor
    from app.models.user import User
    from app.services.monitoring import run_monitor_check

    normalized_email, validated_password = resolve_demo_credentials(email, password)

    created_user = 0
    created_monitors = 0
    skipped_monitors = 0
    checks_run = 0

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == normalized_email))
        if user is None:
            user = User(
                email=normalized_email,
                hashed_password=hash_password(validated_password),
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            created_user = 1

        existing_urls = set(
            db.scalars(select(Monitor.url).where(Monitor.user_id == user.id)).all()
        )
        active_monitors: list[Monitor] = []

        for spec in DEMO_MONITORS:
            validate_url_syntax_and_host(spec["url"])
            if spec["url"] in existing_urls:
                skipped_monitors += 1
                continue
            monitor = Monitor(
                user_id=user.id,
                name=spec["name"],
                url=spec["url"],
                interval_seconds=spec["interval_seconds"],
                timeout_seconds=spec["timeout_seconds"],
                expected_status_code=spec["expected_status_code"],
                is_active=spec["is_active"],
            )
            db.add(monitor)
            db.flush()
            existing_urls.add(spec["url"])
            created_monitors += 1
            if monitor.is_active:
                active_monitors.append(monitor)

        db.commit()

        if run_checks:
            for monitor in active_monitors:
                db.refresh(monitor)
                try:
                    result = run_monitor_check(db, monitor)
                    checks_run += 1
                    status_label = "OK" if result.is_success else "FAIL"
                    print(
                        f"  [{status_label}] {monitor.name} "
                        f"(HTTP {result.status_code}, {result.latency_ms}ms)"
                    )
                except Exception as exc:
                    db.rollback()
                    print(f"  [ERROR] {monitor.name}: {exc}")

    return {
        "created_user": created_user,
        "created_monitors": created_monitors,
        "skipped_monitors": skipped_monitors,
        "checks_run": checks_run,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Seed a shareable Watcher demo account with 15 public API endpoints."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Run one live HTTP check on each newly added active endpoint.",
    )
    args = parser.parse_args(argv)

    try:
        email, password = resolve_demo_credentials()
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    summary = seed_demo_account(email=email, password=password, run_checks=args.check)
    user_note = "created" if summary["created_user"] else "already existed (kept existing password)"
    print(f"Demo user ({email}): {user_note}")
    print(
        f"Endpoints: {summary['created_monitors']} added, "
        f"{summary['skipped_monitors']} already present, "
        f"{summary['checks_run']} live checks run."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
