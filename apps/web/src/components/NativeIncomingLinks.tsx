import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { useLocation, useNavigate } from 'react-router-dom';
import { listenForNativeLinks } from '../lib/nativeAppLinks';
import { publicSiteOrigin } from '../lib/publicUrl';

export function NativeIncomingLinks() {
  const navigate = useNavigate();
  const location = useLocation();
  const router = useRef({ navigate, location });

  useEffect(() => {
    router.current = { navigate, location };
  }, [navigate, location]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const origin = publicSiteOrigin('', true, import.meta.env.VITE_PUBLIC_URL, import.meta.env.VITE_API_BASE_URL);
    if (!origin.startsWith('https://')) return;
    let active = true;
    let stop: (() => void) | undefined;
    void import('@capacitor/app').then(({ App }) => {
      if (!active) return;
      stop = listenForNativeLinks(App, origin, (path, initial) => {
        const current = router.current;
        if (current.location.pathname + current.location.search + current.location.hash !== path) {
          current.navigate(path, { replace: initial });
        }
      });
    }).catch(() => {
      // A missing native bridge must not prevent normal navigation.
    });
    return () => {
      active = false;
      stop?.();
    };
  }, []);

  return null;
}
