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
  failure?: string;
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

export class ApiResponseError extends ApiError {
  constructor() {
    super('RabbitTree received an unexpected response from the server. Try again in a moment.', 502);
  }
}

const responseErrorListeners = new Set<() => void>();

export function subscribeApiResponseErrors(listener: () => void): () => void {
  responseErrorListeners.add(listener);
  return () => responseErrorListeners.delete(listener);
}

async function readApiResponse(res: Response): Promise<unknown> {
  // A response that explicitly means “no content” is a legitimate acknowledgement.
  if (res.status === 204 || res.status === 205) return null;

  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
    if (res.ok && data === null) throw new Error('Unexpected null response');
  } catch {
    if (res.ok) throw new ApiResponseError();
  }

  if (!res.ok) {
    const message = typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
      ? data.error : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data;
}

function updateQueuedWrite(id: string, update: (item: OfflineQueuedWrite) => OfflineQueuedWrite | null): void {
  saveOfflineQueue(getOfflineQueue().flatMap((item) => item.id === id ? update(item) ?? [] : item));
}

export function discardOfflineWrite(id: string): void {
  updateQueuedWrite(id, () => null);
}

export function retryOfflineWrite(id: string): Promise<OfflineSyncResult> {
  updateQueuedWrite(id, (item) => {
    const { failure: _failure, ...write } = item;
    return write;
  });
  return flushOfflineQueue();
}

interface OfflineSyncResult {
  synced: number;
  remaining: number;
}

let activeFlush: Promise<OfflineSyncResult> | undefined;

export function flushOfflineQueue(): Promise<OfflineSyncResult> {
  if (activeFlush) return activeFlush;
  activeFlush = replayOfflineQueue().finally(() => { activeFlush = undefined; });
  return activeFlush;
}

async function replayOfflineQueue(): Promise<OfflineSyncResult> {
  const token = getToken();
  if (!navigator.onLine || !token) return { synced: 0, remaining: getOfflineQueueCount() };

  let synced = 0;
  for (const item of getOfflineQueue()) {
    if (item.failure) continue; // A rejected change needs an explicit decision, not an automatic retry.
    if (getToken() !== token) break;
    const headers = new Headers({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });
    try {
      const res = await fetch(apiUrl(`/api/v1${item.path}`), {
        method: item.method,
        headers,
        body: item.body ?? undefined,
      });
      await readApiResponse(res);
      discardOfflineWrite(item.id);
      synced++;
    } catch (err) {
      if (err instanceof ApiResponseError) {
        // A proxy response gives no reliable indication whether the change applied.
        updateQueuedWrite(item.id, (write) => ({
          ...write,
          failure: 'The server did not confirm this change. Check the record before retrying.',
        }));
        break;
      }
      if (err instanceof ApiError && err.status >= 400 && err.status < 500 && ![401, 408, 425, 429].includes(err.status)) {
        const reason = err.status === 409 ? 'The change conflicts with a newer record.'
          : err.status === 404 ? 'The original record could not be found.'
          : err.status === 403 ? 'This change is no longer permitted.'
          : 'The server rejected the saved values.';
        updateQueuedWrite(item.id, (write) => ({ ...write, failure: reason }));
        continue;
      }
      // Preserve this and later writes on loss of connectivity or transient failures.
      break;
    }
  }

  return { synced, remaining: getOfflineQueueCount() };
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
    const data = await readApiResponse(res);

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
    if (err instanceof ApiResponseError) {
      for (const listener of responseErrorListeners) listener();
    }
    if (err instanceof ApiError) throw err;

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
