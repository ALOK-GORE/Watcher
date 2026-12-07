import { apiRequest } from './client';
import { MonitorRecord, CheckResultRecord } from '../lib/monitoring';

export interface MonitorCreatePayload {
  name: string;
  url: string;
  interval_seconds: number;
  timeout_seconds: number;
  expected_status_code: number;
}

export interface MonitorUpdatePayload {
  name?: string;
  url?: string;
  interval_seconds?: number;
  timeout_seconds?: number;
  expected_status_code?: number;
  is_active?: boolean;
}

export interface ManualCheckResponse {
  message: string;
  result_id: number;
  is_success: boolean;
  status_code?: number | null;
  latency_ms?: number | null;
  error_message?: string | null;
  checked_at?: string;
}

export async function fetchMonitors(): Promise<MonitorRecord[]> {
  return apiRequest<MonitorRecord[]>('/monitors');
}

export async function fetchMonitorById(monitorId: number): Promise<MonitorRecord> {
  return apiRequest<MonitorRecord>(`/monitors/${monitorId}`);
}

export async function createMonitor(payload: MonitorCreatePayload): Promise<MonitorRecord> {
  return apiRequest<MonitorRecord>('/monitors', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateMonitor(
  monitorId: number,
  payload: MonitorUpdatePayload
): Promise<MonitorRecord> {
  return apiRequest<MonitorRecord>(`/monitors/${monitorId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteMonitor(monitorId: number): Promise<void> {
  return apiRequest<void>(`/monitors/${monitorId}`, {
    method: 'DELETE',
  });
}

export async function triggerMonitorCheck(
  monitorId: number,
  simulate?: 'success' | 'failure'
): Promise<ManualCheckResponse> {
  return apiRequest<ManualCheckResponse>(`/monitors/${monitorId}/check`, {
    method: 'POST',
    body: simulate ? JSON.stringify({ simulate }) : undefined,
  });
}

export async function fetchMonitorChecks(
  monitorId: number,
  limit: number = 50
): Promise<CheckResultRecord[]> {
  return apiRequest<CheckResultRecord[]>(`/monitors/${monitorId}/checks?limit=${limit}`);
}
