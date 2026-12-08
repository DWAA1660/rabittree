import { afterEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { publicCalendarUrl, publicSiteOrigin, publicUrl } from './publicUrl';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('RabbitTree public links', () => {
  it('keeps an ordinary browser origin when the API uses a separate host', () => {
    expect(publicSiteOrigin('https://web.example.test', false, '', 'https://api.example.test')).toBe('https://web.example.test');
  });

  it('uses the hosted site for route, profile, pedigree and claim links in a native app', () => {
    vi.stubGlobal('window', { location: { origin: 'capacitor://localhost' } });
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.stubEnv('VITE_API_BASE_URL', 'https://rabbit.example.test/');
    vi.stubEnv('VITE_PUBLIC_URL', '');
    for (const path of ['/routes/route', '/r/slug', '/rt/RT-123', '/p/share', '/transfer/claim', '/rabbits/rabbit'] as const) {
      expect(publicUrl(path)).toBe(`https://rabbit.example.test${path}`);
    }
  });

  it('separates the hosted frontend and calendar endpoint when explicitly configured', () => {
    vi.stubGlobal('window', { location: { origin: 'https://localhost' } });
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/');
    vi.stubEnv('VITE_PUBLIC_URL', 'https://web.example.test/');
    expect(publicUrl('/r/slug')).toBe('https://web.example.test/r/slug');
    expect(publicCalendarUrl('test/token')).toBe('https://api.example.test/api/v1/calendar/test%2Ftoken.ics');
  });

  it('does not replace the host with an invalid public setting', () => {
    expect(publicSiteOrigin('https://localhost', true, 'capacitor://localhost', 'https://api.example.test/')).toBe('https://api.example.test');
  });
});
