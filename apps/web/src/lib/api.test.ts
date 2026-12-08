import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiFetch,
  ApiResponseError,
  discardOfflineWrite,
  flushOfflineQueue,
  getOfflineQueue,
  getOfflineSavedWrites,
  setOfflineAccount,
  retryOfflineWrite,
  setToken,
  subscribeApiResponseErrors,
} from './api';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('RabbitTree API acknowledgements', () => {
  let online: boolean;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() { return storage.size; },
      key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    online = true;
    vi.stubGlobal('navigator', { get onLine() { return online; } });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    setToken('isolated-test-session');
    setOfflineAccount('test-account');
  });

  afterEach(() => vi.unstubAllGlobals());

  async function queueWrite(path: string) {
    online = false;
    await expect(apiFetch(path, { method: 'POST', body: '{"name":"fixture"}' })).resolves.toMatchObject({ offlineQueued: true });
    online = true;
  }

  function ack(status = 200) {
    return (_url: string, options: RequestInit) => Promise.resolve(new Response(status === 204 ? null : '{}', {
      status,
      headers: { 'Idempotency-Key': new Headers(options.headers).get('Idempotency-Key')! },
    }));
  }

  it('retains rejected writes, continues applying valid writes, and supports explicit retry and discard', async () => {
    await queueWrite('/tasks');
    await queueWrite('/health');
    const first = getOfflineQueue()[0]!;
    fetchMock.mockResolvedValueOnce(json({ error: 'Date no longer valid' }, 422));
    fetchMock.mockImplementationOnce(ack());
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 1, remaining: 1 });
    expect(getOfflineQueue()).toEqual([{ ...first, attempted: true, failure: 'The server rejected the saved values.' }]);
    const requestCount = fetchMock.mock.calls.length;
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 0, remaining: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(requestCount);
    fetchMock.mockResolvedValueOnce(json({ error: 'Still rejected' }, 409));
    await expect(retryOfflineWrite(first.id)).resolves.toEqual({ synced: 0, remaining: 1 });
    expect(getOfflineQueue()[0]?.failure).toBe('The change conflicts with a newer record.');
    discardOfflineWrite(first.id);
    expect(getOfflineQueue()).toEqual([]);
  });

  it('preserves transient failures and shares one in-flight replay', async () => {
    await queueWrite('/tasks');
    await queueWrite('/health');
    fetchMock.mockResolvedValueOnce(json({ error: 'Too many requests' }, 429));
    const a = flushOfflineQueue();
    const b = flushOfflineQueue();
    expect(a).toBe(b);
    await expect(a).resolves.toEqual({ synced: 0, remaining: 2 });
    expect(getOfflineQueue().every((write) => !write.failure)).toBe(true);
    fetchMock.mockImplementationOnce(ack(204));
    fetchMock.mockImplementationOnce(ack());
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 2, remaining: 0 });
  });

  it('reports unexpected successful HTML without poisoning cached reads or falsely acknowledging writes', async () => {
    const message = vi.fn();
    const unsubscribe = subscribeApiResponseErrors(message);
    try {
      fetchMock.mockResolvedValueOnce(json([{ id: 'cached' }]));
      await expect(apiFetch('/tasks')).resolves.toEqual([{ id: 'cached' }]);
      fetchMock.mockResolvedValueOnce(new Response('<html>Proxy page</html>', { status: 200 }));
      await expect(apiFetch('/tasks')).rejects.toBeInstanceOf(ApiResponseError);
      expect(message).toHaveBeenCalledTimes(1);
      fetchMock.mockRejectedValueOnce(new TypeError('Network unavailable'));
      await expect(apiFetch('/tasks')).resolves.toEqual([{ id: 'cached' }]);
      fetchMock.mockResolvedValueOnce(new Response('not JSON'));
      await expect(apiFetch('/tasks', { method: 'POST', body: '{}' })).rejects.toBeInstanceOf(ApiResponseError);
      expect(getOfflineQueue()[0]?.failure).toContain('did not confirm');
      fetchMock.mockResolvedValueOnce(new Response('<html>Unavailable</html>', { status: 503 }));
      await expect(apiFetch('/tasks')).rejects.toMatchObject({ status: 503 });
    } finally {
      unsubscribe();
    }
  });

  it('does not read or overwrite offline cache when a fresh preview is required', async () => {
    const path = '/rabbits/fixture/photos';
    fetchMock.mockResolvedValueOnce(json([]));
    await expect(apiFetch(path)).resolves.toEqual([]);
    fetchMock.mockResolvedValueOnce(json([{ id: 'fresh-photo' }]));
    await expect(apiFetch(path, { cache: 'no-store' })).resolves.toEqual([{ id: 'fresh-photo' }]);
    expect(fetchMock.mock.calls[1][1].cache).toBe('no-store');
    fetchMock.mockRejectedValueOnce(new TypeError('Preview unavailable'));
    await expect(apiFetch(path, { cache: 'no-store' })).rejects.toThrow('Preview unavailable');
    fetchMock.mockRejectedValueOnce(new TypeError('Still offline'));
    await expect(apiFetch(path)).resolves.toEqual([]);
  });

  it('retransmits the original key after the first response is lost and confirms the saved change', async () => {
    let firstKey: string | null = null;
    fetchMock.mockImplementationOnce((_url, options: RequestInit) => {
      firstKey = new Headers(options.headers).get('Idempotency-Key');
      expect(getOfflineQueue()[0]?.id).toBe(firstKey);
      return Promise.reject(new TypeError('Connection was interrupted'));
    });
    await expect(apiFetch('/tasks', { method: 'POST', body: '{}' })).resolves.toMatchObject({ offlineQueued: true });
    expect(getOfflineQueue()[0]?.id).toBe(firstKey);
    fetchMock.mockImplementationOnce(ack());
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 1, remaining: 0 });
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get('Idempotency-Key')).toBe(firstKey);
    expect(getOfflineSavedWrites()[0]).toMatchObject({ id: firstKey, body: null, label: 'Add task' });
  });

  it('keeps account queues apart and never sends an offline write under another account', async () => {
    await queueWrite('/tasks');
    const id = getOfflineQueue()[0].id;
    localStorage.setItem('rabbittree_offline_queue_v1', JSON.stringify([{ id: 'legacy', path: '/tasks' }]));
    setToken('second-session');
    expect(getOfflineQueue()).toHaveLength(0);
    setOfflineAccount('second-account');
    expect(await flushOfflineQueue()).toEqual({ synced: 0, remaining: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    setToken('reconnected-original-session');
    setOfflineAccount('test-account');
    expect(getOfflineQueue().map((write) => write.id)).toEqual([id]);
    expect(localStorage.getItem('rabbittree_offline_queue_v1')).toContain('legacy');
  });

  it('does not report queued or contact the network when storage is unavailable', async () => {
    localStorage.setItem = () => { throw new Error('Storage is full'); };
    await expect(apiFetch('/tasks', { method: 'POST', body: '{}' })).rejects.toThrow('Could not save this change on this device');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not acknowledge a queued write when the server returns an HTML page', async () => {
    await queueWrite('/tasks');
    fetchMock.mockResolvedValueOnce(new Response('<html>Proxy page</html>'));
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 0, remaining: 1 });
    expect(getOfflineQueue()[0]?.failure).toContain('did not confirm');
  });
});
