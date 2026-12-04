'use client';

import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { UserDto } from '@gympilot/shared';
import { useAuthStore } from '@/lib/auth-store';

export interface AuthContextValue {
  user: UserDto | null;
  initialized: boolean;
  isAuthenticated: boolean;
  setAuth: (accessToken: string, user: UserDto, refreshToken?: string) => void;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const initialized = useAuthStore((state) => state.initialized);
  const setAuth = useAuthStore((state) => state.setAuth);
  const bootstrap = useAuthStore((state) => state.bootstrap);
  const logout = useAuthStore((state) => state.logout);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      initialized,
      isAuthenticated: Boolean(user),
      setAuth,
      logout,
    }),
    [user, initialized, setAuth, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth phải được gọi bên trong <AuthProvider>.');
  }
  return context;
}
