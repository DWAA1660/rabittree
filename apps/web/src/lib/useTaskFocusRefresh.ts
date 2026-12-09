import { useEffect, useRef } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';

/** Refresh on returning to an already-open task view, not continuously while hidden. */
export function useTaskFocusRefresh(refresh: () => void) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);
  useEffect(() => {
    let refreshQueued = false;
    let disposed = false;
    let nativeHandle: PluginListenerHandle | undefined;
    function scheduleRefresh() {
      if (document.hidden || refreshQueued || disposed) return;
      refreshQueued = true;
      queueMicrotask(() => {
        refreshQueued = false;
        if (!document.hidden && !disposed) latest.current();
      });
    }

    document.addEventListener('visibilitychange', scheduleRefresh);
    window.addEventListener('focus', scheduleRefresh);
    window.addEventListener('pageshow', scheduleRefresh);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('App')) {
      nativeHandle = Capacitor.addListener?.('App', 'appStateChange', (state) => {
        if (state?.isActive) scheduleRefresh();
      });
    }

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', scheduleRefresh);
      window.removeEventListener('focus', scheduleRefresh);
      window.removeEventListener('pageshow', scheduleRefresh);
      if (nativeHandle) void nativeHandle.remove().catch(() => {});
    };
  }, []);
}
