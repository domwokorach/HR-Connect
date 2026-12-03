import axios, { AxiosError, create, isAxiosError, type AxiosRequestConfig } from 'axios';
import { Linking, Platform } from 'react-native';
import { apiBaseUrl, apiConfigured } from './config';
import { clientType, getAccess, getRefresh, setAccess, setRefresh } from './token-store';

export class ApiNotConfiguredError extends Error { constructor() { super('EXPO_PUBLIC_API_URL is not set for this build; set it to the API origin and re-export.'); this.name = 'ApiNotConfiguredError'; } }
if (!apiConfigured()) console.error('[config] EXPO_PUBLIC_API_URL is not set for this build. API calls are disabled until it is set and the app is re-exported.');

export const http = create({ baseURL: `${apiBaseUrl()}/api`, timeout: 20000, withCredentials: true, headers: { 'X-Client-Type': clientType } });

export interface SessionUser { id: string; email: string; role: 'ADMIN' | 'MANAGER' | 'STAFF'; fullName: string; employeeId: string | null; mustChangePassword: boolean }
interface AuthResponse { accessToken: string; refreshToken?: string; user: SessionUser }

let onExpired: () => void = () => {};
export const setSessionExpiredHandler = (fn: () => void) => { onExpired = fn; };

export type ErrorKind = 'config' | 'offline' | 'denied' | 'disabled' | 'maintenance' | 'database' | 'server' | 'rate' | 'credentials' | 'expired' | 'other';

/** Dev-only breadcrumb with the original failure; only method/url/status/code, never bodies, headers or tokens. */
function logDiagnostic(e: AxiosError, code?: string) {
  if (__DEV__) console.warn('[api]', e.config?.method?.toUpperCase(), e.config?.url, e.response?.status ?? e.code ?? 'no response', code ?? '', e.message);
}

/** Classify a failure so screens can pick the right recovery; `message` is always safe to show the user. */
export function describeError(e: unknown): { kind: ErrorKind; message: string; retryable: boolean } {
  if (e instanceof ApiNotConfiguredError) return { kind: 'config', message: 'This app is not configured to reach the service. Please contact your administrator.', retryable: false };
  if (isAxiosError(e)) {
    const body = e.response?.data as { error?: string; code?: string } | undefined;
    const status = e.response?.status;
    logDiagnostic(e, body?.code);
    if (!e.response) return { kind: 'offline', message: 'Unable to connect to the service. Please check your connection and try again.', retryable: true };
    if (status === 429) return { kind: 'rate', message: 'Too many login attempts. Please try again later.', retryable: false };
    if (status === 401) {
      // A failed sign-in means bad credentials; a 401 anywhere else (after the refresh attempt) means the session is gone.
      if (e.config?.url?.startsWith('/auth/login')) return { kind: 'credentials', message: 'Incorrect email or password.', retryable: false };
      return { kind: 'expired', message: 'Your session has expired. Please sign in again.', retryable: false };
    }
    if (body?.code === 'ACCOUNT_DISABLED') return { kind: 'disabled', message: 'This account is disabled. Please contact your administrator.', retryable: false };
    if (status === 403) return { kind: 'denied', message: body?.error ?? 'You do not have permission to view this.', retryable: false };
    // Schema behind the code needs an administrator to apply migrations; retrying cannot help.
    if (body?.code === 'SCHEMA_OUT_OF_DATE') return { kind: 'maintenance', message: 'Database maintenance is required. Please contact your administrator.', retryable: false };
    if (body?.code === 'DATABASE_UNAVAILABLE' || body?.code === 'CONFIG_INVALID') return { kind: 'database', message: 'The service is temporarily unavailable. Please try again shortly.', retryable: true };
    if (status && status >= 500) return { kind: 'server', message: 'The service is temporarily unavailable. Please try again shortly.', retryable: [502, 503, 504].includes(status) };
    if (body?.error) return { kind: 'other', message: body.error, retryable: false };
    return { kind: 'other', message: `Request failed (${status})`, retryable: false };
  }
  return { kind: 'other', message: e instanceof Error ? e.message : String(e), retryable: false };
}

/** Turn any failure into an Error whose message is safe to show the user. */
export const errorMessage = (e: unknown): string => describeError(e).message;

http.interceptors.request.use((cfg) => {
  if (!apiConfigured()) throw new ApiNotConfiguredError(); // never send to a relative URL: that would hit the frontend origin
  const t = getAccess();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

let refreshing: Promise<SessionUser | null> | null = null;

/** Single-flight refresh: concurrent 401s share one rotation (rotating tokens must never be replayed). */
export function refreshSession(): Promise<SessionUser | null> {
  refreshing ??= (async () => {
    try {
      if (!apiConfigured()) return null;
      const stored = await getRefresh();
      if (clientType === 'mobile' && !stored) return null;
      const { data } = await axios.post<AuthResponse>(`${http.defaults.baseURL}/auth/refresh`, clientType === 'mobile' ? { refreshToken: stored } : {}, {
        withCredentials: true, headers: { 'X-Client-Type': clientType }, timeout: 20000,
      });
      setAccess(data.accessToken);
      if (data.refreshToken) await setRefresh(data.refreshToken, rememberSession);
      return data.user;
    } catch (e) {
      if (isAxiosError(e) && e.response?.status === 401) { setAccess(null); await setRefresh(null); }
      return null;
    } finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

http.interceptors.response.use((r) => r, async (error: AxiosError) => {
  const cfg = error.config as (AxiosRequestConfig & { _retried?: boolean }) | undefined;
  const isAuthCall = cfg?.url?.startsWith('/auth/login') || cfg?.url?.startsWith('/auth/refresh');
  if (error.response?.status === 401 && cfg && !cfg._retried && !isAuthCall) {
    cfg._retried = true;
    const user = await refreshSession();
    if (user) { cfg.headers = { ...cfg.headers, Authorization: `Bearer ${getAccess()}` } as never; return http(cfg); }
    onExpired();
  }
  return Promise.reject(error);
});

let rememberSession = true;

export async function loginRequest(email: string, password: string, remember = true): Promise<SessionUser> {
  const { data } = await http.post<AuthResponse>('/auth/login', { email, password, remember });
  rememberSession = remember;
  setAccess(data.accessToken);
  if (data.refreshToken) await setRefresh(data.refreshToken, remember);
  return data.user;
}

export async function logoutRequest() {
  try { await http.post('/auth/logout', clientType === 'mobile' ? { refreshToken: await getRefresh() } : {}); } catch { /* best effort */ }
  setAccess(null); await setRefresh(null);
}

// Thin typed helpers — they unwrap `.data` so screens stay readable.
export const get = <T>(url: string, params?: Record<string, unknown>) => http.get<T>(url, { params }).then((r) => r.data);
export const post = <T = unknown>(url: string, body?: unknown) => http.post<T>(url, body).then((r) => r.data);
export const patch = <T = unknown>(url: string, body?: unknown) => http.patch<T>(url, body).then((r) => r.data);
export const del = <T = unknown>(url: string) => http.delete<T>(url).then((r) => r.data);

export async function uploadFile(asset: { uri: string; name: string; mimeType?: string | null }, kind: 'leave_document' | 'resume'): Promise<string> {
  const form = new FormData();
  if (Platform.OS === 'web') form.append('file', await (await fetch(asset.uri)).blob(), asset.name);
  else form.append('file', { uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/octet-stream' } as never);
  const { data } = await http.post<{ id: string }>('/uploads', form, { params: { kind }, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 });
  return data.id;
}

/** Files are fetched through a short-lived signed link so the browser/OS viewer needs no auth header. */
export async function openFile(id: string) {
  const { url } = await post<{ url: string }>(`/uploads/${id}/link`);
  await Linking.openURL(`${apiBaseUrl()}${url}`);
}
