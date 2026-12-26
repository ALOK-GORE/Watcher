const TOKEN_STORAGE_KEY = 'watcher_access_token';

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

export function getApiBaseUrl(): string {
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
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? `Unable to reach API: ${err.message}`
        : 'Unable to reach API. Ensure the backend server is running.';
    throw new ApiError(0, message);
  }

  if (response.status === 204) {
    return undefined as unknown as T;
  }

  const contentType = response.headers.get('content-type') || '';
  let data: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const payload = data as { detail?: string | Array<{ msg?: string }> } | null;
    let message = `Request failed (${response.status}${response.statusText ? ` ${response.statusText}` : ''})`;
    if (payload?.detail) {
      if (typeof payload.detail === 'string') {
        message = payload.detail;
      } else if (Array.isArray(payload.detail)) {
        message = payload.detail.map((d) => d.msg || JSON.stringify(d)).join(', ');
      }
    }
    throw new ApiError(response.status, message);
  }

  if (!contentType.includes('application/json')) {
    throw new ApiError(response.status, 'Unexpected non-JSON response from API server.');
  }

  return data as T;
}
