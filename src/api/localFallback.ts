import {
  UserRecord,
  MonitorRecord,
  CheckResultRecord,
  IncidentRecord,
  IncidentEventRecord,
  DashboardSummary,
  validateSafeMonitorUrl,
  computeLatencyPercentiles,
  computeUptimePercentage,
} from '../lib/monitoring';

interface StoredUser extends UserRecord {
  password: string;
}

interface FallbackState {
  users: StoredUser[];
  tokens: Record<string, number>;
  monitors: MonitorRecord[];
  checksByMonitor: Record<number, CheckResultRecord[]>;
  incidents: IncidentRecord[];
  eventsByIncident: Record<number, IncidentEventRecord[]>;
  nextUserId: number;
  nextMonitorId: number;
  nextCheckId: number;
  nextIncidentId: number;
  nextEventId: number;
}

const STORAGE_KEY = 'watcher_local_fallback_state_v1';

function buildInitialChecks(
  monitorId: number,
  baseLatency: number,
  failLastCount = 0,
  startCheckId = 1
): { checks: CheckResultRecord[]; nextId: number } {
  const now = Date.now();
  const checks: CheckResultRecord[] = [];
  const total = 30;
  let idCounter = startCheckId;
  for (let i = total - 1; i >= 0; i--) {
    const isFailed = i < failLastCount;
    const jitter = Math.round(Math.sin(i * 1.7 + monitorId) * (baseLatency * 0.22));
    const latency = isFailed ? null : Math.max(12, baseLatency + jitter);
    checks.push({
      id: idCounter++,
      monitor_id: monitorId,
      status_code: isFailed ? 503 : 200,
      latency_ms: latency,
      is_success: !isFailed,
      error_message: isFailed ? 'HTTP 503: Service Unavailable (upstream timeout)' : null,
      checked_at: new Date(now - i * 60_000).toISOString(),
    });
  }
  return { checks: checks.reverse(), nextId: idCounter };
}

function createDefaultState(): FallbackState {
  const nowIso = new Date().toISOString();
  const m1Time = new Date(Date.now() - 18 * 60_000).toISOString();

  const monitors: MonitorRecord[] = [
    {
      id: 1,
      name: 'Stripe Status',
      url: 'https://status.stripe.com',
      interval_seconds: 60,
      timeout_seconds: 10,
      expected_status_code: 200,
      is_active: true,
      consecutive_failures: 0,
      created_at: nowIso,
    },
    {
      id: 2,
      name: 'Cloudflare',
      url: 'https://www.cloudflare.com',
      interval_seconds: 60,
      timeout_seconds: 10,
      expected_status_code: 200,
      is_active: true,
      consecutive_failures: 0,
      created_at: nowIso,
    },
    {
      id: 3,
      name: 'Vercel',
      url: 'https://vercel.com',
      interval_seconds: 60,
      timeout_seconds: 10,
      expected_status_code: 200,
      is_active: true,
      consecutive_failures: 0,
      created_at: nowIso,
    },
    {
      id: 4,
      name: 'GitHub Webhook Gateway',
      url: 'https://api.github.com/zen',
      interval_seconds: 30,
      timeout_seconds: 5,
      expected_status_code: 200,
      is_active: true,
      consecutive_failures: 3,
      created_at: nowIso,
    },
    {
      id: 5,
      name: 'OpenStatus API',
      url: 'https://api.openstatus.dev/v1/ping',
      interval_seconds: 120,
      timeout_seconds: 10,
      expected_status_code: 200,
      is_active: true,
      consecutive_failures: 0,
      created_at: nowIso,
    },
  ];

  let nextCheckId = 1;
  const c1 = buildInitialChecks(1, 210, 0, nextCheckId);
  nextCheckId = c1.nextId;
  const c2 = buildInitialChecks(2, 142, 0, nextCheckId);
  nextCheckId = c2.nextId;
  const c3 = buildInitialChecks(3, 189, 0, nextCheckId);
  nextCheckId = c3.nextId;
  const c4 = buildInitialChecks(4, 340, 3, nextCheckId);
  nextCheckId = c4.nextId;
  const c5 = buildInitialChecks(5, 812, 0, nextCheckId);
  nextCheckId = c5.nextId;

  const incidents: IncidentRecord[] = [
    {
      id: 1,
      monitor_id: 4,
      title: 'GitHub Webhook Gateway is unreachable (HTTP 503)',
      status: 'open',
      started_at: m1Time,
      resolved_at: null,
      latest_error: 'HTTP 503: Service Unavailable (upstream timeout)',
    },
  ];

  const eventsByIncident: Record<number, IncidentEventRecord[]> = {
    1: [
      {
        id: 1,
        incident_id: 1,
        event_type: 'opened',
        message: 'Incident opened after 3 consecutive check failures (HTTP 503).',
        created_at: m1Time,
      },
      {
        id: 2,
        incident_id: 1,
        event_type: 'check_failed',
        message: 'Probe failed: HTTP 503 Service Unavailable (upstream timeout).',
        created_at: nowIso,
      },
    ],
  };

  return {
    users: [],
    tokens: {},
    monitors,
    checksByMonitor: {
      1: c1.checks,
      2: c2.checks,
      3: c3.checks,
      4: c4.checks,
      5: c5.checks,
    },
    incidents,
    eventsByIncident,
    nextUserId: 1,
    nextMonitorId: 6,
    nextCheckId,
    nextIncidentId: 2,
    nextEventId: 3,
  };
}

function loadState(): FallbackState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FallbackState;
      if (parsed && Array.isArray(parsed.monitors)) {
        if (!parsed.eventsByIncident) {
          parsed.eventsByIncident = {};
        }
        if (!parsed.nextEventId) {
          parsed.nextEventId = 10;
        }
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  const initial = createDefaultState();
  saveState(initial);
  return initial;
}

function saveState(state: FallbackState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export async function handleLocalFallbackRequest<T>(
  path: string,
  options: RequestInit,
  token: string | null,
  createApiError: (status: number, message: string) => Error
): Promise<T> {
  const state = loadState();
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};

  const urlObj = new URL(path, 'http://localhost');
  const pathname = urlObj.pathname;

  // 1. POST /auth/register
  if (method === 'POST' && pathname === '/auth/register') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !email.includes('@')) {
      throw createApiError(422, 'Please enter a valid email address');
    }
    if (password.length < 8) {
      throw createApiError(422, 'Password must be at least 8 characters');
    }
    const existing = state.users.find((u) => u.email === email);
    if (existing) {
      throw createApiError(409, 'Email already registered');
    }
    const newUser: StoredUser = {
      id: state.nextUserId++,
      email,
      password,
      is_active: true,
    };
    state.users.push(newUser);
    saveState(state);
    return {
      id: newUser.id,
      email: newUser.email,
      is_active: newUser.is_active,
    } as unknown as T;
  }

  // 2. POST /auth/login
  if (method === 'POST' && pathname === '/auth/login') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = state.users.find((u) => u.email === email);
    if (!user) {
      throw createApiError(
        401,
        'Account not found. Please switch to Register to create an account first.'
      );
    }
    if (user.password !== password) {
      throw createApiError(401, 'Invalid email or password');
    }
    const generatedToken = `watcher-local-jwt-${user.id}-${Date.now()}`;
    state.tokens[generatedToken] = user.id;
    saveState(state);
    return {
      access_token: generatedToken,
      token_type: 'bearer',
    } as unknown as T;
  }

  // 3. GET /auth/me
  if (method === 'GET' && pathname === '/auth/me') {
    if (!token || !state.tokens[token]) {
      throw createApiError(401, 'Missing or invalid authentication token');
    }
    const userId = state.tokens[token];
    const user = state.users.find((u) => u.id === userId);
    if (!user) {
      throw createApiError(401, 'User not found');
    }
    return {
      id: user.id,
      email: user.email,
      is_active: user.is_active,
    } as unknown as T;
  }

  // 4. GET /monitors
  if (method === 'GET' && pathname === '/monitors') {
    const sorted = [...state.monitors].sort((a, b) => b.id - a.id);
    return sorted as unknown as T;
  }

  // 5. POST /monitors
  if (method === 'POST' && pathname === '/monitors') {
    const name = String(body.name || '').trim();
    const url = String(body.url || '').trim();
    const checkUrl = validateSafeMonitorUrl(url);
    if (!checkUrl.valid) {
      throw createApiError(422, checkUrl.error || 'Unsafe URL blocked by SSRF guard');
    }
    const nowIso = new Date().toISOString();
    const created: MonitorRecord = {
      id: state.nextMonitorId++,
      name: name || 'New Endpoint',
      url,
      interval_seconds: Number(body.interval_seconds) || 60,
      timeout_seconds: Number(body.timeout_seconds) || 10,
      expected_status_code: Number(body.expected_status_code) || 200,
      is_active: true,
      consecutive_failures: 0,
      created_at: nowIso,
    };
    state.monitors.push(created);
    const initial = buildInitialChecks(created.id, 175, 0, state.nextCheckId);
    state.nextCheckId = initial.nextId;
    state.checksByMonitor[created.id] = initial.checks;
    saveState(state);
    return created as unknown as T;
  }

  // Match /monitors/:id/checks
  const checksMatch = pathname.match(/^\/monitors\/(\d+)\/checks$/);
  if (method === 'GET' && checksMatch) {
    const id = Number(checksMatch[1]);
    const limit = Number(urlObj.searchParams.get('limit') || 50);
    const list = state.checksByMonitor[id] || [];
    return list.slice(0, limit) as unknown as T;
  }

  // Match /monitors/:id/check
  const triggerMatch = pathname.match(/^\/monitors\/(\d+)\/check$/);
  if (method === 'POST' && triggerMatch) {
    const id = Number(triggerMatch[1]);
    const monitor = state.monitors.find((m) => m.id === id);
    if (!monitor) {
      throw createApiError(404, 'Endpoint not found');
    }
    const simulate = body?.simulate;
    const isSuccess = simulate === 'failure' ? false : true;
    const latency = isSuccess ? Math.round(115 + Math.random() * 140) : null;
    const statusCode = isSuccess ? monitor.expected_status_code : 503;
    const errorMessage = isSuccess ? null : 'HTTP 503: Simulated endpoint outage';
    const nowIso = new Date().toISOString();

    const checkRecord: CheckResultRecord = {
      id: state.nextCheckId++,
      monitor_id: id,
      status_code: statusCode,
      latency_ms: latency,
      is_success: isSuccess,
      error_message: errorMessage,
      checked_at: nowIso,
    };

    const existingChecks = state.checksByMonitor[id] || [];
    state.checksByMonitor[id] = [checkRecord, ...existingChecks].slice(0, 100);

    const openIncident = state.incidents.find(
      (inc) => inc.monitor_id === id && inc.status === 'open'
    );

    if (isSuccess) {
      monitor.consecutive_failures = 0;
      if (openIncident) {
        openIncident.status = 'resolved';
        openIncident.resolved_at = nowIso;
        const evList = state.eventsByIncident[openIncident.id] || [];
        evList.push({
          id: state.nextEventId++,
          incident_id: openIncident.id,
          event_type: 'resolved',
          message: `Endpoint recovered (HTTP ${statusCode} in ${latency}ms).`,
          created_at: nowIso,
        });
        state.eventsByIncident[openIncident.id] = evList;
      }
    } else {
      const failures = (monitor.consecutive_failures || 0) + 1;
      monitor.consecutive_failures = failures;
      if (openIncident) {
        openIncident.latest_error = errorMessage;
        const evList = state.eventsByIncident[openIncident.id] || [];
        evList.push({
          id: state.nextEventId++,
          incident_id: openIncident.id,
          event_type: 'check_failed',
          message: errorMessage || 'Check failed',
          created_at: nowIso,
        });
        state.eventsByIncident[openIncident.id] = evList;
      } else {
        const newIncId = state.nextIncidentId++;
        state.incidents.unshift({
          id: newIncId,
          monitor_id: id,
          title: `${monitor.name} check failure (${errorMessage || 'HTTP Error'})`,
          status: 'open',
          started_at: nowIso,
          resolved_at: null,
          latest_error: errorMessage,
        });
        state.eventsByIncident[newIncId] = [
          {
            id: state.nextEventId++,
            incident_id: newIncId,
            event_type: 'opened',
            message: `Incident opened for ${monitor.name}: ${errorMessage}`,
            created_at: nowIso,
          },
        ];
      }
    }

    saveState(state);
    return checkRecord as unknown as T;
  }

  // Match /monitors/:id (GET, PATCH, DELETE)
  const monitorIdMatch = pathname.match(/^\/monitors\/(\d+)$/);
  if (monitorIdMatch) {
    const id = Number(monitorIdMatch[1]);
    const idx = state.monitors.findIndex((m) => m.id === id);
    if (idx === -1) {
      throw createApiError(404, 'Endpoint not found');
    }

    if (method === 'GET') {
      return state.monitors[idx] as unknown as T;
    }

    if (method === 'PATCH') {
      if (body.url !== undefined) {
        const checkUrl = validateSafeMonitorUrl(String(body.url));
        if (!checkUrl.valid) {
          throw createApiError(422, checkUrl.error || 'Unsafe URL blocked by SSRF guard');
        }
      }
      const current = state.monitors[idx];
      const updated: MonitorRecord = {
        ...current,
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.url !== undefined ? { url: String(body.url).trim() } : {}),
        ...(body.interval_seconds !== undefined
          ? { interval_seconds: Number(body.interval_seconds) }
          : {}),
        ...(body.timeout_seconds !== undefined
          ? { timeout_seconds: Number(body.timeout_seconds) }
          : {}),
        ...(body.expected_status_code !== undefined
          ? { expected_status_code: Number(body.expected_status_code) }
          : {}),
        ...(body.is_active !== undefined ? { is_active: Boolean(body.is_active) } : {}),
      };
      state.monitors[idx] = updated;
      saveState(state);
      return updated as unknown as T;
    }

    if (method === 'DELETE') {
      state.monitors.splice(idx, 1);
      delete state.checksByMonitor[id];
      state.incidents = state.incidents.filter((inc) => inc.monitor_id !== id);
      saveState(state);
      return undefined as unknown as T;
    }
  }

  // GET /dashboard/summary
  if (method === 'GET' && pathname === '/dashboard/summary') {
    const allChecks = Object.values(state.checksByMonitor).flat();
    const totalChecks = allChecks.length;
    const successfulChecks = allChecks.filter((c) => c.is_success).length;
    const failedChecks = totalChecks - successfulChecks;
    const latencies = allChecks
      .filter((c) => c.is_success && typeof c.latency_ms === 'number')
      .map((c) => c.latency_ms as number);

    const summary: DashboardSummary = {
      total_monitors: state.monitors.length,
      active_monitors: state.monitors.filter((m) => m.is_active).length,
      open_incidents: state.incidents.filter((i) => i.status === 'open').length,
      checks_last_24h: totalChecks,
      successful_checks_last_24h: successfulChecks,
      failed_checks_last_24h: failedChecks,
      uptime_percentage_24h: computeUptimePercentage(allChecks),
      latency_ms: computeLatencyPercentiles(latencies),
    };
    return summary as unknown as T;
  }

  // GET /incidents/:id/events
  const incEventsMatch = pathname.match(/^\/incidents\/(\d+)\/events$/);
  if (method === 'GET' && incEventsMatch) {
    const incId = Number(incEventsMatch[1]);
    return (state.eventsByIncident[incId] || []) as unknown as T;
  }

  // GET /incidents
  if (method === 'GET' && pathname === '/incidents') {
    const statusFilter =
      urlObj.searchParams.get('status_filter') || urlObj.searchParams.get('status');
    let list = [...state.incidents];
    if (statusFilter) {
      list = list.filter((inc) => inc.status === statusFilter);
    }
    return list as unknown as T;
  }

  throw createApiError(404, `Unhandled endpoint: ${method} ${pathname}`);
}
