import { expect, test } from '@playwright/test';

test('Marketplace explains nearest sorting without requesting device location', async ({ page }) => {
  const listing = {
    id: 'fixture-distance', userId: 'fixture-seller', name: 'Fixture distance listing', prefix: '',
    species: 'rabbit', breed: 'Holland Lop', sex: 'buck', variety: '', status: 'for_sale', currency: 'USD',
    availableRoutesCount: 0, availableRoutes: [], photos: [], rabbitryName: 'Fixture sellers', rabbitrySlug: 'fixture-sellers',
    rabbitryLocation: '', effectiveRouteMeetMiles: 50, closestComparisonMiles: null,
  };
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => { throw new Error('Distance settings must not request geolocation.'); };
  });
  await page.route('**/api/v1/public/marketplace?*', (route) => route.fulfill({ json: { listings: [listing], breeds: [] } }));
  await page.goto('/marketplace');
  await expect(page.getByRole('heading', { name: 'Marketplace', exact: true })).toBeVisible();
  const sort = page.getByRole('combobox', { name: 'Sort listings' });
  await expect(sort.getByRole('option', { name: 'Closest to Me' })).toBeDisabled();
  await expect(sort).toHaveAccessibleDescription('Choose a verified pickup town to compare distances. No device location is required.');
});
