import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

export function WebAppUpdate() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [applying, setApplying] = useState(false);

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
    return () => { disposed = true; cleanup?.(); };
  }, []);

  if (!registration) return null;
  return (
    <aside role="status" className="fixed right-3 top-20 z-50 max-w-72 rounded-xl border bg-white p-3 text-sm shadow">
      <p>A RabbitTree update is ready. Save your work before applying it.</p>
      <button type="button" className="workspace-button mt-2" disabled={applying} onClick={() => {
        const worker = registration.waiting;
        if (!worker) { setRegistration(null); return; }
        setApplying(true);
        navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
        worker.postMessage({ type: 'ACTIVATE_RABBITTREE_UPDATE' });
      }}>Apply update</button>
    </aside>
  );
}
