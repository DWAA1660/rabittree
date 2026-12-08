import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNotificationPoll } from './notificationPoll';

describe('notification polling', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('backs off on failed requests, caps the delay, and resets on success', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(false).mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false).mockResolvedValue(true);
    const poll = createNotificationPoll(request, { interval: 10, backoffMax: 40 });
    poll.resume();
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(19);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(40);
    expect(request).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(40);
    expect(request).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(10);
    expect(request).toHaveBeenCalledTimes(5);
    poll.pause();
  });

  it('does not let a pending background request restore the timer after pausing', async () => {
    let finish: (value: boolean) => void = () => {};
    const request = vi.fn().mockImplementationOnce(
      () => new Promise<boolean>((resolve) => { finish = resolve; }),
    ).mockResolvedValue(true);
    const poll = createNotificationPoll(request, { interval: 10 });
    poll.resume();
    poll.pause();
    finish(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(request).toHaveBeenCalledTimes(1);
    poll.resume();
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(request).toHaveBeenCalledTimes(3);
    poll.pause();
  });

  it('immediately refreshes on resume even if a long retry was pending', async () => {
    const request = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const poll = createNotificationPoll(request, { interval: 10 });
    poll.resume();
    await vi.advanceTimersByTimeAsync(1);
    poll.resume();
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(request).toHaveBeenCalledTimes(3);
    poll.pause();
  });

  it('resets pending backoff after an external success without immediately polling', async () => {
    const request = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const poll = createNotificationPoll(request, { interval: 10 });
    poll.resume();
    await vi.advanceTimersByTimeAsync(2);
    poll.noteSuccess();
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(9);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(2);
    poll.pause();
  });

  it('does not reschedule an older in-flight failure or restart after pause', async () => {
    let finish: (value: boolean) => void = () => {};
    const request = vi.fn().mockImplementationOnce(
      () => new Promise<boolean>((resolve) => { finish = resolve; }),
    ).mockResolvedValue(true);
    const poll = createNotificationPoll(request, { interval: 10 });
    poll.resume();
    poll.noteSuccess();
    finish(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(request).toHaveBeenCalledTimes(2);
    poll.pause();
    poll.noteSuccess();
    await vi.advanceTimersByTimeAsync(100);
    expect(request).toHaveBeenCalledTimes(2);
  });
});
