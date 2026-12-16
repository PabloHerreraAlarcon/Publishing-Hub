import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthUser, ClientItem } from '../types';
import { api } from '../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  accessibleClients: ClientItem[];
  loading: boolean;
  login: (email: string, password: string) => Promise<{ user: AuthUser; clients: ClientItem[] }>;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessibleClients, setAccessibleClients] = useState<ClientItem[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await api.getMe();
      setUser(data.user);
      setAccessibleClients(data.clients);
    } catch {
      setUser(null);
      setAccessibleClients([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.login(email, password);
    setUser(data.user);
    setAccessibleClients(data.clients);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setAccessibleClients([]);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, accessibleClients, loading, login, logout, refreshAuth }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
