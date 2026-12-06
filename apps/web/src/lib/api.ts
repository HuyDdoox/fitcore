import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { ApiResponse, AuthResponseDto, UserDto } from '@gympilot/shared';

export const DEFAULT_CLOUD_API_URL = 'https://fitcore-api-oylw.onrender.com/api';

export function resolveApiBaseUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_CLOUD_API_URL;

  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)
  ) {
    return DEFAULT_CLOUD_API_URL;
  }

  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

export const API_BASE_URL = resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_URL);
const REFRESH_TOKEN_STORAGE_KEY = 'fitcore_rt';

let inMemoryAccessToken: string | null = null;
let inMemoryUser: UserDto | null = null;
let refreshPromise: Promise<string | null> | null = null;

const CLIENT_CACHE_TTL_MS = 15_000;
const SAFE_GET_CACHE_PREFIXES = [
  '/home',
  '/plans',
  '/branches',
  '/vouchers/public',
  '/portal/trainers',
  '/posts',
  '/reviews',
  '/classes/sessions',
  '/classes/catalog',
];
const clientGetCache = new Map<string, { response: AxiosResponse; expiresAt: number }>();
const clientInFlightGets = new Map<string, Promise<AxiosResponse>>();
let onClientMutationCallback: ((url: string) => void) | null = null;

function isSafeCacheableUrl(url: string): boolean {
  const path = url.split('?')[0];
  if (path.endsWith('/admin')) return false;
  return SAFE_GET_CACHE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function invalidateClientApiCache(): void {
  clientGetCache.clear();
  clientInFlightGets.clear();
}

export function registerClientMutationListener(cb: ((url: string) => void) | null): void {
  onClientMutationCallback = cb;
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSession(accessToken: string, user: UserDto, refreshToken?: string): void {
  const tokenChanged = inMemoryAccessToken !== accessToken;
  inMemoryAccessToken = accessToken;
  inMemoryUser = user;
  invalidateClientApiCache();
  if (typeof window !== 'undefined') {
    if (refreshToken) {
      try {
        window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
      } catch {
        // Ignore storage quota errors in restricted browser modes
      }
    }
    if (tokenChanged) {
      window.dispatchEvent(new Event('fitcore:auth-changed'));
    }
  }
}

export function clearSession(): void {
  const hadSession = inMemoryAccessToken !== null || inMemoryUser !== null;
  inMemoryAccessToken = null;
  inMemoryUser = null;
  invalidateClientApiCache();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    if (hadSession) {
      window.dispatchEvent(new Event('fitcore:auth-changed'));
    }
  }
}

export function getCurrentUser(): UserDto | null {
  return inMemoryUser;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  const method = (config.method ?? 'get').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    invalidateClientApiCache();
  }
  return config;
});

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    const storedRefreshToken = getStoredRefreshToken();
    refreshPromise = axios
      .post<ApiResponse<AuthResponseDto>>(
        `${API_BASE_URL}/auth/refresh-token`,
        storedRefreshToken ? { refreshToken: storedRefreshToken } : {},
        { withCredentials: true }
      )
      .then((res) => {
        if (res.data.success) {
          setSession(
            res.data.data.tokens.accessToken,
            res.data.data.user,
            res.data.data.tokens.refreshToken
          );
          return res.data.data.tokens.accessToken;
        }
        clearSession();
        return null;
      })
      .catch(() => {
        clearSession();
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => {
    const method = (response.config.method ?? 'get').toUpperCase();
    const url = response.config.url ?? '';
    if (
      method !== 'GET' &&
      method !== 'HEAD' &&
      response.status >= 200 &&
      response.status < 300 &&
      !url.includes('/auth/refresh') &&
      !url.includes('/auth/session')
    ) {
      invalidateClientApiCache();
      onClientMutationCallback?.(url);
    }
    return response;
  },
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh') &&
      !original.url?.includes('/auth/session')
    ) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
    }
    return Promise.reject(error);
  }
);

const rawApiGet = apiClient.get.bind(apiClient);
apiClient.get = (function cachedGet<T = unknown, R = AxiosResponse<T>, D = unknown>(
  url: string,
  config?: AxiosRequestConfig<D>
): Promise<R> {
  const bypass =
    typeof window === 'undefined' ||
    !isSafeCacheableUrl(url) ||
    Boolean(config?.params) ||
    (config?.headers as Record<string, unknown> | undefined)?.['x-bypass-cache'] === '1';

  if (bypass) {
    return rawApiGet(url, config) as Promise<R>;
  }

  const cached = clientGetCache.get(url);
  if (cached && Date.now() < cached.expiresAt) {
    return Promise.resolve(cached.response as R);
  }

  const existing = clientInFlightGets.get(url);
  if (existing) {
    return existing as Promise<R>;
  }

  const reqPromise = rawApiGet<T, AxiosResponse<T>, D>(url, config)
    .then((res) => {
      if (res.status === 200) {
        clientGetCache.set(url, {
          response: res,
          expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
        });
      }
      return res;
    })
    .finally(() => {
      clientInFlightGets.delete(url);
    });

  clientInFlightGets.set(url, reqPromise);
  return reqPromise as Promise<R>;
}) as typeof apiClient.get;

export function prefetchApiUrl(url: string): void {
  if (typeof window === 'undefined' || !isSafeCacheableUrl(url)) return;
  const cached = clientGetCache.get(url);
  if (cached && Date.now() < cached.expiresAt) return;
  if (clientInFlightGets.has(url)) return;
  void apiClient.get(url).catch(() => {});
}
