import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSafeMonitorUrl,
  computeLatencyPercentiles,
  computeUptimePercentage,
  classifyMonitorHealth,
  formatIntervalSeconds,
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
  assert.equal(p.p75, 310);
  assert.equal(p.p90, 447);
  assert.equal(p.p99, 447);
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
