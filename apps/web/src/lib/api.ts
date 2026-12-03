import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiResponse, AuthResponseDto, UserDto } from '@gympilot/shared';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api';

let inMemoryAccessToken: string | null = null;
let inMemoryUser: UserDto | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setSession(accessToken: string, user: UserDto): void {
  inMemoryAccessToken = accessToken;
  inMemoryUser = user;
}

export function clearSession(): void {
  inMemoryAccessToken = null;
  inMemoryUser = null;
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
    refreshPromise = axios
      .post<ApiResponse<AuthResponseDto>>(
        `${API_BASE_URL}/auth/refresh-token`,
        {},
        { withCredentials: true }
      )
      .then((res) => {
        if (res.data.success) {
          setSession(res.data.data.tokens.accessToken, res.data.data.user);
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
