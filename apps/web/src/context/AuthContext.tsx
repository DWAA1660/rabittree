import React, { createContext, useContext, useEffect, useState } from 'react';
import type { RabbitrySettings } from '@rabbittree/shared';
import { apiFetch, getToken, setToken } from '../lib/api';

interface UserInfo {
  id: string;
  email: string;
  ownerName: string;
}

interface AuthContextValue {
  user: UserInfo | null;
  settings: RabbitrySettings | null;
  loading: boolean;
  isOffline: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    ownerName: string;
    rabbitryName: string;
    prefix?: string;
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

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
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
    apiFetch<{ user: UserInfo; settings: RabbitrySettings }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        setSettings(res.settings);
      })
      .catch(() => {
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(email: string, password: string) {
    const res = await apiFetch<{ token: string; user: UserInfo; settings: RabbitrySettings }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(res.token);
    setUser(res.user);
    setSettings(res.settings);
  }

  async function register(payload: {
    email: string;
    password: string;
    ownerName: string;
    rabbitryName: string;
    prefix?: string;
    seedDemo?: boolean;
  }) {
    const res = await apiFetch<{ token: string; user: UserInfo; settings: RabbitrySettings }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setToken(res.token);
    setUser(res.user);
    setSettings(res.settings);
  }

  function logout() {
    setToken(null);
    setUser(null);
    setSettings(null);
  }

  async function refreshSettings() {
    const data = await apiFetch<RabbitrySettings>('/settings');
    setSettings(data);
  }

  return (
    <AuthContext.Provider
      value={{ user, settings, loading, isOffline, login, register, logout, refreshSettings, setSettings }}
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
