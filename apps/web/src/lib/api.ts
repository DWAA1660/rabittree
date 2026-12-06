const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'rabbittree_token';
const CACHE_PREFIX = 'rabbittree_cache:';
const QUEUE_KEY = 'rabbittree_offline_queue_v1';

export interface OfflineQueuedWrite {
  id: string;
  path: string;
  method: string;
  body: string | null;
  queuedAt: string;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const queueListeners = new Set<() => void>();

function notifyQueueListeners(): void {
  for (const fn of queueListeners) {
    try {
      fn();
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeOfflineQueue(listener: () => void): () => void {
  queueListeners.add(listener);
  return () => queueListeners.delete(listener);
}

export function getOfflineQueue(): OfflineQueuedWrite[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: OfflineQueuedWrite[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
  notifyQueueListeners();
}

export function getOfflineQueueCount(): number {
  return getOfflineQueue().length;
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearApiCache(): void {
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) keysToDelete.push(k);
    }
    for (const k of keysToDelete) localStorage.removeItem(k);
  } catch {
    // Ignore storage errors
  }
}

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  if (!navigator.onLine) {
    return { synced: 0, remaining: getOfflineQueueCount() };
  }
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const token = getToken();
  let synced = 0;
  const remaining: OfflineQueuedWrite[] = [];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (token) headers.set('Authorization', `Bearer ${token}`);
    try {
      const res = await fetch(apiUrl(`/api/v1${item.path}`), {
        method: item.method,
        headers,
        body: item.body ?? undefined,
      });
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429)) {
        // Synced (or permanent client validation error so it doesn't block the queue forever)
        synced++;
      } else {
        remaining.push(...queue.slice(i));
        break;
      }
    } catch {
      // Network dropped again mid-sync; preserve the rest of the queue
      remaining.push(...queue.slice(i));
      break;
    }
  }

  saveOfflineQueue(remaining);
  return { synced, remaining: remaining.length };
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const method = (options.method || 'GET').toUpperCase();
  const url = apiUrl(`/api/v1${path}`);

  try {
    const res = await fetch(url, { ...options, headers });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!res.ok) {
      throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
    }

    // Cache GET responses for seamless barn offline viewing
    if (method === 'GET') {
      try {
        localStorage.setItem(`${CACHE_PREFIX}${path}`, JSON.stringify(data));
      } catch {
        // Ignore quota errors
      }
    }

    return data as T;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }

    // Network/offline fallback for GET requests
    if (method === 'GET') {
      const cached = localStorage.getItem(`${CACHE_PREFIX}${path}`);
      if (cached) return JSON.parse(cached) as T;
    }

    // True Offline Barn Write Queue: queue JSON POST/PUT/DELETE mutations when offline instead of failing!
    const isQueueableMutation =
      (method === 'POST' || method === 'PUT' || method === 'DELETE') &&
      !isFormData &&
      !path.startsWith('/auth/') &&
      !path.startsWith('/geo/');

    if (isQueueableMutation && (!navigator.onLine || err instanceof TypeError)) {
      const queue = getOfflineQueue();
      queue.push({
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        path,
        method,
        body: typeof options.body === 'string' ? options.body : null,
        queuedAt: new Date().toISOString(),
      });
      saveOfflineQueue(queue);
      let parsedBody: any = {};
      try {
        parsedBody = typeof options.body === 'string' ? JSON.parse(options.body) : {};
      } catch {
        parsedBody = {};
      }
      return { offlineQueued: true, ...parsedBody } as T;
    }

    throw err;
  }
}

export async function downloadWithAuth(path: string, filename: string): Promise<void> {
  const token = getToken();
  const res = await fetch(apiUrl(`/api/v1${path}`), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
