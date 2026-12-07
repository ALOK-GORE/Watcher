import { apiRequest, setStoredToken } from './client';
import { UserRecord } from '../lib/monitoring';

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: UserRecord;
}

export async function registerUser(email: string, password: string): Promise<UserRecord> {
  return apiRequest<UserRecord>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function loginUser(email: string, password: string): Promise<LoginResponse> {
  const res = await apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setStoredToken(res.access_token);
  return res;
}

export async function fetchCurrentUser(): Promise<UserRecord> {
  return apiRequest<UserRecord>('/auth/me');
}

export function logoutUser(): void {
  setStoredToken(null);
}
