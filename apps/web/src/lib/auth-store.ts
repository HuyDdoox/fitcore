import { create } from 'zustand';
import type { ApiResponse, AuthResponseDto, UserDto } from '@gympilot/shared';
import { apiClient, clearSession, setSession } from '@/lib/api';

interface AuthState {
  user: UserDto | null;
  initialized: boolean;
  setAuth: (accessToken: string, user: UserDto) => void;
  bootstrap: () => Promise<void>;
  logout: () => Promise<void>;
}

let bootstrapPromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  initialized: false,

  setAuth: (accessToken, user) => {
    setSession(accessToken, user);
    set({ user, initialized: true });
  },

  bootstrap: async () => {
    if (bootstrapPromise) return bootstrapPromise;
    bootstrapPromise = apiClient
      .post<ApiResponse<AuthResponseDto>>('/auth/refresh-token')
      .then((res) => {
        if (res.data.success) {
          setSession(res.data.data.tokens.accessToken, res.data.data.user);
          set({ user: res.data.data.user, initialized: true });
        } else {
          clearSession();
          set({ user: null, initialized: true });
        }
      })
      .catch(() => {
        clearSession();
        set({ user: null, initialized: true });
      });
    return bootstrapPromise;
  },

  logout: async () => {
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
