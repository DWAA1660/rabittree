import { afterEach, expect, test, vi } from 'vitest';
import { startWebUpdate } from './webUpdate';

afterEach(() => { vi.useRealTimers(); });

test('a stalled update clears the listener without reloading and can be retried', () => {
  vi.useFakeTimers();
  const source = new EventTarget();
  const worker = { postMessage: vi.fn() };
  const reload = vi.fn();
  const error = vi.fn();
  startWebUpdate(source, worker, reload, error, 1000);
  vi.advanceTimersByTime(1000);
  expect(error).toHaveBeenCalledTimes(1);
  source.dispatchEvent(new Event('controllerchange'));
  expect(reload).not.toHaveBeenCalled();

  startWebUpdate(source, worker, reload, error, 1000);
  expect(worker.postMessage).toHaveBeenCalledTimes(2);
  expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'ACTIVATE_RABBITTREE_UPDATE' });
  source.dispatchEvent(new Event('controllerchange'));
  source.dispatchEvent(new Event('controllerchange'));
  vi.advanceTimersByTime(1000);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledTimes(1);
});

test('a failed postMessage or an abandoned attempt cannot trigger an automatic reload', () => {
  vi.useFakeTimers();
  const source = new EventTarget();
  const reload = vi.fn();
  const error = vi.fn();
  startWebUpdate(source, { postMessage() { throw Error('worker went away'); } }, reload, error, 1000);
  expect(error).toHaveBeenCalledTimes(1);
  const cancel = startWebUpdate(source, { postMessage: vi.fn() }, reload, error, 1000);
  cancel();
  source.dispatchEvent(new Event('controllerchange'));
  vi.advanceTimersByTime(1000);
  expect(reload).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledTimes(1);
});
