import { offlineWriteLabel } from '@rabbittree/shared';
import { exportFile, type FileExportResult } from './fileExport';
import { captureOfflineConflictBaseline, isOfflineConflictRead, type ConflictValue } from './offlineConflict';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'rabbittree_token';
const CACHE_PREFIX = 'rabbittree_cache:';
const QUEUE_PREFIX = 'rabbittree_offline_queue_v2:';
export interface OfflineQueuedResult { offlineQueued: true; id: string }
export function isOfflineQueued(result: unknown): result is OfflineQueuedResult {
  return typeof result === 'object' && result !== null && 'offlineQueued' in result && result.offlineQueued === true;
}

let account: { id: string; token: string } | null = null;
const activeWrites = new Set<string>();
const conflictReads = new Map<string, unknown>();
let savedWrites: OfflineQueuedWrite[] = [];

export function setOfflineAccount(id: string | null): void {
  const token = getToken();
  const previous = account?.id;
  account = id && token ? { id, token } : null;
  if (previous !== account?.id) {
    savedWrites = [];
    conflictReads.clear();
  }
  notifyQueueListeners();
}

export function getOfflineSavedWrites(): OfflineQueuedWrite[] {
  return account?.token === getToken() ? savedWrites : [];
}

function accountKey(): string | null {
  return account && account.token === getToken() ? QUEUE_PREFIX + encodeURIComponent(account.id) + ':' : null;
}

export interface OfflineQueuedWrite {
  id: string;
  path: string;
  method: string;
  body: string | null;
  queuedAt: string;
  failure?: string;
  conflict?: boolean;
  baseline?: Record<string, ConflictValue>;
  label: string;
  attempted?: boolean;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, public readonly responseBody?: unknown) {
    super(message);
    this.status = status;
    if (responseBody && typeof responseBody === 'object' && 'code' in responseBody && typeof responseBody.code === 'string') {
      this.code = responseBody.code;
    }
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
  const onStorage = (event: StorageEvent) => {
    const key = accountKey();
    if (event.key === null || (key && event.key?.startsWith(key)) || event.key === TOKEN_KEY) listener();
  };
  globalThis.window?.addEventListener('storage', onStorage);
  return () => {
    queueListeners.delete(listener);
    globalThis.window?.removeEventListener('storage', onStorage);
  };
}

export function getOfflineQueue(key = accountKey()): OfflineQueuedWrite[] {
  if (!key) return [];
  try {
    const items: OfflineQueuedWrite[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      if (!name?.startsWith(key)) continue;
      try {
        const raw = localStorage.getItem(name);
        if (raw) {
          const item: OfflineQueuedWrite = JSON.parse(raw);
          if (name === key + item.id && offlineWriteLabel(item.method, item.path)) items.push(item);
        }
      } catch {
        // Preserve unreadable entries rather than clearing the entire outbox.
      }
    }
    return items.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  } catch {
    return [];
  }
}

function saveOfflineWrite(key: string, item: OfflineQueuedWrite): void {
  try {
    localStorage.setItem(key + item.id, JSON.stringify(item));
  } catch {
    throw new Error('Could not save this change on this device. Free up browser storage and try again.');
  }
  notifyQueueListeners();
}

export function isSavingOfflineWrite(id: string): boolean {
  return activeWrites.has(id);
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
    throw new ApiError(message, res.status, data);
  }
  return data;
}

function updateQueuedWrite(id: string, update: (item: OfflineQueuedWrite) => OfflineQueuedWrite | null, key = accountKey()): void {
  if (!key) return;
  const item = getOfflineQueue(key).find((entry) => entry.id === id);
  if (!item) return;
  const replacement = update(item);
  if (replacement) saveOfflineWrite(key, replacement);
  else {
    localStorage.removeItem(key + id);
    notifyQueueListeners();
  }
}

function acknowledgeWrite(item: OfflineQueuedWrite, key: string, showReceipt: boolean): void {
  if (showReceipt && key === accountKey()) {
    // Never retain the payload of acknowledged writes in the user-facing history.
    savedWrites = [{ ...item, path: '', body: null, baseline: undefined }, ...savedWrites].slice(0, 10);
  }
  updateQueuedWrite(item.id, () => null, key);
}

export function discardOfflineWrite(id: string): void {
  if (!activeWrites.has(id)) updateQueuedWrite(id, () => null);
}

export function retryOfflineWrite(id: string): Promise<OfflineSyncResult> {
  if (getOfflineQueue().some((item) => item.id === id && item.conflict)) {
    return Promise.resolve({ synced: 0, remaining: getOfflineQueueCount() });
  }
  if (activeWrites.has(id)) return flushOfflineQueue();
  updateQueuedWrite(id, (item) => {
    const { failure: _failure, conflict: _conflict, ...write } = item;
    return write;
  });
  return flushOfflineQueue();
}

function isPermanentWriteFailure(status: number): boolean {
  return status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status);
}

function failedWrite(write: OfflineQueuedWrite, status: number): OfflineQueuedWrite {
  const failure = status === 409 ? 'The change conflicts with a newer record.'
    : status === 404 ? 'The original record could not be found.'
    : status === 403 ? 'This change is no longer permitted.'
    : 'The server rejected the saved values.';
  return { ...write, failure, ...(status === 409 ? { conflict: true } : {}) };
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
  const key = accountKey();
  if (!navigator.onLine || !token || !key) return { synced: 0, remaining: getOfflineQueueCount() };

  let synced = 0;
  for (const item of getOfflineQueue(key)) {
    if (item.failure || activeWrites.has(item.id)) continue;
    if (getToken() !== token || accountKey() !== key) break;
    if (!getOfflineQueue(key).some((write) => write.id === item.id)) continue;
    const headers = new Headers({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'Idempotency-Key': item.id });
    activeWrites.add(item.id);
    try {
      updateQueuedWrite(item.id, (write) => ({ ...write, attempted: true }), key);
      const res = await fetch(apiUrl(`/api/v1${item.path}`), {
        method: item.method,
        headers,
        body: item.body ?? undefined,
      });
      await readApiResponse(res);
      if (res.headers.get('Idempotency-Key') !== item.id) throw new ApiResponseError();
      acknowledgeWrite(item, key, true);
      synced++;
    } catch (err) {
      if (err instanceof ApiResponseError) {
        // A proxy response gives no reliable indication whether the change applied.
        updateQueuedWrite(item.id, (write) => ({
          ...write,
          failure: 'The server did not confirm this change. Check the record before retrying.',
        }), key);
        break;
      }
      if (err instanceof ApiError && isPermanentWriteFailure(err.status)) {
        updateQueuedWrite(item.id, (write) => failedWrite(write, err.status), key);
        continue;
      }
      // Preserve this and later writes on loss of connectivity or transient failures.
      break;
    } finally {
      activeWrites.delete(item.id);
      notifyQueueListeners();
    }
  }

  return { synced, remaining: getOfflineQueueCount() };
}

export async function apiFetch<T = any>(
  path: string,
  { offlineCache = true, ...options }: RequestInit & { offlineCache?: boolean } = {}
): Promise<T> {
  const currentToken = getToken();
  // Another tab may have signed in with a different account. Never send a stale
  // workspace's mutations under the replacement token.
  if (account && account.token !== currentToken && !path.startsWith('/auth/')) {
    throw new ApiError('This browser session changed in another tab. Reload to continue.', 401);
  }
  const token = currentToken;
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const method = (options.method || 'GET').toUpperCase();
  const cacheableRead = method === 'GET' && options.cache !== 'no-store';
  const url = apiUrl(`/api/v1${path}`);

  const queueKey = !isFormData && !options.signal && (!options.body || typeof options.body === 'string') &&
    token && headers.get('Authorization') === `Bearer ${token}` ? accountKey() : null;
  const label = queueKey && offlineWriteLabel(method, path);
  let write: OfflineQueuedWrite | undefined;
  if (queueKey && label) {
    const body = typeof options.body === 'string' ? options.body : null;
    const existing = getOfflineQueue(queueKey).find((item) => item.path === path && item.method === method && item.body === body);
    if (existing) return { offlineQueued: true, id: existing.id } as T;
    const sending = navigator.onLine;
    const baseline = captureOfflineConflictBaseline({ path, method, body }, conflictReads);
    write = { id: crypto.randomUUID(), path, method, body, label, queuedAt: new Date().toISOString(),
      ...(sending ? { attempted: true } : {}), ...(baseline ? { baseline } : {}) };
    if (sending) activeWrites.add(write.id);
    try {
      saveOfflineWrite(queueKey, write);
    } catch (error) {
      activeWrites.delete(write.id);
      throw error;
    }
    if (!sending) return { offlineQueued: true, id: write.id } as T;
    headers.set('Idempotency-Key', write.id);
  }

  try {
    const res = await fetch(url, { ...options, headers });
    const data = await readApiResponse(res);
    if (write && queueKey) {
      if (res.headers.get('Idempotency-Key') !== write.id) throw new ApiResponseError();
      acknowledgeWrite(write, queueKey, false);
    }

    const basePath = path.split('?')[0];
    if (method === 'GET' && token && account?.token === token && getToken() === token && isOfflineConflictRead(basePath)) {
      conflictReads.delete(basePath);
      conflictReads.set(basePath, data);
      if (conflictReads.size > 24) {
        const oldest = conflictReads.keys().next().value;
        if (oldest) conflictReads.delete(oldest);
      }
    }

    // Cache GET responses for seamless barn offline viewing
    if (cacheableRead && offlineCache) {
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
    if (write && queueKey) {
      if (err instanceof ApiResponseError) {
        updateQueuedWrite(write.id, (item) => ({ ...item, failure: 'The server did not confirm this change. Check the record before retrying.' }), queueKey);
      } else if (err instanceof ApiError && err.status === 409 && err.code === 'duplicate_active_tattoo') {
        // This form can resolve the conflict immediately. The rejected attempt was not saved.
        acknowledgeWrite(write, queueKey, false);
      } else if (err instanceof ApiError && isPermanentWriteFailure(err.status)) {
        // Keep the failed operation visible; the initiating form can also show validation details.
        updateQueuedWrite(write.id, (item) => failedWrite(item, err.status), queueKey);
      } else {
        return { offlineQueued: true, id: write.id } as T;
      }
    }
    if (err instanceof ApiError) throw err;

    // Network/offline fallback for GET requests
    if (cacheableRead && offlineCache) {
      const cached = localStorage.getItem(`${CACHE_PREFIX}${path}`);
      if (cached) return JSON.parse(cached) as T;
    }

    throw err;
  } finally {
    if (write) {
      activeWrites.delete(write.id);
      notifyQueueListeners();
    }
  }
}

export async function downloadWithAuth(path: string, filename: string): Promise<FileExportResult> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(apiUrl(`/api/v1${path}`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    });
  } catch {
    throw new Error('Could not reach RabbitTree. Check your connection and try again.');
  }
  if (!res.ok) await readApiResponse(res);
  const type = res.headers.get('Content-Type') || '';
  const expected = filename.endsWith('.csv') ? 'text/csv' : 'application/json';
  if (!type.toLowerCase().startsWith(expected)) {
    throw new Error('RabbitTree did not return the requested export. Sign in again or try later.');
  }
  if (token !== getToken()) throw new Error('Your session changed. Start the export again from Settings.');
  const blob = await res.blob();
  if (token !== getToken()) throw new Error('Your session changed. Start the export again from Settings.');
  return exportFile(blob, filename);
}
