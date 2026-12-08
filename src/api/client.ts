import { handleLocalFallbackRequest } from './localFallback';

const TOKEN_STORAGE_KEY = 'watcher_access_token';
const CUSTOM_API_URL_KEY = 'watcher_custom_api_url';

export function normalizeApiBaseUrl(rawUrl: string | undefined | null): string {
  const cleaned = (rawUrl || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (!cleaned) {
    return '/api/v1';
  }
  if (/^https?:\/\//i.test(cleaned)) {
    if (!cleaned.endsWith('/api/v1')) {
      return `${cleaned}/api/v1`;
    }
    return cleaned;
  }
  return cleaned;
}

export function getStoredToken(): string | null {
  const saved = sessionStorage.getItem(TOKEN_STORAGE_KEY);
  return saved && saved.trim() ? saved.trim() : null;
}

export function setStoredToken(token: string | null): void {
  if (!token) {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } else {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  }
}

export function getCustomApiBaseUrl(): string {
  try {
    return localStorage.getItem(CUSTOM_API_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function setCustomApiBaseUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (!trimmed) {
      localStorage.removeItem(CUSTOM_API_URL_KEY);
    } else {
      localStorage.setItem(CUSTOM_API_URL_KEY, normalizeApiBaseUrl(trimmed));
    }
  } catch {
    // ignore storage errors
  }
}

export function getApiBaseUrl(): string {
  const custom = getCustomApiBaseUrl();
  if (custom) {
    return normalizeApiBaseUrl(custom);
  }
  return normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL as string | undefined);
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
  const baseUrl = getApiBaseUrl();

  // If the user previously authenticated with a local fallback token, route auth/me to fallback
  if (token && token.startsWith('watcher-local-jwt-') && path === '/auth/me') {
    return handleLocalFallbackRequest<T>(
      path,
      options,
      token,
      (status, message) => new ApiError(status, message)
    );
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers,
    });
  } catch {
    // NetworkError / CORS / unreachable backend: fall back seamlessly to browser persistence
    return handleLocalFallbackRequest<T>(
      path,
      options,
      token,
      (status, message) => new ApiError(status, message)
    );
  }

  // If deployed as a static site without VITE_API_BASE_URL set, relative /api/v1 returns HTML or 404/405/502/503
  const contentType = response.headers.get('content-type') || '';
  if (
    response.status !== 204 &&
    (!contentType.includes('application/json') ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504 ||
      (baseUrl === '/api/v1' && (response.status === 404 || response.status === 405)))
  ) {
    return handleLocalFallbackRequest<T>(
      path,
      options,
      token,
      (status, message) => new ApiError(status, message)
    );
  }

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
