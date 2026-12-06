import { create } from 'zustand';
import type { ApiResponse, AuthResponseDto, UserDto } from '@gympilot/shared';
import { apiClient, clearSession, getStoredRefreshToken, setSession } from '@/lib/api';

interface AuthState {
  user: UserDto | null;
  initialized: boolean;
  setAuth: (accessToken: string, user: UserDto, refreshToken?: string) => void;
  bootstrap: () => Promise<void>;
  logout: () => Promise<void>;
}

let bootstrapPromise: Promise<void> | null = null;
let authEpoch = 0;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initialized: false,

  setAuth: (accessToken, user, refreshToken) => {
    authEpoch += 1;
    setSession(accessToken, user, refreshToken);
    bootstrapPromise = Promise.resolve();
    set({ user, initialized: true });
  },

  bootstrap: async () => {
    if (get().user) {
      set({ initialized: true });
      return;
    }
    if (bootstrapPromise) return bootstrapPromise;
    const epochAtStart = authEpoch;
    const storedRefreshToken = getStoredRefreshToken();
    bootstrapPromise = apiClient
      .post<
        ApiResponse<{
          authenticated: boolean;
          user: UserDto | null;
          tokens: AuthResponseDto['tokens'] | null;
        }>
      >('/auth/session', storedRefreshToken ? { refreshToken: storedRefreshToken } : {})
      .then((res) => {
        if (epochAtStart !== authEpoch) return;
        if (res.data.success && res.data.data.authenticated && res.data.data.user && res.data.data.tokens) {
          setSession(
            res.data.data.tokens.accessToken,
            res.data.data.user,
            res.data.data.tokens.refreshToken
          );
          set({ user: res.data.data.user, initialized: true });
        } else {
          clearSession();
          set({ user: null, initialized: true });
        }
      })
      .catch(() => {
        if (epochAtStart !== authEpoch) return;
        clearSession();
        set({ user: null, initialized: true });
      });
    return bootstrapPromise;
  },

  logout: async () => {
    authEpoch += 1;
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Clear local session even if server cookie already expired
    } finally {
      clearSession();
      bootstrapPromise = null;
      set({ user: null, initialized: true });
    }
  },
}));
