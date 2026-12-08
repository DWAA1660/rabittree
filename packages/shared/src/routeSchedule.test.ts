import { describe, expect, it } from 'vitest';
import { formatRouteEta, isRouteTimeZone, stopEtaOutsideRoute } from './routeSchedule.js';

describe('transport schedules', () => {
  it('preserves each stop’s wall clock across a zone boundary', () => {
    expect(formatRouteEta('2027-01-08T08:00', 'America/Denver')).toBe('Jan 8, 2027, 8:00 AM (America/Denver)');
    expect(formatRouteEta('2027-01-08T09:00', 'America/Chicago')).toBe('Jan 8, 2027, 9:00 AM (America/Chicago)');
    expect(isRouteTimeZone('America/Chicago')).toBe(true);
    expect(isRouteTimeZone('America/Invalid')).toBe(false);
    expect(isRouteTimeZone('+05:00')).toBe(false);
  });

  it('does not guess a timezone for legacy ETAs or shift legacy offsets', () => {
    expect(formatRouteEta('1:00 PM')).toBe('1:00 PM (time zone not specified)');
    expect(formatRouteEta('2027-01-08T00:15:00-07:00')).toBe('Jan 8, 2027, 12:15 AM (UTC-07:00)');
  });

  it('treats both route endpoints as inclusive wall dates', () => {
    const start = '2027-01-08';
    const end = '2027-01-10';
    expect(stopEtaOutsideRoute('2027-01-07T23:00', start, end)).toBe(true);
    expect(stopEtaOutsideRoute('2027-01-08T00:00', start, end)).toBe(false);
    expect(stopEtaOutsideRoute('2027-01-10T23:59', start, end)).toBe(false);
    expect(stopEtaOutsideRoute('2027-01-11T00:00', start, end)).toBe(true);
    expect(stopEtaOutsideRoute('2027-01-11T00:00', start, null)).toBe(false);
  });
});
