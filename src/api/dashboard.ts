import { apiRequest } from './client';
import { DashboardSummary } from '../lib/monitoring';

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>('/dashboard/summary');
}
