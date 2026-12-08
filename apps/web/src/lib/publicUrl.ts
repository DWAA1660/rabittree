import { Capacitor } from '@capacitor/core';

function httpOrigin(value: string | undefined): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return url.origin;
  } catch {
    // An unset or invalid build setting should not replace a usable origin.
  }
}

/** The HTTPS site people can actually open outside a packaged WebView. */
export function publicSiteOrigin(
  browserOrigin: string,
  native: boolean,
  publicBase?: string,
  apiBase?: string,
): string {
  return httpOrigin(publicBase) ?? (native ? httpOrigin(apiBase) : undefined) ?? browserOrigin;
}

/** Build a sharing/QR/calendar URL from an application route, not a WebView host. */
export function publicUrl(path: `/${string}`): string {
  const origin = publicSiteOrigin(
    window.location.origin,
    Capacitor.isNativePlatform(),
    import.meta.env.VITE_PUBLIC_URL,
    import.meta.env.VITE_API_BASE_URL,
  );
  return `${origin}${path}`;
}

/** Calendar files are served by the API, which can be on a different public host. */
export function publicCalendarUrl(token: string): string {
  const path = `/api/v1/calendar/${encodeURIComponent(token)}.ics` as const;
  const apiBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '');
  return httpOrigin(apiBase) ? `${apiBase}${path}` : publicUrl(path);
}
