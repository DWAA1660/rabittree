import React, { createContext, useContext, useEffect, useState } from 'react';
import type { RabbitrySettings, SpeciesMode } from '@rabbittree/shared';
import {
  ApiError,
  apiFetch,
  clearApiCache,
  flushOfflineQueue,
  getOfflineQueueCount,
  getToken,
  setToken,
  setOfflineAccount,
  subscribeOfflineQueue,
} from '../lib/api';

interface UserInfo {
  id: string;
  email: string;
  ownerName: string;
}

const AUTH_CACHE_KEY = 'rabbittree_auth_snapshot_v1';

function tokenSubject(token: string): string | undefined {
  try {
    // Only match cached browser state here; the API verifies the signature and permissions.
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  } catch {
    return undefined;
  }
}

interface AuthContextValue {
  user: UserInfo | null;
  settings: RabbitrySettings | null;
  loading: boolean;
  isOffline: boolean;
  offlineQueueCount: number;
  syncingQueue: boolean;
  syncOfflineQueue: () => Promise<{ synced: number; remaining: number }>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    ownerName: string;
    rabbitryName: string;
    prefix?: string;
    speciesMode?: SpeciesMode;
    seedDemo?: boolean;
  }) => Promise<void>;
  logout: () => void;
  refreshSettings: () => Promise<void>;
  setSettings: React.Dispatch<React.SetStateAction<RabbitrySettings | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [settings, setSettings] = useState<RabbitrySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [offlineQueueCount, setOfflineQueueCount] = useState(() => getOfflineQueueCount());
  const [syncingQueue, setSyncingQueue] = useState(false);

  async function syncOfflineQueue() {
    setSyncingQueue(true);
    try {
      return await flushOfflineQueue();
    } finally {
      setSyncingQueue(false);
    }
  }

  useEffect(() => {
    const unsub = subscribeOfflineQueue(() => {
      setOfflineQueueCount(getOfflineQueueCount());
    });
    const onOnline = () => {
      setIsOffline(false);
      // Automatically replay queued barn writes as soon as connection returns!
      if (getOfflineQueueCount() > 0) {
        syncOfflineQueue();
      }
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }

    // Hydrate from cached snapshot immediately so offline barn startups never kick users out
    try {
      const snap = localStorage.getItem(AUTH_CACHE_KEY);
      if (snap) {
        const parsed = JSON.parse(snap);
        // Bind a persisted snapshot to its own session; browser tabs can change the token.
        if (!parsed?.user?.id || parsed.user.id !== tokenSubject(token)) throw new Error('Snapshot belongs to another account');
        setOfflineAccount(parsed.user.id);
        setUser(parsed.user);
        if (parsed?.settings) setSettings(parsed.settings);
      }
    } catch {
      // Ignore corrupt snapshot
    }

    apiFetch<{ user: UserInfo; settings: RabbitrySettings; refreshedToken?: string }>('/auth/me')
      .then((res) => {
        if (getToken() !== token || !res.user?.id || res.user.id !== tokenSubject(token)) return;
        if (res.refreshedToken) {
          setToken(res.refreshedToken);
        }
        setOfflineAccount(res.user.id);
        setUser(res.user);
        setSettings(res.settings);
        try {
          localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ user: res.user, settings: res.settings }));
        } catch {
          // Ignore quota errors
        }
        // Flush any queued offline writes once session is verified online
        if (navigator.onLine && getOfflineQueueCount() > 0) {
          syncOfflineQueue();
        }
      })
      .catch((err) => {
        if (getToken() !== token) return;
        // ONLY sign out on explicit 401 Unauthorized — never log out a breeder because Wi-Fi dropped in the barn!
        if (err instanceof ApiError && err.status === 401) {
          setToken(null);
          setOfflineAccount(null);
          setUser(null);
          setSettings(null);
          localStorage.removeItem(AUTH_CACHE_KEY);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(email: string, password: string) {
    clearApiCache();
    const res = await apiFetch<{ token: string; user: UserInfo; settings: RabbitrySettings }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(res.token);
    setOfflineAccount(res.user.id);
    setUser(res.user);
    setSettings(res.settings);
    try {
      localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ user: res.user, settings: res.settings }));
    } catch {
      // Ignore
    }
    if (navigator.onLine && getOfflineQueueCount()) void syncOfflineQueue();
  }

  async function register(payload: {
    email: string;
    password: string;
    ownerName: string;
    rabbitryName: string;
    prefix?: string;
    speciesMode?: SpeciesMode;
    seedDemo?: boolean;
  }) {
    clearApiCache();
    const res = await apiFetch<{ token: string; user: UserInfo; settings: RabbitrySettings }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setToken(res.token);
    setOfflineAccount(res.user.id);
    setUser(res.user);
    setSettings(res.settings);
    try {
      localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ user: res.user, settings: res.settings }));
    } catch {
      // Ignore
    }
  }

  function logout() {
    setToken(null);
    setOfflineAccount(null);
    setUser(null);
    setSettings(null);
    clearApiCache();
    localStorage.removeItem(AUTH_CACHE_KEY);
  }

  async function refreshSettings() {
    const data = await apiFetch<RabbitrySettings>('/settings');
    setSettings(data);
    if (user) {
      try {
        localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ user, settings: data }));
      } catch {
        // Ignore
      }
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        loading,
        isOffline,
        offlineQueueCount,
        syncingQueue,
        syncOfflineQueue,
        login,
        register,
        logout,
        refreshSettings,
        setSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
