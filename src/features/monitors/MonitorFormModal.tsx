import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, Globe } from 'lucide-react';
import { MonitorRecord, validateSafeMonitorUrl } from '../../lib/monitoring';
import { MonitorCreatePayload, MonitorUpdatePayload } from '../../api/monitors';

interface MonitorFormModalProps {
  isOpen: boolean;
  initialMonitor?: MonitorRecord | null;
  onClose: () => void;
  onSubmitCreate: (payload: MonitorCreatePayload) => Promise<void>;
  onSubmitUpdate: (monitorId: number, payload: MonitorUpdatePayload) => Promise<void>;
}

export const MonitorFormModal: React.FC<MonitorFormModalProps> = ({
  isOpen,
  initialMonitor,
  onClose,
  onSubmitCreate,
  onSubmitUpdate,
}) => {
  const isEdit = Boolean(initialMonitor);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('https://');
  const [intervalSeconds, setIntervalSeconds] = useState(60);
  const [timeoutSeconds, setTimeoutSeconds] = useState(10);
  const [expectedStatusCode, setExpectedStatusCode] = useState(200);
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialMonitor) {
      setName(initialMonitor.name);
      setUrl(initialMonitor.url);
      setIntervalSeconds(initialMonitor.interval_seconds);
      setTimeoutSeconds(initialMonitor.timeout_seconds);
      setExpectedStatusCode(initialMonitor.expected_status_code);
      setIsActive(initialMonitor.is_active);
    } else {
      setName('');
      setUrl('https://');
      setIntervalSeconds(60);
      setTimeoutSeconds(10);
      setExpectedStatusCode(200);
      setIsActive(true);
    }
    setError(null);
  }, [initialMonitor, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Endpoint name is required.');
      return;
    }

    const ssrfCheck = validateSafeMonitorUrl(url);
    if (!ssrfCheck.valid) {
      setError(ssrfCheck.error || 'Invalid endpoint URL.');
      return;
    }

    if (intervalSeconds < 30 || intervalSeconds > 86400) {
      setError('Check interval must be between 30 and 86,400 seconds.');
      return;
    }

    if (timeoutSeconds < 1 || timeoutSeconds > 60) {
      setError('Request timeout must be between 1 and 60 seconds.');
      return;
    }

    if (expectedStatusCode < 100 || expectedStatusCode > 599) {
      setError('Expected status code must be between 100 and 599.');
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit && initialMonitor) {
        await onSubmitUpdate(initialMonitor.id, {
          name: name.trim(),
          url: url.trim(),
          interval_seconds: intervalSeconds,
          timeout_seconds: timeoutSeconds,
          expected_status_code: expectedStatusCode,
          is_active: isActive,
        });
      } else {
        await onSubmitCreate({
          name: name.trim(),
          url: url.trim(),
          interval_seconds: intervalSeconds,
          timeout_seconds: timeoutSeconds,
          expected_status_code: expectedStatusCode,
        });
      }
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save monitor');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="monitor-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-neutral-800 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2
              id="monitor-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {isEdit ? 'Edit Endpoint Configuration' : 'Create Endpoint'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="monitor-name-input"
              className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5"
            >
              Endpoint Name
            </label>
            <input
              id="monitor-name-input"
              type="text"
              required
              placeholder="e.g. Production Auth Service"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="monitor-url-input"
              className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5"
            >
              Endpoint URL (HTTP / HTTPS)
            </label>
            <input
              id="monitor-url-input"
              type="text"
              required
              placeholder="https://api.example.com/health"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-neutral-400">
              Protected by SSRF Guard: Private, loopback (127.0.0.1), and metadata IPs are blocked.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="monitor-interval-input"
                className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5"
              >
                Interval (sec)
              </label>
              <input
                id="monitor-interval-input"
                type="number"
                min={30}
                max={86400}
                value={intervalSeconds}
                onChange={(e) => setIntervalSeconds(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="monitor-timeout-input"
                className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5"
              >
                Timeout (sec)
              </label>
              <input
                id="monitor-timeout-input"
                type="number"
                min={1}
                max={60}
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="monitor-status-input"
                className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5"
              >
                Expected HTTP
              </label>
              <input
                id="monitor-status-input"
                type="number"
                min={100}
                max={599}
                value={expectedStatusCode}
                onChange={(e) => setExpectedStatusCode(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0A0D12] border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {isEdit && (
            <div className="flex items-center justify-between pt-2">
              <label
                htmlFor="monitor-active-checkbox"
                className="text-xs font-medium text-slate-700 dark:text-neutral-300"
              >
                Active Polling Enabled
              </label>
              <input
                id="monitor-active-checkbox"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Endpoint'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
