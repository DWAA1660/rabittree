import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('downloads the public all-day calendar file without private event details', async ({ page }) => {
  await page.route('**/api/v1/public/shows/calendar-fixture', (route) => route.fulfill({ json: {
    id: 'calendar-fixture', title: 'Fixture calendar show', clubName: '', city: 'Fixture Town', venueName: 'Fixture Hall',
    address: '', startDate: '2028-03-12', startTime: '09:30', endDate: '2028-03-13',
    endTime: '', entryDeadline: null, cancelled: false, notes: 'This fixture note must not be exported.',
  } }));
  await page.goto('/shows/calendar-fixture');
  await expect(page.getByText(/No venue time zone was published/)).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download calendar event' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('rabbittree-show.ics');
  const output = (await readFile(await download.path(), 'utf8')).replace(/\r\n /g, '');
  expect(output).toContain('DTSTART;VALUE=DATE:20280312');
  expect(output).toContain('DTEND;VALUE=DATE:20280314');
  expect(output).toContain('LOCATION:Fixture Hall\\, Fixture Town');
  expect(output).toContain('Published start time: 09:30');
  expect(output).not.toContain('fixture note');
});
