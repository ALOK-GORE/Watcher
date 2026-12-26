import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSafeMonitorUrl,
  computeLatencyPercentiles,
  computeUptimePercentage,
  classifyMonitorHealth,
  formatIntervalSeconds,
  filterChecksByWindow,
  computeLatencyTrends,
  computeIncidentDurationMs,
  computeMttrMs,
  formatDurationMs,
  formatChecksToCsv,
  CheckResultRecord,
} from './monitoring';

test('validateSafeMonitorUrl permits public HTTPS and HTTP endpoints', () => {
  assert.deepEqual(validateSafeMonitorUrl('https://api.openstatus.dev/health'), { valid: true });
  assert.deepEqual(validateSafeMonitorUrl('https://vercel.com'), { valid: true });
});

test('validateSafeMonitorUrl blocks SSRF private, loopback, and cloud metadata endpoints', () => {
  const blocked = [
    'http://localhost:8000/health',
    'http://127.0.0.1:5432',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.15/internal',
    'http://192.168.1.1/admin',
    'http://172.20.0.5:6379',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://db.internal/query',
    'ftp://example.com/resource',
    'https://admin:secret@example.com/api',
  ];

  for (const url of blocked) {
    const res = validateSafeMonitorUrl(url);
    assert.equal(res.valid, false, `Expected URL to be blocked: ${url}`);
    assert.ok(res.error && res.error.length > 0);
  }
});

test('computeLatencyPercentiles calculates P50, P75, P90, P95, P99 accurately', () => {
  const empty = computeLatencyPercentiles([]);
  assert.equal(empty.p50, null);
  assert.equal(empty.p99, null);

  const sample = [110, 150, 180, 210, 240, 274, 310, 397, 447, 1062];
  const p = computeLatencyPercentiles(sample);
  assert.equal(p.p50, 240);
  assert.equal(p.p75, 397);
  assert.equal(p.p90, 447);
  assert.equal(p.p95, 1062);
  assert.equal(p.p99, 1062);
});

test('computeUptimePercentage returns null for empty checks and accurate 2-decimal percentage', () => {
  assert.equal(computeUptimePercentage([]), null);
  assert.equal(
    computeUptimePercentage([{ is_success: true }, { is_success: true }, { is_success: false }]),
    66.67
  );
  assert.equal(
    computeUptimePercentage([{ is_success: true }, { is_success: true }]),
    100
  );
});

test('classifyMonitorHealth distinguishes up, degraded, down, and paused states', () => {
  assert.equal(classifyMonitorHealth({ is_active: false }, []), 'paused');
  assert.equal(
    classifyMonitorHealth(
      { is_active: true },
      [
        {
          id: 1,
          monitor_id: 1,
          is_success: true,
          status_code: 200,
          latency_ms: 185,
          error_message: null,
          checked_at: new Date().toISOString(),
        },
      ],
      false
    ),
    'up'
  );
  assert.equal(
    classifyMonitorHealth(
      { is_active: true },
      [
        {
          id: 2,
          monitor_id: 1,
          is_success: true,
          status_code: 200,
          latency_ms: 820,
          error_message: null,
          checked_at: new Date().toISOString(),
        },
      ],
      false
    ),
    'degraded'
  );
  assert.equal(
    classifyMonitorHealth(
      { is_active: true },
      [
        {
          id: 3,
          monitor_id: 1,
          is_success: false,
          status_code: 503,
          latency_ms: 1400,
          error_message: 'Expected HTTP 200, received HTTP 503',
          checked_at: new Date().toISOString(),
        },
      ],
      true
    ),
    'down'
  );
});

test('formatIntervalSeconds formats seconds, minutes, and hours cleanly', () => {
  assert.equal(formatIntervalSeconds(30), '30s');
  assert.equal(formatIntervalSeconds(60), '1m');
  assert.equal(formatIntervalSeconds(900), '15m');
  assert.equal(formatIntervalSeconds(3600), '1h');
});

test('filterChecksByWindow filters 24h, 7d, and all history windows accurately', () => {
  const now = Date.UTC(2026, 11, 13, 12, 0, 0);
  const makeCheck = (id: number, hoursAgo: number): CheckResultRecord => ({
    id,
    monitor_id: 1,
    is_success: true,
    status_code: 200,
    latency_ms: 150,
    error_message: null,
    checked_at: new Date(now - hoursAgo * 3600 * 1000).toISOString(),
  });
  const checks = [makeCheck(1, 2), makeCheck(2, 36), makeCheck(3, 240)];
  assert.equal(filterChecksByWindow(checks, '24h', now).length, 1);
  assert.equal(filterChecksByWindow(checks, '7d', now).length, 2);
  assert.equal(filterChecksByWindow(checks, 'all', now).length, 3);
});

test('computeLatencyTrends calculates percentage delta between baseline and recent halves', () => {
  const baseTime = Date.UTC(2026, 11, 13, 10, 0, 0);
  const sample: CheckResultRecord[] = [
    { id: 1, monitor_id: 1, is_success: true, status_code: 200, latency_ms: 100, error_message: null, checked_at: new Date(baseTime).toISOString() },
    { id: 2, monitor_id: 1, is_success: true, status_code: 200, latency_ms: 100, error_message: null, checked_at: new Date(baseTime + 60000).toISOString() },
    { id: 3, monitor_id: 1, is_success: true, status_code: 200, latency_ms: 120, error_message: null, checked_at: new Date(baseTime + 120000).toISOString() },
    { id: 4, monitor_id: 1, is_success: true, status_code: 200, latency_ms: 120, error_message: null, checked_at: new Date(baseTime + 180000).toISOString() },
  ];
  const trends = computeLatencyTrends(sample);
  assert.equal(trends.p50, 20);
  assert.equal(trends.p95, 20);

  const tooFew = computeLatencyTrends(sample.slice(0, 2));
  assert.equal(tooFew.p50, null);
});

test('computeIncidentDurationMs, computeMttrMs, and formatDurationMs compute SRE metrics accurately', () => {
  const incidents = [
    {
      status: 'resolved' as const,
      started_at: '2026-12-13T10:00:00.000Z',
      resolved_at: '2026-12-13T10:10:00.000Z',
    },
    {
      status: 'resolved' as const,
      started_at: '2026-12-13T11:00:00.000Z',
      resolved_at: '2026-12-13T11:20:00.000Z',
    },
    {
      status: 'open' as const,
      started_at: '2026-12-13T12:00:00.000Z',
      resolved_at: null,
    },
  ];
  assert.equal(computeIncidentDurationMs(incidents[0]), 600000);
  assert.equal(computeMttrMs(incidents), 900000);
  assert.equal(formatDurationMs(45000), '45s');
  assert.equal(formatDurationMs(900000), '15m');
  assert.equal(formatDurationMs(860000), '14m 20s');
  assert.equal(formatDurationMs(5400000), '1h 30m');
});

test('formatChecksToCsv produces RFC 4180 escaped CSV output', () => {
  const csv = formatChecksToCsv(
    [
      {
        id: 7,
        monitor_id: 1,
        is_success: false,
        status_code: 503,
        latency_ms: 412.5,
        error_message: 'Expected HTTP 200, received "503"',
        checked_at: '2026-12-13T12:00:00.000Z',
      },
    ],
    'Payments, Core API'
  );
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], 'monitor,check_id,checked_at,is_success,status_code,latency_ms,error_message');
  assert.equal(
    lines[1],
    '"Payments, Core API",7,2026-12-13T12:00:00.000Z,false,503,412.5,"Expected HTTP 200, received ""503"""'
  );
});

