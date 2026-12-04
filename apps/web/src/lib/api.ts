import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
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

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSession(accessToken: string, user: UserDto, refreshToken?: string): void {
  inMemoryAccessToken = accessToken;
  inMemoryUser = user;
  if (typeof window !== 'undefined' && refreshToken) {
    try {
      window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
    } catch {
      // Ignore storage quota errors in restricted browser modes
    }
  }
}

export function clearSession(): void {
  inMemoryAccessToken = null;
  inMemoryUser = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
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
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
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
