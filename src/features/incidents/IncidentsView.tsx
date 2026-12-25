import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react';
import {
  IncidentRecord,
  IncidentEventRecord,
  MonitorRecord,
  computeIncidentDurationMs,
  computeMttrMs,
  formatDurationMs,
} from '../../lib/monitoring';
import { fetchIncidentEvents } from '../../api/incidents';

interface IncidentsViewProps {
  incidents: IncidentRecord[];
  monitors: MonitorRecord[];
  onSelectMonitor: (monitorId: number) => void;
  onRecoverMonitor: (monitorId: number) => Promise<void>;
}

export const IncidentsView: React.FC<IncidentsViewProps> = ({
  incidents,
  monitors,
  onSelectMonitor,
  onRecoverMonitor,
}) => {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [selectedIncidentId, setSelectedIncidentId] = useState<number | null>(
    incidents[0]?.id ?? null
  );
  const [events, setEvents] = useState<IncidentEventRecord[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [recoveringId, setRecoveringId] = useState<number | null>(null);

  const monitorById = new Map(monitors.map((m) => [m.id, m]));

  const filteredIncidents = incidents.filter((inc) => {
    if (filter === 'all') return true;
    return inc.status === filter;
  });

  useEffect(() => {
    if (
      filteredIncidents.length > 0 &&
      !filteredIncidents.some((i) => i.id === selectedIncidentId)
    ) {
      setSelectedIncidentId(filteredIncidents[0].id);
    }
  }, [filter, incidents, selectedIncidentId, filteredIncidents]);

  useEffect(() => {
    if (!selectedIncidentId) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    setLoadingEvents(true);
    fetchIncidentEvents(selectedIncidentId)
      .then((res) => {
        if (!cancelled) setEvents(res);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedIncidentId, incidents]);

  const activeIncident = filteredIncidents.find((i) => i.id === selectedIncidentId) || null;
  const openCount = incidents.filter((i) => i.status === 'open').length;
  const resolvedCount = incidents.filter((i) => i.status === 'resolved').length;
  const mttrMs = computeMttrMs(incidents);

  const handleResolveCheck = async (monitorId: number) => {
    setRecoveringId(monitorId);
    try {
      await onRecoverMonitor(monitorId);
    } finally {
      setRecoveringId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Incidents &amp; Timeline
            </h1>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-neutral-400">
              · MTTR:{' '}
              <strong className="text-slate-900 dark:text-slate-100 font-semibold">
                {mttrMs !== null ? formatDurationMs(mttrMs) : '—'}
              </strong>
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-neutral-400 mt-1">
            Incidents open automatically after 2 consecutive check failures and resolve upon recovery.
          </p>
        </div>

        <div className="flex items-center gap-1.5" role="group" aria-label="Filter incidents">
          {(
            [
              { id: 'all', label: `All (${incidents.length})` },
              { id: 'open', label: `Open (${openCount})` },
              { id: 'resolved', label: `Resolved (${resolvedCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Split Incident List & Event Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Incidents List */}
        <div className="lg:col-span-7 space-y-3">
          {filteredIncidents.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 p-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No {filter !== 'all' ? filter : ''} incidents found
              </p>
              <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1">
                All monitored endpoints are responding within expected status thresholds.
              </p>
            </div>
          ) : (
            filteredIncidents.map((inc) => {
              const mon = monitorById.get(inc.monitor_id);
              const isSelected = inc.id === selectedIncidentId;
              const isOpen = inc.status === 'open';

              return (
                <div
                  key={inc.id}
                  onClick={() => setSelectedIncidentId(inc.id)}
                  className={`rounded-xl bg-white dark:bg-[#11161F] border p-5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-600 dark:border-blue-500 ring-1 ring-blue-600/30'
                      : 'border-slate-200 dark:border-neutral-800 hover:border-slate-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {isOpen ? (
                        <Flame className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            {inc.title}
                          </h3>
                          <span
                            className={`text-xs font-mono font-semibold ${
                              isOpen
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            · {isOpen ? 'OPEN' : 'RESOLVED'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-500 dark:text-neutral-400 mt-1">
                          Endpoint #{inc.monitor_id}: {mon ? `${mon.name} (${mon.url})` : 'Target'}
                        </p>
                      </div>
                    </div>

                    {isOpen && (
                      <button
                        type="button"
                        disabled={recoveringId === inc.monitor_id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleResolveCheck(inc.monitor_id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {recoveringId === inc.monitor_id ? 'Verifying...' : 'Run Recovery Check'}
                      </button>
                    )}
                  </div>

                  {inc.latest_error && (
                    <div className="mt-3 p-2.5 rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800 text-xs font-mono text-rose-600 dark:text-rose-400">
                      Latest Error: {inc.latest_error}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-neutral-800/80 text-xs font-mono text-slate-500 dark:text-neutral-400">
                    <span>Started: {new Date(inc.started_at).toLocaleString()}</span>
                    <span className="tabular-nums">
                      {inc.resolved_at
                        ? `Duration: ${formatDurationMs(computeIncidentDurationMs(inc))}`
                        : `Ongoing (${formatDurationMs(computeIncidentDurationMs(inc))})`}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Incident Event Timeline Inspector */}
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 p-5">
          {!activeIncident ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-neutral-400">
              Select an incident on the left to inspect its event timeline.
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800">
                <div>
                  <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                    Incident #{activeIncident.id} Event Log
                  </p>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeIncident.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectMonitor(activeIncident.monitor_id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Open Endpoint
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {loadingEvents ? (
                <div className="py-8 text-center text-xs font-mono text-slate-400">
                  Loading incident timeline...
                </div>
              ) : events.length === 0 ? (
                <div className="py-8 text-center text-xs font-mono text-slate-400">
                  No timeline events recorded.
                </div>
              ) : (
                <ol className="mt-4 space-y-4">
                  {events.map((ev) => (
                    <li
                      key={ev.id}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800"
                    >
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                          {ev.event_type === 'opened' && (
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                          )}
                          {ev.event_type === 'resolved' && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          )}
                          {ev.event_type !== 'opened' && ev.event_type !== 'resolved' && (
                            <Clock className="w-3.5 h-3.5 text-amber-500" />
                          )}
                          {ev.event_type.toUpperCase()}
                        </span>
                        <span className="text-slate-400 dark:text-neutral-500 tabular-nums">
                          {new Date(ev.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-slate-600 dark:text-neutral-300 mt-2">
                        {ev.message}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
