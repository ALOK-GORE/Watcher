const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string) || '/api/v1';
const TOKEN_STORAGE_KEY = 'watcher_access_token';
const DEFAULT_DEMO_TOKEN = 'watcher-demo-jwt-token-2026';

export function getStoredToken(): string {
  const saved = sessionStorage.getItem(TOKEN_STORAGE_KEY);
  if (saved !== null) {
    return saved;
  }
  sessionStorage.setItem(TOKEN_STORAGE_KEY, DEFAULT_DEMO_TOKEN);
  return DEFAULT_DEMO_TOKEN;
}

export function setStoredToken(token: string | null): void {
  if (token === null) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, '');
  } else {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  }
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as unknown as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const payload = data as { detail?: string | Array<{ msg?: string }> } | null;
    let message = `Request failed (${response.status})`;
    if (payload?.detail) {
      if (typeof payload.detail === 'string') {
        message = payload.detail;
      } else if (Array.isArray(payload.detail)) {
        message = payload.detail.map((d) => d.msg || JSON.stringify(d)).join(', ');
      }
    }
    throw new ApiError(response.status, message);
  }

  return data as T;
}
