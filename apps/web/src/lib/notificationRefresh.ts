type Download<T> = (signal: AbortSignal) => Promise<T>;

// Multiple focus/visibility/resume events may describe a single app transition.
// Deduplicate refreshes, and invalidate old responses when confirming a write.
export function createNotificationRefresh<T>(download: Download<T>, apply: (value: T) => void) {
  let running: { controller: AbortController; promise: Promise<boolean> } | undefined;
  function cancel() {
    running?.controller.abort();
    running = undefined;
  }
  function refresh({ replace = false } = {}): Promise<boolean> {
    if (replace) cancel();
    if (running) return running.promise;
    const controller = new AbortController();
    const promise = Promise.resolve()
      .then(() => download(controller.signal))
      .then((value) => {
        if (controller.signal.aborted) return false;
        apply(value);
        return true;
      })
      .catch(() => false)
      .finally(() => { if (running?.controller === controller) running = undefined; });
    running = { controller, promise };
    return promise;
  }
  return { refresh, cancel };
}
