/**
 * Pure domain logic for Watcher API Monitoring & Incident Management.
 * Shared across backend API routes, unit tests, and frontend analytics.
 */

export interface UserRecord {
  id: number;
  email: string;
  is_active: boolean;
}

export interface MonitorRecord {
  id: number;
  name: string;
  url: string;
  interval_seconds: number;
  timeout_seconds: number;
  expected_status_code: number;
  is_active: boolean;
  consecutive_failures?: number;
  created_at: string;
}

export interface CheckResultRecord {
  id: number;
  monitor_id: number;
  is_success: boolean;
  status_code: number | null;
  latency_ms: number | null;
  error_message: string | null;
  checked_at: string;
}

export interface IncidentRecord {
  id: number;
  monitor_id: number;
  title: string;
  status: 'open' | 'resolved';
  started_at: string;
  resolved_at: string | null;
  latest_error: string | null;
}

export interface IncidentEventRecord {
  id: number;
  incident_id: number;
  event_type: 'opened' | 'resolved' | 'degraded' | 'check_failed';
  message: string;
  created_at: string;
}

export interface LatencyPercentiles {
  p50: number | null;
  p75: number | null;
  p90: number | null;
  p95: number | null;
  p99: number | null;
}

export interface DashboardSummary {
  total_monitors: number;
  active_monitors: number;
  open_incidents: number;
  checks_last_24h: number;
  successful_checks_last_24h: number;
  failed_checks_last_24h: number;
  uptime_percentage_24h: number | null;
  latency_ms: LatencyPercentiles;
}

export type MonitorHealthState = 'up' | 'down' | 'degraded' | 'paused';

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  '100.100.100.200',
  '0.0.0.0',
  '127.0.0.1',
  '::1',
  '[::1]',
]);

const BLOCKED_SUFFIXES = ['.local', '.internal', '.localhost', '.lan', '.home', '.corp'];

/**
 * Validates that a URL is HTTP/HTTPS and does not target private, loopback,
 * link-local, or cloud metadata endpoints (SSRF protection).
 */
export function validateSafeMonitorUrl(rawUrl: string): { valid: boolean; error?: string } {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: false, error: 'URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, error: 'Invalid URL format. Include http:// or https://.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only http:// and https:// protocols are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Embedded credentials in URLs are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) {
    return { valid: false, error: 'URL must specify a valid hostname.' };
  }

  if (BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    return {
      valid: false,
      error: `SSRF Protection: Host '${host}' is blocked (loopback, internal, or metadata endpoint).`,
    };
  }

  // Check literal IPv4 ranges: 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((o) => o < 0 || o > 255)) {
      return { valid: false, error: 'Invalid IPv4 address.' };
    }
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      a >= 224
    ) {
      return {
        valid: false,
        error: `SSRF Protection: Private or reserved IPv4 '${host}' is not allowed.`,
      };
    }
  }

  // Check IPv6 loopback/unique-local/link-local
  const cleanIpv6 = host.replace(/^\[|\]$/g, '');
  if (
    cleanIpv6 === '::1' ||
    cleanIpv6 === '::' ||
    cleanIpv6.startsWith('fe80:') ||
    cleanIpv6.startsWith('fc00:') ||
    cleanIpv6.startsWith('fd00:')
  ) {
    return {
      valid: false,
      error: `SSRF Protection: Private or loopback IPv6 '${host}' is not allowed.`,
    };
  }

  return { valid: true };
}

/**
 * Computes approximate nearest-rank latency percentiles matching Watcher's FastAPI dashboard route.
 */
export function computeLatencyPercentiles(latencies: number[]): LatencyPercentiles {
  const valid = latencies.filter((n) => typeof n === 'number' && !Number.isNaN(n)).sort((a, b) => a - b);
  if (valid.length === 0) {
    return { p50: null, p75: null, p90: null, p95: null, p99: null };
  }

  const pick = (p: number): number => {
    const index = Math.min(valid.length - 1, Math.floor((valid.length - 1) * p));
    return Math.round(valid[index] * 100) / 100;
  };

  return {
    p50: pick(0.5),
    p75: pick(0.75),
    p90: pick(0.9),
    p95: pick(0.95),
    p99: pick(0.99),
  };
}

/**
 * Computes 24-hour uptime percentage from check results.
 */
export function computeUptimePercentage(checks: Pick<CheckResultRecord, 'is_success'>[]): number | null {
  if (!checks.length) return null;
  const successful = checks.filter((c) => c.is_success).length;
  return Math.round((successful / checks.length) * 10000) / 100;
}

/**
 * Determines the current operational state of a monitor based on active flag,
 * recent check history, and latency threshold (degraded if > 650ms).
 */
export function classifyMonitorHealth(
  monitor: Pick<MonitorRecord, 'is_active'>,
  recentChecks: CheckResultRecord[],
  hasOpenIncident: boolean = false
): MonitorHealthState {
  if (!monitor.is_active) {
    return 'paused';
  }
  if (hasOpenIncident) {
    return 'down';
  }
  if (!recentChecks.length) {
    return 'up';
  }
  const latest = recentChecks[0];
  if (!latest.is_success) {
    return 'down';
  }
  if (latest.latency_ms !== null && latest.latency_ms > 650) {
    return 'degraded';
  }
  return 'up';
}

/**
 * Formats interval seconds into concise human strings (e.g. "30s", "1m", "15m", "1h").
 */
export function formatIntervalSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const mins = Math.round(seconds / 60);
    return `${mins}m`;
  }
  const hours = Math.round(seconds / 3600);
  return `${hours}h`;
}
