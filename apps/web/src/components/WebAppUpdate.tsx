import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { startWebUpdate } from '../lib/webUpdate';

export function WebAppUpdate() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState('');
  const attempt = useRef<{ cancel?: () => void } | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || Capacitor.isNativePlatform() ||
        !window.isSecureContext || !('serviceWorker' in navigator)) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void navigator.serviceWorker.register('/service-worker.js').then((candidate) => {
      if (disposed) return;
      const observe = () => {
        if (!disposed && candidate.waiting && navigator.serviceWorker.controller) setRegistration(candidate);
      };
      let worker: ServiceWorker | null = null;
      const onUpdate = () => {
        worker?.removeEventListener('statechange', observe);
        worker = candidate.installing;
        worker?.addEventListener('statechange', observe);
        observe();
      };
      candidate.addEventListener('updatefound', onUpdate);
      onUpdate();
      cleanup = () => {
        candidate.removeEventListener('updatefound', onUpdate);
        worker?.removeEventListener('statechange', observe);
      };
    }).catch(() => { /* the web app still runs when workers are unavailable */ });
    return () => { disposed = true; cleanup?.(); attempt.current?.cancel?.(); attempt.current = null; };
  }, []);

  if (!registration) return null;
  function applyUpdate() {
    if (!registration || attempt.current) return;
    const worker = registration.waiting;
    if (!worker) {
      setApplyError('The update is no longer waiting. Reload the page when your work is saved.');
      return;
    }
    const current: { cancel?: () => void } = {};
    attempt.current = current;
    setApplyError('');
    setApplying(true);
    current.cancel = startWebUpdate(navigator.serviceWorker, worker, () => {
      if (attempt.current !== current) return;
      attempt.current = null;
      window.location.reload();
    }, () => {
      if (attempt.current !== current) return;
      attempt.current = null;
      setApplying(false);
      setApplyError('The update did not finish. Your page is still open. Try again when your work is saved.');
    });
  }

  return (
    <aside aria-label="RabbitTree update" className="fixed right-3 top-20 z-50 max-w-72 rounded-xl border bg-white p-3 text-sm shadow">
      <p role="status">A RabbitTree update is ready. Save your work before applying it.</p>
      {applyError && <p role="alert" className="mt-2 text-red-800">{applyError}</p>}
      <button type="button" className="workspace-button mt-2" disabled={applying} onClick={applyUpdate}>
        {applying ? 'Applying update…' : applyError ? 'Try update again' : 'Apply update'}
      </button>
    </aside>
  );
}
