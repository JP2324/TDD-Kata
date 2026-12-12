import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { authApi } from '../api/auth.api';
import { onUnauthorized } from '../api/client';
import { toApiError } from '../lib/api-error';
import { clearStoredToken, getStoredToken, setStoredToken } from '../lib/token-storage';
import type { User } from '../types';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  error: string | null;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => void;
  retry: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  const restoreSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setError(null);
      setStatus('unauthenticated');
      return;
    }

    setStatus('loading');
    setError(null);

    try {
      const profile = await authApi.me();
      setUser(profile);
      setStatus('authenticated');
    } catch (err: unknown) {
      const apiErr = toApiError(err);
      if (apiErr.status === 401) {
        clearStoredToken();
        setUser(null);
        setError(null);
        setStatus('unauthenticated');
        return;
      }

      // Preserve token on transient network/server errors so the user can retry.
      setUser(null);
      setError(apiErr.message);
      setStatus('error');
    }
  }, []);

  const logout = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setError(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    return onUnauthorized(() => {
      logout();
    });
  }, [logout]);

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const result = await authApi.login({ email, password });
    setStoredToken(result.accessToken);
    setUser(result.user);
    setError(null);
    setStatus('authenticated');
    return result.user;
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string): Promise<User> => {
      const result = await authApi.register({ name, email, password });
      setStoredToken(result.accessToken);
      setUser(result.user);
      setError(null);
      setStatus('authenticated');
      return result.user;
    },
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      error,
      login,
      register,
      logout,
      retry: restoreSession,
    }),
    [status, user, error, login, register, logout, restoreSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
