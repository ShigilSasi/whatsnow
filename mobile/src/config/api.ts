import { Platform } from 'react-native';

function resolveDefaultApiUrl(): string {
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8000';
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    const port = window.location.port;
    if (port !== '8081' && port !== '8082') {
      return window.location.origin;
    }
  }
  return 'http://localhost:8000';
}

// Android Emulator connects to host localhost via 10.0.2.2.
// When hosted directly by FastAPI or Render, uses the same origin automatically.
export const DEFAULT_API_URL = resolveDefaultApiUrl();

export function buildWsUrl(apiUrl: string, path: string, token?: string | null): string {
  const cleanBase = apiUrl.replace(/\/+$/, '');
  const wsBase = cleanBase.startsWith('https://')
    ? cleanBase.replace(/^https:\/\//, 'wss://')
    : cleanBase.replace(/^http:\/\//, 'ws://');
  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${wsBase}${path}${query}`;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  baseUrl: string,
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const { method = 'GET', token, body } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { detail: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    const detail = parsed?.detail || parsed?.message || `Request failed (${res.status})`;
    throw new ApiError(res.status, typeof detail === 'string' ? detail : JSON.stringify(detail));
  }

  return parsed as T;
}
