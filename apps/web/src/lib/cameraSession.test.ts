import { describe, expect, it, vi } from 'vitest';
import { CameraSession } from './cameraSession';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function cameraStream() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  return { stop, stream };
}

describe('QR scanner camera session', () => {
  it('stops an already-started stream when the scan closes', async () => {
    const session = new CameraSession();
    const active = cameraStream();
    expect(await session.start(async () => active.stream)).toBe(active.stream);
    session.stop();
    session.stop();
    expect(active.stop).toHaveBeenCalledTimes(1);
    expect(session.activeStream).toBeNull();
  });

  it('releases a permission grant that arrives after close or navigation', async () => {
    const session = new CameraSession();
    const delayed = deferred<MediaStream>();
    const late = cameraStream();
    const result = session.start(() => delayed.promise);
    session.stop();
    delayed.resolve(late.stream);
    await expect(result).resolves.toBeNull();
    expect(late.stop).toHaveBeenCalledOnce();
    expect(session.activeStream).toBeNull();
  });

  it('does not let an old grant or denial replace the current session', async () => {
    const session = new CameraSession();
    const delayed = deferred<MediaStream>();
    const denied = deferred<MediaStream>();
    const old = session.start(() => delayed.promise);
    const alsoOld = session.start(() => denied.promise);
    const latest = cameraStream();
    expect(await session.start(async () => latest.stream)).toBe(latest.stream);
    const stale = cameraStream();
    delayed.resolve(stale.stream);
    denied.reject(new Error('permission denied'));
    await expect(old).resolves.toBeNull();
    await expect(alsoOld).resolves.toBeNull();
    expect(stale.stop).toHaveBeenCalledOnce();
    expect(latest.stop).not.toHaveBeenCalled();
    expect(session.activeStream).toBe(latest.stream);
  });

  it('reports a real denial while the request is still current', async () => {
    const session = new CameraSession();
    await expect(session.start(async () => { throw new Error('permission denied'); })).rejects.toThrow('permission denied');
  });
});
