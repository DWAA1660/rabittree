import { describe, expect, it, vi } from 'vitest';
import { createNotificationRefresh } from './notificationRefresh';

describe('notification refresh', () => {
  it('coalesces focus, visibility and reconnect requests into one applied snapshot', async () => {
    const download = vi.fn().mockResolvedValue({ unread: 3 });
    const applied = vi.fn();
    const feed = createNotificationRefresh(download, applied);
    await Promise.all([feed.refresh(), feed.refresh(), feed.refresh()]);
    expect(download).toHaveBeenCalledTimes(1);
    expect(applied).toHaveBeenCalledExactlyOnceWith({ unread: 3 });
  });

  it('does not apply an older snapshot after reconnect render or mark-all confirmation', async () => {
    let giveOldResponse: (value: number) => void = () => {};
    const applied = vi.fn();
    const download = vi.fn().mockImplementationOnce(
      () => new Promise<number>((resolve) => { giveOldResponse = resolve; }),
    ).mockResolvedValueOnce(0);
    const feed = createNotificationRefresh(download, applied);
    const old = feed.refresh();
    await Promise.resolve();
    expect(await feed.refresh({ replace: true })).toBe(true);
    giveOldResponse(2);
    expect(await old).toBe(false);
    expect(applied).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('retains the last displayed value when the transport fails', async () => {
    const applied = vi.fn();
    const feed = createNotificationRefresh(vi.fn().mockRejectedValue(new Error('offline')), applied);
    expect(await feed.refresh()).toBe(false);
    expect(applied).not.toHaveBeenCalled();
  });
});
