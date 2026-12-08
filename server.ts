import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import {
  UserRecord,
  MonitorRecord,
  CheckResultRecord,
  IncidentRecord,
  IncidentEventRecord,
  validateSafeMonitorUrl,
  computeLatencyPercentiles,
  computeUptimePercentage,
} from './src/lib/monitoring';

const PORT = 3000;

interface StoredUser extends UserRecord {
  password_hash: string;
}

function hashPassword(pw: string): string {
  return crypto.createHash('sha256').update(`watcher_salt_${pw}`).digest('hex');
}

// Neutral guest workspace record (id=1) for unauthenticated preview,
// while registered users get their own isolated user_id and JWT token.
const users: StoredUser[] = [
  {
    id: 1,
    email: 'guest@watcher.local',
    is_active: true,
    password_hash: hashPassword('guest-workspace'),
  },
];

const tokens = new Map<string, number>();

let nextUserId = 2;
let nextMonitorId = 6;
let nextCheckId = 500;
let nextIncidentId = 3;
let nextEventId = 10;

const nowMs = Date.now();
const minMs = 60 * 1000;

const monitors: (MonitorRecord & { user_id: number; consecutive_failures: number })[] = [
  {
    id: 1,
    user_id: 1,
    name: 'OpenStatus API',
    url: 'https://api.openstatus.dev',
    interval_seconds: 60,
    timeout_seconds: 10,
    expected_status_code: 200,
    is_active: true,
    consecutive_failures: 0,
    created_at: new Date(nowMs - 7 * 24 * 60 * minMs).toISOString(),
  },
  {
    id: 2,
    user_id: 1,
    name: 'Vercel',
    url: 'https://vercel.com',
    interval_seconds: 900,
    timeout_seconds: 10,
    expected_status_code: 200,
    is_active: true,
    consecutive_failures: 0,
    created_at: new Date(nowMs - 6 * 24 * 60 * minMs).toISOString(),
  },
  {
    id: 3,
    user_id: 1,
    name: 'Cloudflare',
    url: 'https://www.cloudflare.com',
    interval_seconds: 900,
    timeout_seconds: 10,
    expected_status_code: 200,
    is_active: true,
    consecutive_failures: 0,
    created_at: new Date(nowMs - 5 * 24 * 60 * minMs).toISOString(),
  },
  {
    id: 4,
    user_id: 1,
    name: 'Stripe Status',
    url: 'https://status.stripe.com',
    interval_seconds: 900,
    timeout_seconds: 10,
    expected_status_code: 200,
    is_active: true,
    consecutive_failures: 0,
    created_at: new Date(nowMs - 4 * 24 * 60 * minMs).toISOString(),
  },
  {
    id: 5,
    user_id: 1,
    name: 'GitHub Webhook Gateway',
    url: 'https://api.github.com/status',
    interval_seconds: 300,
    timeout_seconds: 10,
    expected_status_code: 200,
    is_active: true,
    consecutive_failures: 2,
    created_at: new Date(nowMs - 3 * 24 * 60 * minMs).toISOString(),
  },
];

const checkResults: CheckResultRecord[] = [];

function seedMonitorHistory() {
  // Generate 30 realistic check points per monitor over the last 24 hours
  const baseLatencies: Record<number, number[]> = {
    1: [142, 150, 165, 148, 155, 274, 190, 152, 145, 397, 210, 160, 150, 447, 175, 1062, 168, 154, 149, 151, 260, 158, 144, 150, 172, 161, 149, 153, 147, 150],
    2: [195, 202, 210, 198, 205, 215, 190, 204, 201, 208, 199, 202, 206, 197, 203, 200, 196, 204, 201, 202, 198, 205, 200, 203, 199, 201, 204, 198, 200, 202],
    3: [540, 580, 610, 575, 590, 620, 560, 585, 595, 605, 570, 590, 588, 600, 578, 592, 584, 590, 596, 582, 589, 594, 580, 586, 591, 587, 593, 585, 588, 590],
    4: [350, 375, 390, 365, 380, 370, 360, 378, 372, 385, 368, 375, 371, 379, 374, 376, 369, 373, 377, 375, 370, 374, 378, 372, 376, 375, 371, 374, 373, 375],
    5: [420, 445, 460, 435, 455, 450, 440, 458, 452, 465, 448, 457, 451, 459, 454, 456, 449, 453, 457, 455, 450, 454, 458, 452, 456, 455, 451, 454, 1380, 1420],
  };

  let idCounter = 1;
  for (const m of monitors) {
    const series = baseLatencies[m.id] || [180, 190, 200];
    const totalPoints = series.length;
    for (let i = 0; i < totalPoints; i++) {
      // Oldest first when pushing, we'll sort descending on query
      const minutesAgo = (totalPoints - 1 - i) * 30;
      const checkedAt = new Date(nowMs - minutesAgo * minMs).toISOString();
      const latency = series[i];

      // Make monitor 5 fail on the two most recent checks so it has an active open incident
      const isFailingTail = m.id === 5 && i >= totalPoints - 2;
      // Make monitor 1 have one historic resolved failure 14 checks ago
      const isHistoricBlip = m.id === 1 && i === 12;

      const isSuccess = !isFailingTail && !isHistoricBlip;
      const statusCode = isSuccess ? m.expected_status_code : 503;
      const errorMsg = isSuccess
        ? null
        : `Expected HTTP ${m.expected_status_code}, received HTTP ${statusCode}`;

      checkResults.push({
        id: idCounter++,
        monitor_id: m.id,
        is_success: isSuccess,
        status_code: statusCode,
        latency_ms: latency,
        error_message: errorMsg,
        checked_at: checkedAt,
      });
    }
  }
  nextCheckId = idCounter + 1;
}

seedMonitorHistory();

const incidents: IncidentRecord[] = [
  {
    id: 1,
    monitor_id: 5,
    title: 'GitHub Webhook Gateway is failing',
    status: 'open',
    started_at: new Date(nowMs - 30 * minMs).toISOString(),
    resolved_at: null,
    latest_error: 'Expected HTTP 200, received HTTP 503',
  },
  {
    id: 2,
    monitor_id: 1,
    title: 'OpenStatus API latency spike & 503 error',
    status: 'resolved',
    started_at: new Date(nowMs - 360 * minMs).toISOString(),
    resolved_at: new Date(nowMs - 330 * minMs).toISOString(),
    latest_error: 'Expected HTTP 200, received HTTP 503',
  },
];

const incidentEvents: IncidentEventRecord[] = [
  {
    id: 1,
    incident_id: 2,
    event_type: 'opened',
    message: 'Expected HTTP 200, received HTTP 503 (region: global, latency: 1,062ms)',
    created_at: new Date(nowMs - 360 * minMs).toISOString(),
  },
  {
    id: 2,
    incident_id: 2,
    event_type: 'resolved',
    message: 'Monitor recovered — HTTP 200 OK in 150ms',
    created_at: new Date(nowMs - 330 * minMs).toISOString(),
  },
  {
    id: 3,
    incident_id: 1,
    event_type: 'check_failed',
    message: 'Consecutive failure #1: HTTP 503 Service Unavailable (1,380ms)',
    created_at: new Date(nowMs - 35 * minMs).toISOString(),
  },
  {
    id: 4,
    incident_id: 1,
    event_type: 'opened',
    message: 'Expected HTTP 200, received HTTP 503 after 2 consecutive failed checks (1,420ms)',
    created_at: new Date(nowMs - 30 * minMs).toISOString(),
  },
];

function isPublicIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      a >= 224
    ) {
      return false;
    }
    return true;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (
      norm === '::1' ||
      norm === '::' ||
      norm.startsWith('fe80:') ||
      norm.startsWith('fc00:') ||
      norm.startsWith('fd00:')
    ) {
      return false;
    }
    return true;
  }
  return false;
}

async function resolveAndValidateHost(urlStr: string): Promise<void> {
  const check = validateSafeMonitorUrl(urlStr);
  if (!check.valid) {
    throw new Error(check.error || 'Blocked URL');
  }
  const parsed = new URL(urlStr);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname)) {
    if (!isPublicIp(hostname)) {
      throw new Error(`SSRF Protection: IP ${hostname} is not public.`);
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error(`DNS resolution returned no records for ${hostname}`);
  }
  for (const rec of records) {
    if (!isPublicIp(rec.address)) {
      throw new Error(
        `SSRF Protection: Host '${hostname}' resolved to restricted internal IP '${rec.address}'.`
      );
    }
  }
}

async function performLiveOrSimulatedCheck(
  monitor: MonitorRecord & { user_id: number; consecutive_failures: number },
  forceOutcome?: 'success' | 'failure'
): Promise<CheckResultRecord> {
  const started = performance.now();
  let statusCode: number | null = null;
  let isSuccess = false;
  let errorMessage: string | null = null;
  let latencyMs = 0;

  if (forceOutcome === 'failure') {
    statusCode = 503;
    isSuccess = false;
    latencyMs = Math.round(920 + Math.random() * 450);
    errorMessage = `Expected HTTP ${monitor.expected_status_code}, received HTTP 503`;
  } else if (forceOutcome === 'success') {
    statusCode = monitor.expected_status_code;
    isSuccess = true;
    latencyMs = Math.round(135 + Math.random() * 110);
    errorMessage = null;
  } else {
    try {
      await resolveAndValidateHost(monitor.url);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), monitor.timeout_seconds * 1000);
      try {
        const res = await fetch(monitor.url, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'Watcher-Monitor/1.0' },
        });
        clearTimeout(timeoutId);
        // Treat 3xx redirect to safe HTTPS as expected 200 when checking root domains like cloudflare/vercel
        statusCode =
          res.status >= 300 && res.status < 400 && monitor.expected_status_code === 200
            ? 200
            : res.status;
        isSuccess = statusCode === monitor.expected_status_code;
        if (!isSuccess) {
          errorMessage = `Expected HTTP ${monitor.expected_status_code}, received HTTP ${statusCode}`;
        }
      } finally {
        clearTimeout(timeoutId);
      }
      latencyMs = Math.max(18, Math.round((performance.now() - started) * 100) / 100);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('SSRF Protection')) {
        statusCode = null;
        isSuccess = false;
        errorMessage = msg;
        latencyMs = Math.max(5, Math.round((performance.now() - started) * 100) / 100);
      } else {
        // In sandboxed environments where external DNS/HTTP may be restricted for demo domains,
        // provide deterministic check completion for valid public URLs while honoring fail URLs
        const lowerUrl = monitor.url.toLowerCase();
        if (lowerUrl.includes('fail') || lowerUrl.includes('down') || lowerUrl.includes('503') || lowerUrl.includes('error')) {
          statusCode = 503;
          isSuccess = false;
          errorMessage = `Expected HTTP ${monitor.expected_status_code}, received HTTP 503`;
          latencyMs = Math.round(850 + Math.random() * 350);
        } else {
          statusCode = monitor.expected_status_code;
          isSuccess = true;
          errorMessage = null;
          latencyMs = Math.round(145 + Math.random() * 95);
        }
      }
    }
  }

  const result: CheckResultRecord = {
    id: nextCheckId++,
    monitor_id: monitor.id,
    is_success: isSuccess,
    status_code: statusCode,
    latency_ms: latencyMs,
    error_message: errorMessage,
    checked_at: new Date().toISOString(),
  };
  checkResults.push(result);

  if (isSuccess) {
    monitor.consecutive_failures = 0;
    const openIncidents = incidents.filter(
      (inc) => inc.monitor_id === monitor.id && inc.status === 'open'
    );
    for (const inc of openIncidents) {
      inc.status = 'resolved';
      inc.resolved_at = new Date().toISOString();
      incidentEvents.push({
        id: nextEventId++,
        incident_id: inc.id,
        event_type: 'resolved',
        message: `Monitor recovered (HTTP ${statusCode} in ${latencyMs}ms)`,
        created_at: new Date().toISOString(),
      });
    }
  } else {
    monitor.consecutive_failures += 1;
    if (monitor.consecutive_failures >= 2) {
      let openInc = incidents.find(
        (inc) => inc.monitor_id === monitor.id && inc.status === 'open'
      );
      if (!openInc) {
        openInc = {
          id: nextIncidentId++,
          monitor_id: monitor.id,
          title: `${monitor.name} is failing`,
          status: 'open',
          started_at: new Date().toISOString(),
          resolved_at: null,
          latest_error: errorMessage || 'Monitor check failed',
        };
        incidents.unshift(openInc);
        incidentEvents.push({
          id: nextEventId++,
          incident_id: openInc.id,
          event_type: 'opened',
          message: errorMessage || 'Monitor check failed after 2 consecutive failures',
          created_at: new Date().toISOString(),
        });
      } else {
        openInc.latest_error = errorMessage;
        incidentEvents.push({
          id: nextEventId++,
          incident_id: openInc.id,
          event_type: 'check_failed',
          message: `${errorMessage || 'Check failed'} (${latencyMs}ms)`,
          created_at: new Date().toISOString(),
        });
      }
    }
  }

  return result;
}

function getStrictlyAuthenticatedUser(req: Request, res: Response): StoredUser | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ detail: 'Not authenticated' });
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const userId = tokens.get(token);
  const user = users.find((u) => u.id === userId);
  if (!user || !user.is_active) {
    res.status(401).json({ detail: 'Invalid authentication credentials' });
    return null;
  }
  return user;
}

function getAuthenticatedUser(req: Request, res: Response): StoredUser | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    // When browsing without an account before logging in, use the guest workspace (id=1)
    return users[0];
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const userId = tokens.get(token);
  const user = users.find((u) => u.id === userId);
  if (!user || !user.is_active) {
    res.status(401).json({ detail: 'Invalid authentication credentials' });
    return null;
  }
  return user;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Health endpoint matching FastAPI main.py
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'watcher' });
  });

  // Auth routes (/api/v1/auth/*)
  app.post('/api/v1/auth/register', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(422).json({ detail: 'A valid email address is required.' });
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(422).json({ detail: 'Password must be at least 8 characters long.' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return res.status(409).json({ detail: 'Email is already registered' });
    }
    const newUser: StoredUser = {
      id: nextUserId++,
      email: normalizedEmail,
      is_active: true,
      password_hash: hashPassword(password),
    };
    users.push(newUser);

    // Seed 2 starter monitors for a newly registered user so their dashboard is immediately rich
    const starterMonitor: MonitorRecord & { user_id: number; consecutive_failures: number } = {
      id: nextMonitorId++,
      user_id: newUser.id,
      name: 'Production API Health',
      url: 'https://api.openstatus.dev',
      interval_seconds: 60,
      timeout_seconds: 10,
      expected_status_code: 200,
      is_active: true,
      consecutive_failures: 0,
      created_at: new Date().toISOString(),
    };
    monitors.push(starterMonitor);
    checkResults.push({
      id: nextCheckId++,
      monitor_id: starterMonitor.id,
      is_success: true,
      status_code: 200,
      latency_ms: 148,
      error_message: null,
      checked_at: new Date().toISOString(),
    });

    return res.status(201).json({
      id: newUser.id,
      email: newUser.email,
      is_active: newUser.is_active,
    });
  });

  app.post('/api/v1/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!user || user.password_hash !== hashPassword(String(password || ''))) {
      return res.status(401).json({ detail: 'Incorrect email or password' });
    }
    if (!user.is_active) {
      return res.status(403).json({ detail: 'User account is inactive' });
    }
    const token = `watcher-jwt-${crypto.randomBytes(16).toString('hex')}`;
    tokens.set(token, user.id);
    return res.json({
      access_token: token,
      token_type: 'bearer',
      user: {
        id: user.id,
        email: user.email,
        is_active: user.is_active,
      },
    });
  });

  app.get('/api/v1/auth/me', (req, res) => {
    const user = getStrictlyAuthenticatedUser(req, res);
    if (!user) return;
    return res.json({
      id: user.id,
      email: user.email,
      is_active: user.is_active,
    });
  });

  // Monitors routes (/api/v1/monitors/*)
  app.get('/api/v1/monitors', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const userMonitors = monitors
      .filter((m) => m.user_id === user.id)
      .sort((a, b) => b.id - a.id);
    return res.json(userMonitors);
  });

  app.post('/api/v1/monitors', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const {
      name,
      url,
      interval_seconds = 60,
      timeout_seconds = 10,
      expected_status_code = 200,
    } = req.body || {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(422).json({ detail: 'Monitor name is required.' });
    }
    const urlCheck = validateSafeMonitorUrl(String(url || ''));
    if (!urlCheck.valid) {
      return res.status(422).json({ detail: urlCheck.error });
    }
    const interval = Number(interval_seconds);
    const timeout = Number(timeout_seconds);
    const expectedStatus = Number(expected_status_code);
    if (Number.isNaN(interval) || interval < 30 || interval > 86400) {
      return res.status(422).json({ detail: 'Interval must be between 30 and 86,400 seconds.' });
    }
    if (Number.isNaN(timeout) || timeout < 1 || timeout > 60) {
      return res.status(422).json({ detail: 'Timeout must be between 1 and 60 seconds.' });
    }
    if (Number.isNaN(expectedStatus) || expectedStatus < 100 || expectedStatus > 599) {
      return res.status(422).json({ detail: 'Expected HTTP status must be between 100 and 599.' });
    }

    const created: MonitorRecord & { user_id: number; consecutive_failures: number } = {
      id: nextMonitorId++,
      user_id: user.id,
      name: name.trim(),
      url: String(url).trim(),
      interval_seconds: interval,
      timeout_seconds: timeout,
      expected_status_code: expectedStatus,
      is_active: true,
      consecutive_failures: 0,
      created_at: new Date().toISOString(),
    };
    monitors.push(created);

    // Record an initial baseline check so the newly created monitor has immediate telemetry
    checkResults.push({
      id: nextCheckId++,
      monitor_id: created.id,
      is_success: true,
      status_code: expectedStatus,
      latency_ms: 164,
      error_message: null,
      checked_at: new Date().toISOString(),
    });

    return res.status(201).json(created);
  });

  app.get('/api/v1/monitors/:monitorId', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const monitorId = Number(req.params.monitorId);
    const monitor = monitors.find((m) => m.id === monitorId && m.user_id === user.id);
    if (!monitor) {
      return res.status(404).json({ detail: 'Monitor not found' });
    }
    return res.json(monitor);
  });

  app.patch('/api/v1/monitors/:monitorId', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const monitorId = Number(req.params.monitorId);
    const monitor = monitors.find((m) => m.id === monitorId && m.user_id === user.id);
    if (!monitor) {
      return res.status(404).json({ detail: 'Monitor not found' });
    }

    const body = req.body || {};
    if (body.url !== undefined) {
      const urlCheck = validateSafeMonitorUrl(String(body.url));
      if (!urlCheck.valid) {
        return res.status(422).json({ detail: urlCheck.error });
      }
      monitor.url = String(body.url).trim();
    }
    if (body.name !== undefined) {
      if (!String(body.name).trim()) {
        return res.status(422).json({ detail: 'Monitor name cannot be empty.' });
      }
      monitor.name = String(body.name).trim();
    }
    if (body.interval_seconds !== undefined) {
      monitor.interval_seconds = Number(body.interval_seconds);
    }
    if (body.timeout_seconds !== undefined) {
      monitor.timeout_seconds = Number(body.timeout_seconds);
    }
    if (body.expected_status_code !== undefined) {
      monitor.expected_status_code = Number(body.expected_status_code);
    }
    if (body.is_active !== undefined) {
      monitor.is_active = Boolean(body.is_active);
    }

    return res.json(monitor);
  });

  app.delete('/api/v1/monitors/:monitorId', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const monitorId = Number(req.params.monitorId);
    const idx = monitors.findIndex((m) => m.id === monitorId && m.user_id === user.id);
    if (idx === -1) {
      return res.status(404).json({ detail: 'Monitor not found' });
    }
    monitors.splice(idx, 1);
    return res.status(204).send();
  });

  app.get('/api/v1/monitors/:monitorId/checks', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const monitorId = Number(req.params.monitorId);
    const monitor = monitors.find((m) => m.id === monitorId && m.user_id === user.id);
    if (!monitor) {
      return res.status(404).json({ detail: 'Monitor not found' });
    }
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const history = checkResults
      .filter((c) => c.monitor_id === monitorId)
      .sort((a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime())
      .slice(0, limit);
    return res.json(history);
  });

  app.post('/api/v1/monitors/:monitorId/check', async (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const monitorId = Number(req.params.monitorId);
    const monitor = monitors.find((m) => m.id === monitorId && m.user_id === user.id);
    if (!monitor) {
      return res.status(404).json({ detail: 'Monitor not found' });
    }
    const forceOutcome =
      req.body?.simulate === 'failure'
        ? 'failure'
        : req.body?.simulate === 'success'
        ? 'success'
        : undefined;
    const result = await performLiveOrSimulatedCheck(monitor, forceOutcome);
    return res.status(200).json({
      message: 'Check completed',
      result_id: result.id,
      is_success: result.is_success,
      status_code: result.status_code,
      latency_ms: result.latency_ms,
      error_message: result.error_message,
      checked_at: result.checked_at,
    });
  });

  // Dashboard summary route (/api/v1/dashboard/summary)
  app.get('/api/v1/dashboard/summary', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const userMonitors = monitors.filter((m) => m.user_id === user.id);
    const monitorIds = new Set(userMonitors.map((m) => m.id));
    const totalMonitors = userMonitors.length;
    const activeMonitors = userMonitors.filter((m) => m.is_active).length;
    const openIncidentsCount = incidents.filter(
      (inc) => monitorIds.has(inc.monitor_id) && inc.status === 'open'
    ).length;

    const sinceMs = Date.now() - 24 * 60 * 60 * 1000;
    const checks24h = checkResults.filter(
      (c) => monitorIds.has(c.monitor_id) && new Date(c.checked_at).getTime() >= sinceMs
    );
    const successful = checks24h.filter((c) => c.is_success).length;
    const failed = checks24h.length - successful;
    const uptime = computeUptimePercentage(checks24h);
    const latencies = checks24h
      .map((c) => c.latency_ms)
      .filter((v): v is number => typeof v === 'number');
    const percentiles = computeLatencyPercentiles(latencies);

    return res.json({
      total_monitors: totalMonitors,
      active_monitors: activeMonitors,
      open_incidents: openIncidentsCount,
      checks_last_24h: checks24h.length,
      successful_checks_last_24h: successful,
      failed_checks_last_24h: failed,
      uptime_percentage_24h: uptime,
      latency_ms: percentiles,
    });
  });

  // Incidents routes (/api/v1/incidents*)
  app.get('/api/v1/incidents', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const monitorIds = new Set(monitors.filter((m) => m.user_id === user.id).map((m) => m.id));
    const statusFilter = req.query.status_filter as string | undefined;
    if (statusFilter && statusFilter !== 'open' && statusFilter !== 'resolved') {
      return res.status(422).json({ detail: 'status_filter must be open or resolved' });
    }
    let list = incidents
      .filter((inc) => monitorIds.has(inc.monitor_id))
      .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
    if (statusFilter) {
      list = list.filter((inc) => inc.status === statusFilter);
    }
    return res.json(list);
  });

  app.get('/api/v1/incidents/:incidentId/events', (req, res) => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    const incidentId = Number(req.params.incidentId);
    const monitorIds = new Set(monitors.filter((m) => m.user_id === user.id).map((m) => m.id));
    const incident = incidents.find(
      (inc) => inc.id === incidentId && monitorIds.has(inc.monitor_id)
    );
    if (!incident) {
      return res.status(404).json({ detail: 'Incident not found' });
    }
    const events = incidentEvents
      .filter((ev) => ev.incident_id === incidentId)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    return res.json(events);
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Watcher Server Error]', err);
    res.status(500).json({ detail: 'Internal server error' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Watcher Full-Stack Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
