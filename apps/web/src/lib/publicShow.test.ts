import { expect, it } from 'vitest';
import { publicShowPath, publicShowStatus, showRsvpSignInPath } from './publicShow';

it('keeps the canonical show destination when opening sign-in', () => {
  const id = 'fixture-a/b?c';
  const path = publicShowPath(id);
  expect(path).toBe('/shows/fixture-a%2Fb%3Fc');
  expect(new URL(showRsvpSignInPath(id), 'https://example.test').searchParams.get('next')).toBe(path);
});

it('marks a published show as scheduled, on the calendar today, past, or cancelled', () => {
  const show = { startDate: '2099-04-05', endDate: '2099-04-06', cancelled: false };
  expect(publicShowStatus(show, '2099-04-04')).toBe('Scheduled');
  expect(publicShowStatus(show, '2099-04-06')).toBe('Scheduled for today');
  expect(publicShowStatus(show, '2099-04-07')).toBe('Past show');
  expect(publicShowStatus({ ...show, cancelled: true }, '2099-04-04')).toBe('Cancelled');
});
