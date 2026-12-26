import React, { useState } from 'react';
import {
  Plus,
  Search,
  Lock,
  Activity,
  AlertTriangle,
  PauseCircle,
  Gauge,
  Play,
  Edit3,
  Trash2,
  Pause,
  PlayCircle,
  ExternalLink,
} from 'lucide-react';
import {
  MonitorRecord,
  CheckResultRecord,
  IncidentRecord,
  MonitorHealthState,
  classifyMonitorHealth,
  computeUptimePercentage,
  formatIntervalSeconds,
} from '../../lib/monitoring';

interface MonitorsListViewProps {
  monitors: MonitorRecord[];
  checksByMonitor: Record<number, CheckResultRecord[]>;
  incidents: IncidentRecord[];
  onSelectMonitor: (monitorId: number) => void;
  onOpenCreateModal: () => void;
  onOpenEditModal: (monitor: MonitorRecord) => void;
  onToggleActive: (monitor: MonitorRecord) => Promise<void>;
  onDeleteMonitor: (monitorId: number) => Promise<void>;
  onRunCheck: (monitorId: number) => Promise<void>;
}

export const MonitorsListView: React.FC<MonitorsListViewProps> = ({
  monitors,
  checksByMonitor,
  incidents,
  onSelectMonitor,
  onOpenCreateModal,
  onOpenEditModal,
  onToggleActive,
  onDeleteMonitor,
  onRunCheck,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MonitorHealthState>('all');
  const [checkingMonitorId, setCheckingMonitorId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const openIncidentMonitorIds = new Set(
    incidents.filter((inc) => inc.status === 'open').map((inc) => inc.monitor_id)
  );

  const enrichedMonitors = monitors.map((m) => {
    const history = checksByMonitor[m.id] || [];
    const hasOpenInc = openIncidentMonitorIds.has(m.id);
    const health = classifyMonitorHealth(m, history, hasOpenInc);
    const uptime24h = computeUptimePercentage(history);
    const latestLatency = history[0]?.latency_ms ?? null;
    const isHttps = m.url.toLowerCase().startsWith('https://');
    return {
      monitor: m,
      history,
      health,
      uptime24h,
      latestLatency,
      isHttps,
    };
  });

  const healthyCount = enrichedMonitors.filter((x) => x.health === 'up').length;
  const attentionCount = enrichedMonitors.filter(
    (x) => x.health === 'down' || x.health === 'degraded'
  ).length;
  const pausedCount = enrichedMonitors.filter((x) => x.health === 'paused').length;

  const monitorsWithChecks = enrichedMonitors.filter(
    (item): item is typeof item & { uptime24h: number } => item.uptime24h !== null
  );
  const avgUptime =
    monitorsWithChecks.length > 0
      ? `${(
          monitorsWithChecks.reduce((acc, item) => acc + item.uptime24h, 0) /
          monitorsWithChecks.length
        ).toFixed(1)}%`
      : '—';

  const handleConfirmDelete = async (monitorId: number) => {
    setDeletingId(monitorId);
    try {
      await onDeleteMonitor(monitorId);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const filtered = enrichedMonitors.filter((item) => {
    const matchesSearch =
      !searchQuery.trim() ||
      item.monitor.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.monitor.url.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || item.health === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleQuickCheck = async (e: React.MouseEvent, monitorId: number) => {
    e.stopPropagation();
    setCheckingMonitorId(monitorId);
    try {
      await onRunCheck(monitorId);
    } finally {
      setCheckingMonitorId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-sky-50/90 dark:bg-[#11161F] border border-sky-100/80 dark:border-neutral-800 px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Endpoints
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-neutral-400 mt-1">
            Track availability and performance across {monitors.length} configured endpoints.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Endpoint
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200/80 dark:border-neutral-800 p-3.5 sm:p-5">
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-neutral-400">
            Average Uptime
          </p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 sm:mt-2">
            {avgUptime}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 mt-2">
            <Gauge className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">Across all endpoints</span>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200/80 dark:border-neutral-800 p-3.5 sm:p-5">
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-neutral-400">
            Healthy
          </p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1.5 sm:mt-2">
            {healthyCount}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 mt-2">
            <Activity className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">Up right now</span>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200/80 dark:border-neutral-800 p-3.5 sm:p-5">
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-neutral-400">
            Attention Needed
          </p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1.5 sm:mt-2">
            {attentionCount}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 mt-2">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span className="truncate">Down + degraded</span>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200/80 dark:border-neutral-800 p-3.5 sm:p-5">
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-neutral-400">
            Paused
          </p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 sm:mt-2">
            {pausedCount}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 mt-2">
            <PauseCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">Temporarily stopped</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200/80 dark:border-neutral-800 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search endpoints"
            placeholder="Search endpoints..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter endpoints by operational state"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'up', label: 'up' },
              { id: 'down', label: 'down' },
              { id: 'degraded', label: 'degraded' },
              { id: 'paused', label: 'paused' },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white shadow-2xs'
                    : 'bg-white dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-neutral-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200/80 dark:border-neutral-800 p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No endpoints match the current filter.
          </p>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1">
            Try clearing your search query or add a new endpoint.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ monitor, health, uptime24h, latestLatency, isHttps }) => (
            <div
              key={monitor.id}
              className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200/80 dark:border-neutral-800 p-4 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 lg:gap-4 hover:border-blue-300 dark:hover:border-neutral-700 transition-colors"
            >
              {/* Left: Brand Monogram + Name + Protocol + URL */}
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                    health === 'up'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                      : health === 'down'
                      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                      : health === 'degraded'
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20'
                      : 'bg-slate-200 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400'
                  }`}
                >
                  {monitor.name.slice(0, 2).toUpperCase()}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onSelectMonitor(monitor.id)}
                      className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors text-left cursor-pointer truncate"
                    >
                      {monitor.name}
                    </button>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-700 dark:text-sky-400">
                      {isHttps && <Lock className="w-3 h-3" />}
                      {isHttps ? 'HTTPS' : 'HTTP'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                    {monitor.url}
                  </p>
                </div>
              </div>

              {/* Right: Tabular 24h Uptime, Response Latency, Interval, State & Actions */}
              <div className="flex flex-col sm:flex-row lg:items-center justify-between lg:justify-end gap-3 lg:gap-6 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-neutral-800/80">
                <div className="grid grid-cols-4 gap-2 sm:flex sm:items-center sm:gap-6">
                  <div className="text-left sm:text-right">
                    <p className="text-xs sm:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {uptime24h !== null ? `${uptime24h.toFixed(1)}%` : '—'}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-neutral-400">
                      24h uptime
                    </p>
                  </div>

                  <div className="text-left sm:text-right sm:min-w-[68px]">
                    <p className="text-xs sm:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {latestLatency !== null ? `${Math.round(latestLatency)}ms` : '—'}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-neutral-400">
                      Response
                    </p>
                  </div>

                  <div className="text-left sm:text-right sm:min-w-[52px]">
                    <p className="text-xs sm:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatIntervalSeconds(monitor.interval_seconds)}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-neutral-400">
                      Interval
                    </p>
                  </div>

                  <div className="text-right sm:min-w-[64px]">
                    <span
                      className={`text-xs font-semibold ${
                        health === 'up'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : health === 'down'
                          ? 'text-rose-600 dark:text-rose-400'
                          : health === 'degraded'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-neutral-400'
                      }`}
                    >
                      {health === 'up'
                        ? 'Up'
                        : health === 'down'
                        ? 'Down'
                        : health === 'degraded'
                        ? 'Degraded'
                        : 'Paused'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-neutral-800/60">
                  <div className="flex items-center gap-1.5 flex-1 sm:flex-initial">
                    <button
                      type="button"
                      onClick={() => onSelectMonitor(monitor.id)}
                      aria-label={`Inspect ${monitor.name}`}
                      className="flex-1 sm:flex-initial justify-center px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Inspect
                    </button>

                    <button
                      type="button"
                      disabled={checkingMonitorId === monitor.id}
                      onClick={(e) => handleQuickCheck(e, monitor.id)}
                      aria-label={`Run check for ${monitor.name}`}
                      className="flex-1 sm:flex-initial justify-center px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 hover:bg-slate-50 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      {checkingMonitorId === monitor.id ? 'Checking...' : 'Check'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleActive(monitor)}
                      aria-label={`${monitor.is_active ? 'Pause' : 'Resume'} ${monitor.name}`}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 hover:bg-slate-50 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-300 transition-colors cursor-pointer"
                    >
                      {monitor.is_active ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <PlayCircle className="w-3.5 h-3.5 text-emerald-500" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEditModal(monitor)}
                      aria-label={`Edit ${monitor.name}`}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 hover:bg-slate-50 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-300 transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {confirmDeleteId === monitor.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingId === monitor.id}
                          onClick={() => handleConfirmDelete(monitor.id)}
                          aria-label={`Confirm delete ${monitor.name}`}
                          className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {deletingId === monitor.id ? '...' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === monitor.id}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(monitor.id)}
                        aria-label={`Delete ${monitor.name}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
