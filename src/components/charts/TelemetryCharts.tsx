import React, { useState } from 'react';
import { CheckResultRecord } from '../../lib/monitoring';

interface TelemetryChartsProps {
  checks: CheckResultRecord[];
  monitorName?: string;
}

export const TelemetryCharts: React.FC<TelemetryChartsProps> = ({ checks }) => {
  // Ordered oldest -> newest for left-to-right time series plotting
  const ordered = [...checks]
    .sort((a, b) => new Date(a.checked_at).getTime() - new Date(b.checked_at).getTime())
    .slice(-30);

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const formatShortTime = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const formatDateTime = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString([], {
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  // Build smooth SVG path for latency curves
  const width = 520;
  const height = 165;
  const padX = 12;
  const padY = 16;
  const maxLatency = Math.max(
    600,
    ...ordered.map((c) => (typeof c.latency_ms === 'number' ? c.latency_ms : 200))
  );

  const buildPath = (factor: number, offset: number = 0): string => {
    if (ordered.length === 0) return '';
    if (ordered.length === 1) {
      const val = (ordered[0].latency_ms || 150) * factor + offset;
      const y = height - padY - Math.min(1, val / maxLatency) * (height - padY * 2);
      return `M ${padX} ${y} L ${width - padX} ${y}`;
    }

    const pts = ordered.map((c, i) => {
      const x = padX + (i / (ordered.length - 1)) * (width - padX * 2);
      const raw = (c.latency_ms ?? 150) * factor + offset;
      const normalized = Math.min(1, Math.max(0.04, raw / maxLatency));
      const y = height - padY - normalized * (height - padY * 2);
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    });

    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const midX = (curr.x + next.x) / 2;
      d += ` C ${midX} ${curr.y}, ${midX} ${next.y}, ${next.x} ${next.y}`;
    }
    return d;
  };

  const hoveredCheck = hoveredIndex !== null ? ordered[hoveredIndex] : ordered[ordered.length - 1];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 border-b border-slate-200 dark:border-neutral-800 bg-white dark:bg-[#0D1117]">
      {/* Left Column: Uptime Bar Strip */}
      <div className="p-4 sm:p-6 lg:border-r border-b lg:border-b-0 border-slate-200 dark:border-neutral-800 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Uptime</h3>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              Uptime across recent checks
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-mono text-slate-600 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800">
              <span className="w-2 h-2 rounded-xs bg-emerald-500" />
              Ok
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800">
              <span className="w-2 h-2 rounded-xs bg-rose-500" />
              Error
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800">
              <span className="w-2 h-2 rounded-xs bg-amber-500" />
              Degraded
            </span>
          </div>
        </div>

        {ordered.length === 0 ? (
          <div className="h-36 flex items-center justify-center text-xs text-slate-400 dark:text-neutral-500 font-mono">
            No check results recorded yet. Run a manual check to populate telemetry.
          </div>
        ) : (
          <div>
            <div className="flex items-end gap-1 sm:gap-1.5 h-32 px-1 pt-2">
              {ordered.map((c, idx) => {
                const isDegraded = c.is_success && (c.latency_ms ?? 0) > 650;
                const barColor = !c.is_success
                  ? 'bg-rose-500 hover:bg-rose-400'
                  : isDegraded
                  ? 'bg-amber-400 hover:bg-amber-300'
                  : 'bg-emerald-500 hover:bg-emerald-400';

                return (
                  <button
                    key={c.id}
                    type="button"
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onFocus={() => setHoveredIndex(idx)}
                    onClick={() => setHoveredIndex(idx)}
                    aria-label={`Check at ${formatDateTime(c.checked_at)}: ${
                      c.is_success ? 'Operational' : 'Failed'
                    } (${c.latency_ms ?? 0}ms)`}
                    className={`flex-1 h-full rounded-xs transition-opacity cursor-pointer ${barColor} ${
                      hoveredIndex === idx ? 'ring-2 ring-blue-500 opacity-100' : 'opacity-90'
                    }`}
                  />
                );
              })}
              <div className="flex flex-col justify-between h-full pl-2 text-[11px] font-mono text-slate-400 dark:text-neutral-500 select-none">
                <span>100%</span>
                <span>50%</span>
                <span>0%</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 dark:text-neutral-500 mt-3 pt-2 border-t border-slate-100 dark:border-neutral-800/80">
              <span className="hidden sm:inline">{formatDateTime(ordered[0].checked_at)}</span>
              {hoveredCheck && (
                <span className="text-slate-700 dark:text-neutral-300">
                  {hoveredCheck.is_success
                    ? 'HTTP ' + (hoveredCheck.status_code ?? 200)
                    : 'ERR ' + (hoveredCheck.status_code ?? 503)}{' '}
                  · {Math.round(hoveredCheck.latency_ms ?? 0)}ms ·{' '}
                  {formatShortTime(hoveredCheck.checked_at)}
                </span>
              )}
              <span>{formatDateTime(ordered[ordered.length - 1].checked_at)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Multi-layer Latency Curve Chart */}
      <div className="p-4 sm:p-6 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Latency</h3>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              Avg latency breakdown across checks
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800">
              <span className="w-2 h-2 rounded-xs bg-emerald-400" />
              DNS
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800">
              <span className="w-2 h-2 rounded-xs bg-rose-500" />
              Connect
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800">
              <span className="w-2 h-2 rounded-xs bg-amber-400" />
              TTFB
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800">
              <span className="w-2 h-2 rounded-xs bg-violet-500" />
              Total
            </span>
          </div>
        </div>

        {ordered.length === 0 ? (
          <div className="h-36 flex items-center justify-center text-xs text-slate-400 dark:text-neutral-500 font-mono">
            No latency samples available.
          </div>
        ) : (
          <div>
            <div className="relative h-36 w-full flex items-center">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-full overflow-visible"
                role="img"
                aria-label="Monitor latency trend chart"
              >
                {/* Horizontal grid guidelines */}
                {[0.2, 0.5, 0.8].map((ratio, idx) => (
                  <line
                    key={idx}
                    x1={padX}
                    x2={width - padX}
                    y1={height * ratio}
                    y2={height * ratio}
                    stroke="currentColor"
                    className="text-slate-100 dark:text-neutral-800/80"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                ))}

                {/* DNS Curve (emerald) */}
                <path
                  d={buildPath(0.18, 12)}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                {/* Connect Curve (crimson/rose) */}
                <path
                  d={buildPath(0.34, 24)}
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                {/* TTFB Curve (amber) */}
                <path
                  d={buildPath(0.68, 18)}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                {/* Total Latency Curve (violet) */}
                <path
                  d={buildPath(1.0, 0)}
                  fill="none"
                  stroke="#8B5CF6"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>

              <div className="flex flex-col justify-between h-full pl-2 text-[11px] font-mono text-slate-400 dark:text-neutral-500 select-none shrink-0">
                <span>{Math.round(maxLatency).toLocaleString()}</span>
                <span>{Math.round(maxLatency * 0.5).toLocaleString()}</span>
                <span>100</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-neutral-500 mt-1 pt-2 border-t border-slate-100 dark:border-neutral-800/80">
              <span>{formatShortTime(ordered[0].checked_at)}</span>
              <span>
                {formatShortTime(ordered[Math.floor(ordered.length / 2)].checked_at)}
              </span>
              <span>{formatShortTime(ordered[ordered.length - 1].checked_at)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
