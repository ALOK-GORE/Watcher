import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutGrid,
  Monitor,
  AlertTriangle,
  Sun,
  Moon,
  Plus,
  ChevronRight,
  LogIn,
  LogOut,
  UserPlus,
  User,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  UserRecord,
  MonitorRecord,
  CheckResultRecord,
  IncidentRecord,
  DashboardSummary,
  classifyMonitorHealth,
} from '../lib/monitoring';
import { fetchCurrentUser, logoutUser } from '../api/auth';
import { getStoredToken } from '../api/client';
import {
  fetchMonitors,
  fetchMonitorChecks,
  createMonitor,
  updateMonitor,
  deleteMonitor,
  triggerMonitorCheck,
  MonitorCreatePayload,
  MonitorUpdatePayload,
} from '../api/monitors';
import { fetchDashboardSummary } from '../api/dashboard';
import { fetchIncidents } from '../api/incidents';
import { useTheme } from '../hooks/useTheme';
import { MonitorsListView } from '../features/monitors/MonitorsListView';
import { MonitorDetailView } from '../features/monitors/MonitorDetailView';
import { MonitorFormModal } from '../features/monitors/MonitorFormModal';
import { IncidentsView } from '../features/incidents/IncidentsView';
import { AuthModal } from '../features/auth/AuthModal';
import { TelemetryCharts } from '../components/charts/TelemetryCharts';

type NavTab = 'overview' | 'monitors' | 'incidents';

export const App: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<NavTab>('monitors');
  const [selectedMonitorId, setSelectedMonitorId] = useState<number | null>(null);

  const [user, setUser] = useState<UserRecord | null>(null);
  const [monitors, setMonitors] = useState<MonitorRecord[]>([]);
  const [checksByMonitor, setChecksByMonitor] = useState<Record<number, CheckResultRecord[]>>({});
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [isMonitorModalOpen, setIsMonitorModalOpen] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState<MonitorRecord | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const loadAllData = useCallback(async () => {
    try {
      const token = getStoredToken();
      if (!token) {
        setUser(null);
        setMonitors([]);
        setSummary(null);
        setIncidents([]);
        setChecksByMonitor({});
        setSelectedMonitorId(null);
        return;
      }

      let me: UserRecord;
      try {
        me = await fetchCurrentUser();
        setUser(me);
      } catch {
        logoutUser();
        setUser(null);
        setMonitors([]);
        setSummary(null);
        setIncidents([]);
        setChecksByMonitor({});
        setSelectedMonitorId(null);
        return;
      }

      const [monitorList, dashSummary, incidentList] = await Promise.all([
        fetchMonitors().catch(() => [] as MonitorRecord[]),
        fetchDashboardSummary().catch(() => null),
        fetchIncidents().catch(() => [] as IncidentRecord[]),
      ]);
      setMonitors(monitorList);
      setSummary(dashSummary);
      setIncidents(incidentList);

      const checksEntries = await Promise.all(
        monitorList.map(async (m) => {
          const checks = await fetchMonitorChecks(m.id, 50).catch(() => [] as CheckResultRecord[]);
          return [m.id, checks] as const;
        })
      );
      const map: Record<number, CheckResultRecord[]> = {};
      for (const [id, list] of checksEntries) {
        map[id] = list;
      }
      setChecksByMonitor(map);
    } catch (err) {
      console.error('Error loading Watcher telemetry:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleLogout = useCallback(() => {
    logoutUser();
    setUser(null);
    setMonitors([]);
    setSummary(null);
    setIncidents([]);
    setChecksByMonitor({});
    setSelectedMonitorId(null);
    showToast('Signed out of account');
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Page Visibility-aware 30s background polling when signed in so hidden tabs never waste DB/API quota
  useEffect(() => {
    if (!autoRefresh || !user) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadAllData();
      }
    }, 30000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadAllData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [autoRefresh, user, loadAllData]);

  const handleManualRefresh = async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      await loadAllData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateMonitor = async (payload: MonitorCreatePayload) => {
    const created = await createMonitor(payload);
    await loadAllData();
    showToast(`Created endpoint "${created.name}"`);
  };

  const handleUpdateMonitor = async (monitorId: number, payload: MonitorUpdatePayload) => {
    const updated = await updateMonitor(monitorId, payload);
    await loadAllData();
    showToast(`Updated endpoint "${updated.name}"`);
  };

  const handleToggleMonitorActive = async (monitor: MonitorRecord) => {
    await updateMonitor(monitor.id, { is_active: !monitor.is_active });
    await loadAllData();
    showToast(`${monitor.name} ${!monitor.is_active ? 'resumed' : 'paused'}`);
  };

  const handleDeleteMonitor = async (monitorId: number) => {
    const target = monitors.find((m) => m.id === monitorId);
    await deleteMonitor(monitorId);
    if (selectedMonitorId === monitorId) {
      setSelectedMonitorId(null);
    }
    await loadAllData();
    showToast(`Deleted endpoint "${target?.name || monitorId}"`);
  };

  const handleRunCheck = async (monitorId: number) => {
    const res = await triggerMonitorCheck(monitorId);
    await loadAllData();
    showToast(
      res.is_success
        ? `Check passed (HTTP ${res.status_code ?? 'OK'} in ${Math.round(res.latency_ms ?? 0)}ms)`
        : `Check failed (${res.error_message || 'HTTP Error'})`
    );
  };

  const selectedMonitor =
    selectedMonitorId !== null ? monitors.find((m) => m.id === selectedMonitorId) || null : null;

  const openIncidentMonitorIds = new Set(
    incidents.filter((inc) => inc.status === 'open').map((inc) => inc.monitor_id)
  );

  // Aggregate recent checks across all monitors for the global Overview chart
  const allRecentChecks = Object.values(checksByMonitor)
    .flat()
    .sort((a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime())
    .slice(0, 30);

  return (
    <div className="h-screen overflow-hidden flex bg-[#F4F7FB] dark:bg-[#0A0D12] text-slate-900 dark:text-slate-100">
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Sidebar Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 md:w-64 h-screen shrink-0 border-r border-slate-200/90 dark:border-neutral-800 bg-white dark:bg-[#0D1117] flex flex-col justify-between overflow-hidden transform transition-transform duration-200 ease-in-out md:static md:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0 shadow-2xl md:shadow-none' : '-translate-x-full'
        }`}
      >
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="p-4 pb-3 space-y-6 shrink-0">
            <div className="flex items-center justify-between px-2 pt-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-xs">
                  W
                </div>
                <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                  Watcher
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg text-slate-500 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-800 md:hidden cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Primary Navigation */}
            <nav className="space-y-1" aria-label="Main Navigation">
              <button
                type="button"
                onClick={() => {
                  setSelectedMonitorId(null);
                  setActiveTab('overview');
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'overview' && !selectedMonitor
                    ? 'bg-sky-50 dark:bg-neutral-800/90 text-blue-600 dark:text-white font-semibold'
                    : 'text-slate-600 dark:text-neutral-400 hover:bg-slate-50 dark:hover:bg-neutral-900 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-4 h-4 shrink-0" />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedMonitorId(null);
                  setActiveTab('monitors');
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'monitors' || selectedMonitor
                    ? 'bg-sky-50 dark:bg-neutral-800/90 text-blue-600 dark:text-white font-semibold'
                    : 'text-slate-600 dark:text-neutral-400 hover:bg-slate-50 dark:hover:bg-neutral-900 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Monitor className="w-4 h-4 shrink-0" />
                  <span>Endpoints</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-neutral-500">
                  {monitors.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedMonitorId(null);
                  setActiveTab('incidents');
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'incidents' && !selectedMonitor
                    ? 'bg-sky-50 dark:bg-neutral-800/90 text-blue-600 dark:text-white font-semibold'
                    : 'text-slate-600 dark:text-neutral-400 hover:bg-slate-50 dark:hover:bg-neutral-900 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-3">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Incidents</span>
                </span>
                {summary && summary.open_incidents > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold">
                    {summary.open_incidents} open
                  </span>
                )}
              </button>
            </nav>
          </div>

          <div className="px-4 pt-3 pb-2 border-t border-slate-200/80 dark:border-neutral-800 flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between px-2 mb-2 shrink-0">
              <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
                Configured Endpoints
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    setAuthModalMode('login');
                    setIsAuthModalOpen(true);
                  } else {
                    setEditingMonitor(null);
                    setIsMonitorModalOpen(true);
                  }
                  setIsMobileMenuOpen(false);
                }}
                aria-label="Quick add endpoint"
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-500 dark:text-neutral-400 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-0.5 flex-1 min-h-0 overflow-y-auto pr-1">
              {monitors.map((m) => {
                const state = classifyMonitorHealth(
                  m,
                  checksByMonitor[m.id] || [],
                  openIncidentMonitorIds.has(m.id)
                );
                const isSelected = selectedMonitorId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedMonitorId(m.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-100 dark:bg-neutral-800 text-slate-900 dark:text-white font-semibold'
                        : 'text-slate-600 dark:text-neutral-400 hover:bg-slate-50 dark:hover:bg-neutral-900'
                    }`}
                  >
                    <span className="truncate font-mono">{m.name}</span>
                    <span
                      className={`text-[10px] font-mono uppercase shrink-0 ml-2 ${
                        state === 'up'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : state === 'down'
                          ? 'text-rose-600 dark:text-rose-400'
                          : state === 'degraded'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {state}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200/80 dark:border-neutral-800 space-y-3 shrink-0 bg-white dark:bg-[#0D1117]">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900 text-xs font-medium text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            </span>
            <span className="text-[11px] font-mono text-slate-400">Switch</span>
          </button>

          {user ? (
            <div className="flex items-center justify-between px-1 pt-1 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-sky-100 dark:bg-neutral-800 text-sky-700 dark:text-sky-400 flex items-center justify-center text-xs font-bold shrink-0">
                  {user.email.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {user.email}
                  </p>
                  <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    Signed In
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                title="Log Out"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 text-xs font-medium text-slate-600 dark:text-neutral-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            </div>
          ) : (
            <div className="pt-1 space-y-2">
              <div className="flex items-center gap-2 px-1">
                <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-neutral-800 text-slate-500 dark:text-neutral-400 flex items-center justify-center shrink-0">
                  <User className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                    Not Signed In
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-neutral-500 whitespace-nowrap">
                    Guest Mode
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('login');
                    setIsAuthModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-semibold text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-neutral-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Log In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('register');
                    setIsAuthModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Register</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-14 shrink-0 px-3.5 sm:px-6 border-b border-slate-200/90 dark:border-neutral-800 bg-white dark:bg-[#0D1117] flex items-center justify-between gap-2 sm:gap-8">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-neutral-400 min-w-0 truncate">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-1 rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800 md:hidden shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMonitorId(null);
                setActiveTab('monitors');
              }}
              className="hidden sm:inline hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              Endpoints
            </button>
            <ChevronRight className="hidden sm:inline w-3.5 h-3.5 shrink-0 text-slate-400" />
            {selectedMonitor ? (
              <>
                <span className="text-slate-900 dark:text-slate-100 font-semibold truncate">
                  {selectedMonitor.name}
                </span>
                <ChevronRight className="hidden sm:inline w-3.5 h-3.5 shrink-0 text-slate-400" />
                <span className="hidden sm:inline">Overview</span>
              </>
            ) : (
              <span className="text-slate-900 dark:text-slate-100 font-semibold capitalize truncate">
                {activeTab === 'monitors' ? 'Endpoints' : activeTab}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {!user && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('login');
                    setIsAuthModalOpen(true);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('register');
                    setIsAuthModalOpen(true);
                  }}
                  className="hidden sm:inline-flex px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Register
                </button>
              </>
            )}

            {user && (
              <>
                <button
                  type="button"
                  onClick={() => setAutoRefresh((prev) => !prev)}
                  aria-pressed={autoRefresh}
                  title={autoRefresh ? 'Pause 30s auto-refresh' : 'Enable 30s auto-refresh'}
                  className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    autoRefresh
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-neutral-800 text-slate-500 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <span>{autoRefresh ? 'Auto 30s' : 'Auto Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={refreshing}
                  aria-label="Refresh telemetry now"
                  title="Refresh telemetry"
                  className="p-2 rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setAuthModalMode('login');
                  setIsAuthModalOpen(true);
                  return;
                }
                setEditingMonitor(null);
                setIsMonitorModalOpen(true);
              }}
              className="px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              + Add Endpoint
            </button>
          </div>
        </header>

        <div className="flex md:hidden shrink-0 items-center gap-1 px-3.5 py-2 bg-white dark:bg-[#0D1117] border-b border-slate-200/80 dark:border-neutral-800 overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Dashboard' },
              { id: 'monitors', label: `Endpoints (${monitors.length})` },
              {
                id: 'incidents',
                label:
                  summary && summary.open_incidents > 0
                    ? `Incidents (${summary.open_incidents})`
                    : 'Incidents',
              },
            ] as const
          ).map((tab) => {
            const isActive =
              (tab.id === 'monitors' && (activeTab === 'monitors' || !!selectedMonitor)) ||
              (tab.id !== 'monitors' && activeTab === tab.id && !selectedMonitor);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSelectedMonitorId(null);
                  setActiveTab(tab.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-sky-50 dark:bg-neutral-800 text-blue-600 dark:text-white font-semibold'
                    : 'text-slate-600 dark:text-neutral-400'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Independently Scrollable Right Viewport Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* Toast Feedback Banner */}
          {toastMessage && (
            <div
              role="status"
              className="mx-3.5 sm:mx-6 mt-4 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-blue-950/90 border border-slate-800 dark:border-blue-800 text-xs font-mono text-white flex items-center justify-between"
            >
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-slate-400 hover:text-white ml-4 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <main className="p-3.5 sm:p-6 max-w-7xl w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-24 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 animate-pulse" />
              <div className="grid grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : !user ? (
            <div className="max-w-lg mx-auto my-12 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 p-8 text-center shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-4">
                <User className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Sign in to Watcher
              </h1>
              <p className="text-sm text-slate-600 dark:text-neutral-400 mt-2">
                Log in or create an account to configure endpoints, run live HTTP checks, and review incident history.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('login');
                    setIsAuthModalOpen(true);
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('register');
                    setIsAuthModalOpen(true);
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Register
                </button>
              </div>
            </div>
          ) : selectedMonitor ? (
            <MonitorDetailView
              monitor={selectedMonitor}
              checks={checksByMonitor[selectedMonitor.id] || []}
              incidents={incidents}
              onBack={() => setSelectedMonitorId(null)}
              onRunCheck={handleRunCheck}
              onEdit={(mon) => {
                setEditingMonitor(mon);
                setIsMonitorModalOpen(true);
              }}
              onDelete={handleDeleteMonitor}
            />
          ) : activeTab === 'monitors' ? (
            <MonitorsListView
              monitors={monitors}
              checksByMonitor={checksByMonitor}
              incidents={incidents}
              onSelectMonitor={(id) => setSelectedMonitorId(id)}
              onOpenCreateModal={() => {
                setEditingMonitor(null);
                setIsMonitorModalOpen(true);
              }}
              onOpenEditModal={(mon) => {
                setEditingMonitor(mon);
                setIsMonitorModalOpen(true);
              }}
              onToggleActive={handleToggleMonitorActive}
              onDeleteMonitor={handleDeleteMonitor}
              onRunCheck={(id) => handleRunCheck(id)}
            />
          ) : activeTab === 'overview' ? (
            <div className="space-y-6">
              {/* Overview Global Summary + Percentile Telemetry */}
              <div className="border border-slate-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-[#0D1117]">
                <div className="p-6 border-b border-slate-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      Global Telemetry Overview
                    </h1>
                    <p className="text-xs font-mono text-slate-500 dark:text-neutral-400 mt-1">
                      24-hour aggregate metrics across {summary?.total_monitors ?? monitors.length}{' '}
                      endpoints ({summary?.checks_last_24h ?? 0} total probes)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('monitors')}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 hover:bg-slate-50 dark:hover:bg-neutral-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Manage All Endpoints
                  </button>
                </div>

                {/* 4-Column Top Summary Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200 dark:border-neutral-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-neutral-800">
                  <div className="p-5">
                    <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                      24h Uptime
                    </p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                      {summary?.uptime_percentage_24h !== null &&
                      summary?.uptime_percentage_24h !== undefined
                        ? `${summary.uptime_percentage_24h.toFixed(2)}%`
                        : '—'}
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                      Successful Checks (24h)
                    </p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1.5">
                      {summary?.successful_checks_last_24h ?? 0}
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                      Failed Checks (24h)
                    </p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1.5">
                      {summary?.failed_checks_last_24h ?? 0}
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                      Open Incidents
                    </p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                      {summary?.open_incidents ?? 0}
                    </p>
                  </div>
                </div>

                {/* 5-Column Latency Percentile Strip (P50-P99) */}
                <div className="grid grid-cols-2 sm:grid-cols-5 border-b border-slate-200 dark:border-neutral-800 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-neutral-800 bg-slate-50/50 dark:bg-[#0A0D12]">
                  {[
                    { label: 'P50', value: summary?.latency_ms.p50 ?? null },
                    { label: 'P75', value: summary?.latency_ms.p75 ?? null },
                    { label: 'P90', value: summary?.latency_ms.p90 ?? null },
                    { label: 'P95', value: summary?.latency_ms.p95 ?? null },
                    { label: 'P99', value: summary?.latency_ms.p99 ?? null },
                  ].map((p) => (
                    <div key={p.label} className="p-4">
                      <span className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                        {p.label} Latency
                      </span>
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                        {p.value !== null ? Math.round(p.value).toLocaleString() : '—'}
                        <span className="text-xs font-normal text-slate-400 ml-1">ms</span>
                      </p>
                    </div>
                  ))}
                </div>

                {/* Global Telemetry Charts */}
                <TelemetryCharts checks={allRecentChecks} />
              </div>

              {/* Monitor List below Overview */}
              <MonitorsListView
                monitors={monitors}
                checksByMonitor={checksByMonitor}
                incidents={incidents}
                onSelectMonitor={(id) => setSelectedMonitorId(id)}
                onOpenCreateModal={() => {
                  setEditingMonitor(null);
                  setIsMonitorModalOpen(true);
                }}
                onOpenEditModal={(mon) => {
                  setEditingMonitor(mon);
                  setIsMonitorModalOpen(true);
                }}
                onToggleActive={handleToggleMonitorActive}
                onDeleteMonitor={handleDeleteMonitor}
                onRunCheck={(id) => handleRunCheck(id)}
              />
            </div>
          ) : (
            <IncidentsView
              incidents={incidents}
              monitors={monitors}
              onSelectMonitor={(id) => setSelectedMonitorId(id)}
              onRecoverMonitor={(id) => handleRunCheck(id)}
            />
          )}
          </main>
        </div>
      </div>

      {/* Create / Edit Monitor Modal */}
      <MonitorFormModal
        isOpen={isMonitorModalOpen}
        initialMonitor={editingMonitor}
        onClose={() => setIsMonitorModalOpen(false)}
        onSubmitCreate={handleCreateMonitor}
        onSubmitUpdate={handleUpdateMonitor}
      />

      {/* JWT Login / Register Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          loadAllData();
          showToast(`Signed in as ${loggedInUser.email}`);
        }}
      />
    </div>
  );
};
export default App;
