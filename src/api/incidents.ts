import { apiRequest } from './client';
import { IncidentRecord, IncidentEventRecord } from '../lib/monitoring';

export async function fetchIncidents(
  statusFilter?: 'open' | 'resolved'
): Promise<IncidentRecord[]> {
  const query = statusFilter ? `?status_filter=${statusFilter}` : '';
  return apiRequest<IncidentRecord[]>(`/incidents${query}`);
}

export async function fetchIncidentEvents(incidentId: number): Promise<IncidentEventRecord[]> {
  return apiRequest<IncidentEventRecord[]>(`/incidents/${incidentId}/events`);
}
