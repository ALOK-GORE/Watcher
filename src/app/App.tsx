import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutGrid,
  Monitor,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Sun,
  Moon,
  Plus,
  ChevronRight,
  LogIn,
  LogOut,
  UserPlus,
  User,
  ShieldCheck,
  Terminal,
  Server,
  Menu,
  X,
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

type NavTab = 'overview' | 'monitors' | 'incidents' | 'guide';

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

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const loadAllData = useCallback(async () => {
    try {
      const token = getStoredToken();
      if (token) {
        try {
          const me = await fetchCurrentUser();
          setUser(me);
        } catch {
          setUser(null);
        }
      } else {
        setUser(null);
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
    loadAllData();
    showToast('Signed out of account');
  }, [loadAllData]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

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

  const handleRunCheck = async (monitorId: number, simulate?: 'success' | 'failure') => {
    const res = await triggerMonitorCheck(monitorId, simulate);
    await loadAllData();
    showToast(
      res.is_success
        ? `Check passed (HTTP ${res.status_code ?? 200} in ${Math.round(res.latency_ms ?? 0)}ms)`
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
      {/* Mobile Drawer Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation: Fixed viewport height, pinned bottom footer, independent scrollbar for Configured Endpoints */}
      <aside
        aria-label="Sidebar Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 md:w-64 h-screen shrink-0 border-r border-slate-200/90 dark:border-neutral-800 bg-white dark:bg-[#0D1117] flex flex-col justify-between overflow-hidden transform transition-transform duration-200 ease-in-out md:static md:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0 shadow-2xl md:shadow-none' : '-translate-x-full'
        }`}
      >
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Stationary Top Brand + Primary Navigation */}
          <div className="p-4 pb-3 space-y-6 shrink-0">
            {/* Brand Lockup */}
            <div className="flex items-center justify-between px-2 pt-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-xs">
                  W
                </div>
                <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                  Uptime Watcher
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

              <button
                type="button"
                onClick={() => {
                  setSelectedMonitorId(null);
                  setActiveTab('guide');
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'guide' && !selectedMonitor
                    ? 'bg-sky-50 dark:bg-neutral-800/90 text-blue-600 dark:text-white font-semibold'
                    : 'text-slate-600 dark:text-neutral-400 hover:bg-slate-50 dark:hover:bg-neutral-900 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Deploy &amp; API Guide</span>
              </button>
            </nav>
          </div>

          {/* Configured Endpoints List with its own dedicated scrollbar inside the left sidebar */}
          <div className="px-4 pt-3 pb-2 border-t border-slate-200/80 dark:border-neutral-800 flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between px-2 mb-2 shrink-0">
              <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
                Configured Endpoints
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingMonitor(null);
                  setIsMonitorModalOpen(true);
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

        {/* Sidebar Footer: Permanently pinned at bottom-left, never pushed down */}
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
              <span>{theme === 'dark' ? 'Dark Telemetry Theme' : 'Light Assure Theme'}</span>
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

      {/* Right Main Content Area: Fixed viewport height with its own independent scrollbar */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        {/* Top Bar Contract: Mobile Menu + Breadcrumb Trail on left, Theme & Primary Action on right */}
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
                setEditingMonitor(null);
                setIsMonitorModalOpen(true);
              }}
              className="px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              + Add Endpoint
            </button>
          </div>
        </header>

        {/* Mobile Quick Navigation Strip (visible only on mobile phones < md) */}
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
              { id: 'guide', label: 'Guide' },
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
                        : '100.00%'}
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
          ) : activeTab === 'incidents' ? (
            <IncidentsView
              incidents={incidents}
              monitors={monitors}
              onSelectMonitor={(id) => setSelectedMonitorId(id)}
              onRecoverMonitor={(id) => handleRunCheck(id, 'success')}
            />
          ) : (
            /* Deploy & Architecture Guide View */
            <div className="space-y-6">
              <div className="rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 p-6">
                <div className="flex items-center gap-2.5 mb-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-500" />
                  <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    Watcher Backend Verification &amp; Deployment Guide (Netlify + Render)
                  </h1>
                </div>
                <p className="text-sm text-slate-600 dark:text-neutral-400">
                  Everything is organized into a clean, modular folder structure so you never get
                  lost searching for files. Below is the complete map of how the project works and
                  how to connect Netlify and Render.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                      <Server className="w-4 h-4 text-blue-500" />
                      <span>1. Backend Fixes Applied (FastAPI + SSRF Guard)</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-neutral-400">
                      <li>
                        · <code>app/core/ssrf.py</code>: Blocks private, loopback (127.0.0.1),
                        link-local, and cloud metadata IPs (169.254.169.254) and validates DNS on
                        every redirect hop.
                      </li>
                      <li>
                        · <code>app/schemas/monitor.py</code>: Rejects unsafe URLs immediately via
                        Pydantic <code>@field_validator(&quot;url&quot;)</code>.
                      </li>
                      <li>
                        · <code>app/scheduler/scheduler.py</code>: Normalized naive/aware timestamps
                        and isolated per-monitor errors so a single failure never stops polling.
                      </li>
                      <li>
                        · <code>tests/test_ssrf.py</code>: 6 automated SSRF &amp; DNS-rebinding unit
                        tests verified passing.
                      </li>
                    </ul>
                  </div>

                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                      <Terminal className="w-4 h-4 text-emerald-500" />
                      <span>2. Clean Frontend Folder Architecture</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-neutral-400 font-mono">
                      <li>· src/api/ — client.ts, auth.ts, monitors.ts, dashboard.ts, incidents.ts</li>
                      <li>· src/components/charts/ — TelemetryCharts.tsx (Uptime &amp; Latency)</li>
                      <li>· src/features/monitors/ — MonitorsListView, MonitorDetailView, FormModal</li>
                      <li>· src/features/incidents/ — IncidentsView &amp; Event Timeline</li>
                      <li>· src/lib/ — monitoring.ts (pure logic) &amp; monitoring.test.ts</li>
                    </ul>
                  </div>
                </div>

                <div className="mt-6 p-4 rounded-lg bg-sky-50/70 dark:bg-neutral-900/70 border border-sky-200/70 dark:border-neutral-800 text-xs space-y-2.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    3-Step Live Deployment Guide: Neon (Database) → Render (Backend) → Vercel (Frontend)
                  </p>
                  <p className="text-slate-600 dark:text-neutral-300">
                    1. <strong>Neon PostgreSQL</strong>: Create a project at <code>neon.tech</code>, copy your connection string, and change the prefix from <code>postgresql://</code> to <code>postgresql+psycopg://</code> (keep <code>?sslmode=require</code> at the end).
                  </p>
                  <p className="text-slate-600 dark:text-neutral-300">
                    2. <strong>Render (FastAPI Backend)</strong>: Create a new <strong>Web Service</strong> connected to your GitHub repo. Set Build Command to <code>pip install -r requirements.txt &amp;&amp; alembic upgrade head</code> and Start Command to <code>uvicorn main:app --host 0.0.0.0 --port $PORT</code>. Add environment variables: <code>DATABASE_URL</code> (your Neon string), <code>SECRET_KEY</code> (a long random string), and <code>CORS_ORIGINS_RAW</code> (your Vercel URL, e.g. <code>https://your-app.vercel.app</code>).
                  </p>
                  <p className="text-slate-600 dark:text-neutral-300">
                    3. <strong>Vercel (React + Vite Frontend)</strong>: Import the repo on Vercel (Framework Preset: <strong>Vite</strong>, Build Command: <code>npm run build</code>, Output Directory: <code>dist</code>). Add Environment Variable <code>VITE_API_BASE_URL=https://your-render-service.onrender.com/api/v1</code> and deploy.
                  </p>
                </div>
              </div>
            </div>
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
