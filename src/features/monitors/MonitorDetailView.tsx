import React, { useState } from 'react';
import {
  ArrowLeft,
  Clock,
  AlertCircle,
  TrendingDown,
  Activity,
  Play,
  Edit3,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Flame,
  Send,
  Download,
} from 'lucide-react';
import {
  MonitorRecord,
  CheckResultRecord,
  IncidentRecord,
  TelemetryTimeWindow,
  computeLatencyPercentiles,
  computeLatencyTrends,
  computeUptimePercentage,
  filterChecksByWindow,
  formatChecksToCsv,
  formatIntervalSeconds,
} from '../../lib/monitoring';
import { TelemetryCharts } from '../../components/charts/TelemetryCharts';

interface MonitorDetailViewProps {
  monitor: MonitorRecord;
  checks: CheckResultRecord[];
  incidents: IncidentRecord[];
  onBack: () => void;
  onRunCheck: (monitorId: number) => Promise<void>;
  onEdit: (monitor: MonitorRecord) => void;
  onDelete: (monitorId: number) => Promise<void>;
}

export const MonitorDetailView: React.FC<MonitorDetailViewProps> = ({
  monitor,
  checks,
  incidents,
  onBack,
  onRunCheck,
  onEdit,
  onDelete,
}) => {
  const [checking, setChecking] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedWindow, setSelectedWindow] = useState<TelemetryTimeWindow>('24h');

  const filteredChecks = filterChecksByWindow(checks, selectedWindow);

  const uptimePct = computeUptimePercentage(filteredChecks);
  const failsCount = filteredChecks.filter((c) => !c.is_success).length;
  const degradedCount = filteredChecks.filter(
    (c) => c.is_success && (c.latency_ms ?? 0) > 650
  ).length;
  const latencies = filteredChecks
    .map((c) => c.latency_ms)
    .filter((v): v is number => typeof v === 'number');
  const percentiles = computeLatencyPercentiles(latencies);
  const trends = computeLatencyTrends(filteredChecks);

  const monitorIncidents = incidents.filter((inc) => inc.monitor_id === monitor.id);

  const handleTriggerCheck = async () => {
    setChecking(true);
    try {
      await onRunCheck(monitor.id);
    } finally {
      setChecking(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(monitor.id);
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  const handleExportCsv = () => {
    const csv = formatChecksToCsv(filteredChecks, monitor.name);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = monitor.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'monitor';
    link.href = url;
    link.download = `${slug}-telemetry-${selectedWindow}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const timelineRows: Array<{
    id: string;
    type: 'incident_created' | 'monitor_failed' | 'monitor_recovered' | 'monitor_degraded' | 'check_ok';
    label: string;
    tokens: Array<{ k: string; v: string }>;
    timestamp: string;
  }> = [];

  for (const inc of monitorIncidents) {
    timelineRows.push({
      id: `inc-open-${inc.id}`,
      type: 'incident_created',
      label: 'Incident Created',
      tokens: [
        { k: 'status', v: inc.status },
        { k: 'error', v: inc.latest_error || 'Check failure threshold reached' },
      ],
      timestamp: inc.started_at,
    });
    if (inc.resolved_at) {
      timelineRows.push({
        id: `inc-res-${inc.id}`,
        type: 'monitor_recovered',
        label: 'Endpoint Recovered',
        tokens: [{ k: 'state', v: 'resolved' }],
        timestamp: inc.resolved_at,
      });
    }
  }

  let okProbesIncluded = 0;
  for (const c of filteredChecks) {
    if (!c.is_success) {
      const tokens = [
        { k: 'status', v: String(c.status_code ?? 'ERR') },
        { k: 'latency', v: c.latency_ms !== null ? `${Math.round(c.latency_ms).toLocaleString()}ms` : '—' },
      ];
      if (c.error_message) {
        tokens.push({ k: 'error', v: c.error_message });
      }
      timelineRows.push({
        id: `chk-fail-${c.id}`,
        type: 'monitor_failed',
        label: 'Endpoint Failed',
        tokens,
        timestamp: c.checked_at,
      });
    } else if ((c.latency_ms ?? 0) > 650) {
      timelineRows.push({
        id: `chk-deg-${c.id}`,
        type: 'monitor_degraded',
        label: 'Endpoint Degraded',
        tokens: [
          { k: 'status', v: String(c.status_code ?? 'OK') },
          { k: 'latency', v: c.latency_ms !== null ? `${Math.round(c.latency_ms).toLocaleString()}ms` : '—' },
        ],
        timestamp: c.checked_at,
      });
    } else if (okProbesIncluded < 3) {
      okProbesIncluded += 1;
      timelineRows.push({
        id: `chk-ok-${c.id}`,
        type: 'check_ok',
        label: 'HTTP Probe Verified',
        tokens: [
          { k: 'status', v: String(c.status_code ?? 'OK') },
          { k: 'latency', v: c.latency_ms !== null ? `${Math.round(c.latency_ms).toLocaleString()}ms` : '—' },
        ],
        timestamp: c.checked_at,
      });
    }
  }

  timelineRows.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return (
    <div className="border border-slate-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-[#0D1117] shadow-xs">
      {/* Header Bar with Endpoint Title, URL, Time window selector, and Check controls */}
      <div className="p-4 sm:p-6 border-b border-slate-200 dark:border-neutral-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Endpoints
          </button>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {monitor.name}
            </h1>
            <span className="text-xs font-mono text-slate-500 dark:text-neutral-400">
              · Every {formatIntervalSeconds(monitor.interval_seconds)} · Expects HTTP{' '}
              {monitor.expected_status_code}
            </span>
          </div>
          <p className="text-xs sm:text-sm font-mono text-slate-500 dark:text-neutral-400 mt-1 break-all sm:break-normal truncate">
            {monitor.url}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <select
            aria-label="Time window filter"
            value={selectedWindow}
            onChange={(e) => setSelectedWindow(e.target.value as TelemetryTimeWindow)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-200"
          >
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="all">All History</option>
          </select>

          <button
            type="button"
            disabled={checking}
            onClick={handleTriggerCheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {checking ? 'Running Check...' : 'Run Check Now'}
          </button>

          <button
            type="button"
            disabled={filteredChecks.length === 0}
            onClick={handleExportCsv}
            aria-label={`Export ${monitor.name} checks as CSV`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => onEdit(monitor)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
          </button>

          {confirmingDelete ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete ${monitor.name}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200 dark:border-neutral-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-neutral-800">
        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">Uptime</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {uptimePct !== null ? `${uptimePct.toFixed(2)}%` : '—'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-neutral-800 flex items-center justify-center text-slate-500 dark:text-neutral-400">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">Fails</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {failsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 flex items-center justify-center text-rose-500">
            <AlertCircle className="w-4 h-4" />
          </div>
        </div>

        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">Degraded</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {degradedCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 flex items-center justify-center text-amber-500">
            <TrendingDown className="w-4 h-4" />
          </div>
        </div>

        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">Total Pings</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {filteredChecks.length.toLocaleString()}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-neutral-800 flex items-center justify-center text-slate-500 dark:text-neutral-400">
            <Activity className="w-4 h-4" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 border-b border-slate-200 dark:border-neutral-800 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-neutral-800 bg-slate-50/50 dark:bg-[#0A0D12]">
        {[
          { label: 'P50', value: percentiles.p50, delta: trends.p50 },
          { label: 'P75', value: percentiles.p75, delta: trends.p75 },
          { label: 'P90', value: percentiles.p90, delta: trends.p90 },
          { label: 'P95', value: percentiles.p95, delta: trends.p95 },
          { label: 'P99', value: percentiles.p99, delta: trends.p99 },
        ].map((item) => {
          const deltaLabel =
            item.delta === null
              ? '—'
              : item.delta > 0
              ? `+${item.delta}%`
              : `${item.delta}%`;
          const deltaColor =
            item.delta === null || item.delta === 0
              ? 'text-slate-400 dark:text-neutral-500'
              : item.delta < 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400';

          return (
            <div key={item.label} className="p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                  {item.label}
                </span>
                <span className={`text-[11px] font-mono tabular-nums ${deltaColor}`}>
                  {deltaLabel}
                </span>
              </div>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
                {item.value !== null ? Math.round(item.value).toLocaleString() : '—'}
                <span className="text-xs font-normal text-slate-400 dark:text-neutral-500 ml-1">
                  ms
                </span>
              </p>
            </div>
          );
        })}
      </div>

      <TelemetryCharts checks={filteredChecks} monitorName={monitor.name} />

      <div className="p-6">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Timeline</h3>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
            What&apos;s happening on your endpoint
          </p>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-neutral-800 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-[#0A0D12] text-xs font-mono text-slate-500 dark:text-neutral-400">
                <th className="py-3 px-4 font-medium">Action</th>
                <th className="py-3 px-4 font-medium">Details</th>
                <th className="py-3 px-4 font-medium text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-neutral-800 text-xs">
              {timelineRows.slice(0, 12).map((row) => (
                <tr
                  key={row.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-neutral-900/50 transition-colors"
                >
                  <td className="py-3.5 px-4 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      {row.type === 'incident_created' && (
                        <Flame className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      {row.type === 'monitor_failed' && (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      {row.type === 'monitor_recovered' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      )}
                      {row.type === 'monitor_degraded' && (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      {row.type === 'check_ok' && (
                        <Send className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      )}
                      <span>{row.label}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-neutral-300">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {row.tokens.map((t, i) => (
                        <span key={i} className="inline-flex items-center gap-1.5">
                          <span className="text-slate-400 dark:text-neutral-500">{t.k}</span>
                          <span className="text-slate-800 dark:text-slate-200 font-medium">
                            {t.v}
                          </span>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-500 dark:text-neutral-400 whitespace-nowrap">
                    {new Date(row.timestamp).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
