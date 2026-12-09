import { expect, test } from '@playwright/test';

test('public schedule metadata keeps uninterrupted names and addresses inside their columns', async ({ page }) => {
  const values = {
    clubName: 'ClubFixture'.repeat(10),
    city: 'CityFixture'.repeat(8),
    venueName: 'VenueNameFixture'.repeat(8),
    address: 'FixtureStreet'.repeat(14),
  };
  await page.route('**/api/v1/public/shows/fixture-wrap', route => route.fulfill({ json: {
    id: 'fixture-wrap', title: 'Fixture Show', ...values,
    startDate: '2028-03-12', startTime: '09:00', endDate: '2028-03-13',
    endTime: '', entryDeadline: null, cancelled: false,
  } }));
  await page.goto('/shows/fixture-wrap');
  await expect(page.getByRole('heading', { name: 'Fixture Show' })).toBeVisible();
  for (const value of Object.values(values)) {
    const field = page.getByText(value, { exact: true });
    const measured = await field.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      const lines = Array.from(range.getClientRects());
      return {
        contained: lines.every(line => line.left >= rect.left - 1 &&
          line.right <= rect.right + 1 && line.right <= document.documentElement.clientWidth + 1),
        wraps: lines.length > 1,
      };
    });
    expect(measured.contained, value).toBe(true);
    if (page.viewportSize()!.width <= 390) expect(measured.wraps, value).toBe(true);
  }
});
