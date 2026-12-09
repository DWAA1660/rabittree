const activationTimeoutMs = 10_000;

type ActivationSource = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
type WaitingWorker = Pick<ServiceWorker, 'postMessage'>;

export function startWebUpdate(
  source: ActivationSource,
  waiting: WaitingWorker,
  onActivated: () => void,
  onFailed: () => void,
  timeoutMs = activationTimeoutMs,
) {
  let active = true;
  let timeout: ReturnType<typeof setTimeout>;
  function cancel() {
    if (!active) return;
    active = false;
    clearTimeout(timeout);
    source.removeEventListener('controllerchange', activated);
  }
  function activated() {
    if (!active) return;
    cancel();
    onActivated();
  }
  function failed() {
    if (!active) return;
    cancel();
    onFailed();
  }
  source.addEventListener('controllerchange', activated);
  timeout = setTimeout(failed, timeoutMs);
  try {
    waiting.postMessage({ type: 'ACTIVATE_RABBITTREE_UPDATE' });
  } catch {
    failed();
  }
  return cancel;
}
