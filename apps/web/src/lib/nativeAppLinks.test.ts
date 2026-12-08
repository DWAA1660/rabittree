import { describe, expect, it, vi } from 'vitest';
import { listenForNativeLinks, nativeLinkRoute } from './nativeAppLinks';

const origin = 'https://rabbit.example.test';

describe('native app links', () => {
  it.each(['/r/happy-rabbitry', '/rt/RT-10023', '/routes/rte_123', '/p/Az_12-x', '/transfer/claim_7'])('allows the public route %s', (path) => {
    expect(nativeLinkRoute(origin + path + '?untrusted=discarded#discarded', origin)).toBe(path);
  });

  it.each([
    'http://rabbit.example.test/p/token',
    'https://rabbit.example.test.evil.test/p/token',
    'https://alice@rabbit.example.test/p/token',
    'https://rabbit.example.test:1234/p/token',
    'https://rabbit.example.test/p/no%2Fencoded',
    'https://rabbit.example.test/p\\token',
    'https://rabbit.example.test/dot/../p/token',
    'https://rabbit.example.test/p/../transfer/token',
    'https://rabbit.example.test/transfer/token/accept',
    'https://rabbit.example.test/auth?next=/p/token',
    'https://rabbit.example.test/api/v1/transfers',
    'https://rabbit.example.test/marketplace',
    'capacitor://localhost/p/token',
    'https://localhost/p/token',
    '//rabbit.example.test/p/token',
    '/p/token',
  ])('rejects %s', (input) => expect(nativeLinkRoute(input, origin)).toBeNull());

  it('dispatches the cold launch and subsequent links until cleanup', async () => {
    let receive!: (event: { url: string }) => void;
    const remove = vi.fn().mockResolvedValue(undefined);
    const navigate = vi.fn();
    const stop = listenForNativeLinks({
      addListener: async (_, callback) => {
        receive = callback;
        return { remove };
      },
      getLaunchUrl: async () => ({ url: origin + '/transfer/cold' }),
    }, origin, navigate);
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/transfer/cold', true));
    receive({ url: origin + '/p/warm' });
    expect(navigate).toHaveBeenLastCalledWith('/p/warm', false);
    stop();
    receive({ url: origin + '/p/ignored' });
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledOnce();
  });

  it('does not replace a newer warm link with a late result for the cold launch', async () => {
    let receive!: (event: { url: string }) => void;
    let finish!: (event: { url: string }) => void;
    const navigate = vi.fn();
    const stop = listenForNativeLinks({
      addListener: async (_, callback) => {
        receive = callback;
        return { remove: async () => {} };
      },
      getLaunchUrl: () => new Promise((resolve) => { finish = resolve; }),
    }, origin, navigate);
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    receive({ url: origin + '/transfer/newest' });
    finish({ url: origin + '/transfer/old' });
    await Promise.resolve();
    expect(navigate.mock.calls).toEqual([['/transfer/newest', false]]);
    stop();
  });

  it('removes a late listener when the React shell unmounts', async () => {
    let resolveListener!: (handle: { remove: () => Promise<void> }) => void;
    const remove = vi.fn().mockResolvedValue(undefined);
    const getLaunchUrl = vi.fn().mockResolvedValue(undefined);
    const stop = listenForNativeLinks({
      addListener: () => new Promise((resolve) => { resolveListener = resolve; }),
      getLaunchUrl,
    }, origin, vi.fn());
    stop();
    resolveListener({ remove });
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
    expect(getLaunchUrl).not.toHaveBeenCalled();
  });
});
