import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiFetch,
  ApiResponseError,
  discardOfflineWrite,
  flushOfflineQueue,
  getOfflineQueue,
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
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    online = true;
    vi.stubGlobal('navigator', { get onLine() { return online; } });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    setToken('isolated-test-session');
  });

  afterEach(() => vi.unstubAllGlobals());

  async function queueWrite(path: string) {
    online = false;
    fetchMock.mockRejectedValueOnce(new TypeError('Network unavailable'));
    await expect(apiFetch(path, { method: 'POST', body: '{"name":"fixture"}' })).resolves.toMatchObject({ offlineQueued: true });
    online = true;
  }

  it('retains rejected writes, continues applying valid writes, and supports explicit retry and discard', async () => {
    await queueWrite('/tasks');
    await queueWrite('/health');
    const first = getOfflineQueue()[0]!;
    fetchMock.mockResolvedValueOnce(json({ error: 'Date no longer valid' }, 422));
    fetchMock.mockResolvedValueOnce(json({ id: 'saved-fixture' }));
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 1, remaining: 1 });
    expect(getOfflineQueue()).toEqual([{ ...first, failure: 'The server rejected the saved values.' }]);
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
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    fetchMock.mockResolvedValueOnce(json({ ok: true }));
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 2, remaining: 0 });
  });

  it('reports unexpected successful HTML without poisoning cached reads or requeuing writes', async () => {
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
      expect(getOfflineQueue()).toEqual([]);
      fetchMock.mockResolvedValueOnce(new Response('<html>Unavailable</html>', { status: 503 }));
      await expect(apiFetch('/tasks')).rejects.toMatchObject({ status: 503 });
    } finally {
      unsubscribe();
    }
  });

  it('does not acknowledge a queued write when the server returns an HTML page', async () => {
    await queueWrite('/tasks');
    fetchMock.mockResolvedValueOnce(new Response('<html>Proxy page</html>'));
    await expect(flushOfflineQueue()).resolves.toEqual({ synced: 0, remaining: 1 });
    expect(getOfflineQueue()[0]?.failure).toContain('did not confirm');
  });
});
