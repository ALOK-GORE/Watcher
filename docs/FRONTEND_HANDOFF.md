# Watcher Frontend Handoff

This document is for the frontend developer. The backend is a FastAPI JSON API. Do not build backend business logic into the frontend; call the API and render its responses.

## Suggested frontend stack

This is a recommendation, not a backend requirement:

- React + TypeScript + Vite
- React Router for routes
- Axios or Fetch for HTTP
- TanStack Query for server-state fetching, caching, and refetching
- Tailwind CSS for styling
- Recharts for uptime/latency charts
- React Hook Form + Zod for forms (optional)

## Suggested project structure

```text
watcher-frontend/
├── public/
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── router.tsx
│   │   └── providers.tsx
│   ├── api/
│   │   ├── client.ts
│   │   ├── auth.ts
│   │   ├── monitors.ts
│   │   ├── dashboard.ts
│   │   └── incidents.ts
│   ├── components/
│   │   ├── layout/        # Sidebar, Header, PageShell
│   │   ├── ui/            # Buttons, inputs, dialogs, badges, tables
│   │   ├── charts/        # UptimeChart, LatencyChart
│   │   └── feedback/      # Loading, EmptyState, ErrorState
│   ├── features/
│   │   ├── auth/          # LoginForm, RegisterForm
│   │   ├── dashboard/     # MetricCards, charts, recent incidents
│   │   ├── monitors/      # MonitorTable, MonitorForm, MonitorDetail
│   │   └── incidents/     # IncidentTable, IncidentTimeline
│   ├── hooks/
│   ├── lib/               # formatting, constants, validators
│   ├── pages/             # LoginPage, RegisterPage, DashboardPage, etc.
│   ├── styles/
│   └── main.tsx
├── .env.example
├── package.json
└── README.md
```

## Pages to build

1. **Login / Register**: email and password forms, validation, loading and error states.
2. **Overview dashboard**: cards for total monitors, active monitors, open incidents, checks in the last 24 hours, successful checks, failed checks, and uptime percentage. Add latency percentile display for P50/P75/P90/P95/P99.
3. **Monitor list**: name, URL, active state, expected status, interval, and actions to view/edit/delete/run a check.
4. **Create / Edit monitor**: name, HTTP/HTTPS URL, interval, timeout, expected status code, and active state when editing.
5. **Monitor detail**: recent check history with timestamp, success/failure, status code, latency, and error. Plot latency over time from the returned check history.
6. **Incidents**: open/resolved filter, incident title, monitor ID, start/resolution time, latest error, and event timeline.

A status-page product, notification-preferences screen, email-delivery settings, and user-management screens are not supported by the current backend. Do not present those as working features. They can be added later as separate backend scope.

## API base URL and authentication

Set a frontend environment variable, for example:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

Create one shared API client. Attach the bearer token to protected requests:

```ts
Authorization: `Bearer ${accessToken}`
```

The login endpoint accepts JSON, not OAuth2 form data. Store the token using a deliberate security decision. For a portfolio demo, session storage is safer than long-lived local storage against persistence, but both remain exposed to successful XSS. Do not put tokens in URLs. On `401`, clear the local session and redirect to login.

## API contract

All paths below are relative to `/api/v1`. JSON fields use `snake_case`.

### Authentication

| Method | Path | Auth | Purpose |
|---|---|---:|---|
| POST | `/auth/register` | No | Create account |
| POST | `/auth/login` | No | Get JWT and user |
| GET | `/auth/me` | Yes | Get current user |

Register request:

```json
{"email":"person@example.com","password":"password123"}
```

Login response:

```json
{
  "access_token": "<jwt>",
  "token_type": "bearer",
  "user": {"id": 1, "email": "person@example.com", "is_active": true}
}
```

### Monitors

| Method | Path | Auth | Purpose |
|---|---|---:|---|
| GET | `/monitors` | Yes | List current user's monitors |
| POST | `/monitors` | Yes | Create monitor |
| GET | `/monitors/{monitor_id}` | Yes | Get one monitor |
| PATCH | `/monitors/{monitor_id}` | Yes | Update supplied fields |
| DELETE | `/monitors/{monitor_id}` | Yes | Delete monitor |
| POST | `/monitors/{monitor_id}/check` | Yes | Run a synchronous check now |
| GET | `/monitors/{monitor_id}/checks?limit=50` | Yes | Recent check history, limit 1-200 |

Create monitor request:

```json
{
  "name": "Public API",
  "url": "https://example.com/health",
  "interval_seconds": 60,
  "timeout_seconds": 10,
  "expected_status_code": 200
}
```

Monitor response fields: `id`, `name`, `url`, `interval_seconds`, `timeout_seconds`, `expected_status_code`, `is_active`, `created_at`.

Check result fields: `id`, `monitor_id`, `is_success`, `status_code`, `latency_ms`, `error_message`, `checked_at`.

### Dashboard

| Method | Path | Auth | Purpose |
|---|---|---:|---|
| GET | `/dashboard/summary` | Yes | Aggregate metrics for current user's monitors |

Response shape:

```json
{
  "total_monitors": 3,
  "active_monitors": 2,
  "open_incidents": 1,
  "checks_last_24h": 120,
  "successful_checks_last_24h": 116,
  "failed_checks_last_24h": 4,
  "uptime_percentage_24h": 96.67,
  "latency_ms": {"p50": 120.0, "p75": 145.0, "p90": 190.0, "p95": 220.0, "p99": 300.0}
}
```

Values above are illustrative only. Percentiles are approximate nearest-rank-like selections, not interpolated statistical percentiles. If no checks exist, uptime and latency values may be `null`.

### Incidents

| Method | Path | Auth | Purpose |
|---|---|---:|---|
| GET | `/incidents` | Yes | List all incidents for current user |
| GET | `/incidents?status_filter=open` | Yes | Filter open incidents |
| GET | `/incidents?status_filter=resolved` | Yes | Filter resolved incidents |
| GET | `/incidents/{incident_id}/events` | Yes | Get incident event timeline |

Incident fields: `id`, `monitor_id`, `title`, `status`, `started_at`, `resolved_at`, `latest_error`.

Incident event fields: `id`, `incident_id`, `event_type`, `message`, `created_at`.

## UI behaviour and design notes

- Use a responsive sidebar layout. Suggested navigation: Overview, Monitors, Incidents.
- Support dark and light themes in the frontend; the backend is theme-agnostic.
- Use clear status labels: Operational, Failing, Incident Open. Determine latest per-monitor state from the newest item in that monitor's check-history response; do not assume a dedicated status endpoint exists.
- Show skeleton/loading states, empty states, API errors, and confirmation before deletion.
- After create/update/delete/manual check, invalidate/refetch the relevant monitor, dashboard, and incident queries.
- Poll dashboard and incident data periodically if live updates are desired. Avoid very aggressive polling.
- Format timestamps in the user's local timezone.
- Do not fabricate uptime charts from only the aggregate summary. Use the check-history endpoint for each monitor's recent history.
- The check endpoint is synchronous and returns after the check finishes. Disable the button while the request is in flight.

## Error handling

FastAPI errors generally use:

```json
{"detail":"Monitor not found"}
```

Validation errors generally use `{"detail":[...]}`. Display useful validation messages and a generic fallback for unexpected server errors. Treat `401` as an expired/invalid session and `404` as a missing or inaccessible resource.

## Local integration checklist

1. Start the backend and confirm `GET /health` returns `{"status":"ok","service":"watcher"}`.
2. Confirm the frontend origin is listed in backend `CORS_ORIGINS_RAW`.
3. Register, log in, and call `/auth/me` with the bearer token.
4. Create a monitor, run a manual check, and render its history.
5. Verify dashboard cards update after checks.
6. Verify incident list and event timeline after simulating repeated failures and recovery.
7. Test unauthorized requests, invalid forms, empty states, and mobile layout.

## Backend limitations the frontend must respect

- No email notifications are sent yet.
- No status-page endpoints exist.
- No notification preferences/settings endpoints exist.
- No dedicated time-series aggregation endpoint exists; monitor check history is the available raw data source.
- Monitor URL fetching currently lacks robust SSRF protections. The backend must not be deployed as a public multi-user service until this is fixed.
