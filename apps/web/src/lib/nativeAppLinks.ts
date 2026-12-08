import type { PluginListenerHandle } from '@capacitor/core';
import routePrefixes from './nativeLinkPaths.json';

/** Convert an OS-delivered HTTPS URL to an allowlisted internal route. */
export function nativeLinkRoute(input: string, publicOrigin: string): string | null {
  // Do not let WHATWG normalization turn an untrusted encoded, dot-segment
  // or backslash path into a valid candidate. Incoming query/fragment data
  // isn't part of these share URLs and must not be passed into the router.
  const rawPath = /^https:\/\/[^/?#]+(\/[^?#]*)/i.exec(input)?.[1];
  if (!rawPath || /[\\\u0000-\u0020\u007f]/.test(input)) return null;
  try {
    const url = new URL(input);
    if (url.origin !== publicOrigin || url.protocol !== 'https:' || url.username || url.password ||
        rawPath !== url.pathname) return null;
    const match = /^(\/[a-z]+)\/([A-Za-z0-9_-]{1,128})\/?$/.exec(rawPath);
    if (!match || !routePrefixes.includes(match[1])) return null;
    return `${match[1]}/${match[2]}`;
  } catch {
    return null;
  }
}

type LinkEvent = { url: string };
type AppLinkSource = {
  addListener(eventName: 'appUrlOpen', receive: (event: LinkEvent) => void): Promise<PluginListenerHandle>;
  getLaunchUrl(): Promise<LinkEvent | undefined>;
};

/** Listen before reading the cold-launch URL so a warm open cannot be missed. */
export function listenForNativeLinks(source: AppLinkSource, origin: string, navigate: (path: string, initial: boolean) => void) {
  let active = true;
  let receivedLiveLink = false;
  let handle: PluginListenerHandle | undefined;
  void (async () => {
    try {
      const listener = await source.addListener('appUrlOpen', ({ url }) => {
        if (!active) return;
        const route = nativeLinkRoute(url, origin);
        if (route) {
          receivedLiveLink = true;
          navigate(route, false);
        }
      });
      if (!active) {
        await listener.remove();
        return;
      }
      handle = listener;
    } catch {
      // Still try the cold-launch path if the listener could not register.
    }
    if (!active || receivedLiveLink) return;
    try {
      const launch = await source.getLaunchUrl();
      if (!active || receivedLiveLink || !launch) return;
      const route = nativeLinkRoute(launch.url, origin);
      if (route) navigate(route, true);
    } catch {
      // An older native shell may lack the plugin. Normal navigation still works.
    }
  })();

  return () => {
    active = false;
    if (handle) void handle.remove().catch(() => {});
  };
}
