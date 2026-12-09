import { expect, test } from '@playwright/test';

test('public route keeps shareable filters, restores Back state, and never reuses a removed stop index', async ({ page, request }, info) => {
  const signup = await request.post('/api/v1/auth/register', { data: {
    email: `route-filters-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Route Filters Fixture', rabbitryName: 'Route Filters Fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await signup.json()).token };
  const earlier = { city: 'Earlier Fixture Stop', meetingSpot: 'Fixture Square' };
  const midpoint = { city: 'Fixture Midpoint', meetingSpot: 'Fixture Hall' };
  const created = await request.post('/api/v1/deliveries/routes', { headers, data: {
    title: 'Fixture filter route', origin: 'Alpha', destination: 'Beta', departureDate: '2027-09-01',
    isPublic: true, stops: [earlier, midpoint],
  } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const link = `/routes/${id}`;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => sessionStorage.setItem('route-share-fixture', value),
    } });
  });

  let requested: URLSearchParams[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === `/api/v1/public/routes/${id}`) requested.push(url.searchParams);
  });
  await page.goto(link);
  const stop = page.getByRole('combobox', { name: 'Your pickup from driver' });
  const species = page.getByRole('combobox', { name: 'Listing species' });
  const sex = page.getByRole('combobox', { name: 'Listing sex' });
  const price = page.getByRole('spinbutton', { name: 'Maximum listing price' });
  const search = page.getByRole('textbox', { name: 'Search route listings' });

  await page.getByRole('button', { name: /Fixture Midpoint/ }).click();
  await species.selectOption('rabbit');
  await sex.selectOption('doe');
  await price.fill('40.50');
  await search.fill('fixture barn search');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await expect.poll(() => requested.map((query) => Object.fromEntries(query)), { timeout: 10_000 }).toContainEqual({
    pickupStopIndex: '2', species: 'rabbit', sex: 'doe', maxPriceCents: '4050', q: 'fixture barn search',
  });
  await expect(stop).toHaveValue('2');

  await page.getByRole('button', { name: 'Copy Shareable Route Link' }).click();
  const shared = new URL((await page.evaluate(() => sessionStorage.getItem('route-share-fixture')))!);
  expect(shared.pathname).toBe(link);
  expect(shared.searchParams.get('stop')).toBeTruthy();
  expect(shared.searchParams.get('maxPriceCents')).toBe('4050');
  expect(shared.searchParams.get('q')).toBeNull();

  await page.getByRole('link', { name: 'Back to Marketplace' }).click();
  await expect(page).toHaveURL(/\/marketplace$/);
  await page.goBack();
  await expect(stop).toHaveValue('2');
  await expect(species).toHaveValue('rabbit');
  await expect(sex).toHaveValue('doe');
  await expect(price).toHaveValue('40.5');
  await expect(search).toHaveValue('fixture barn search');

  const removeEarlier = await request.put(`/api/v1/deliveries/routes/${id}`, { headers, data: { stops: [midpoint] } });
  expect(removeEarlier.status()).toBe(200);
  requested = [];
  // A navigation to the identical current URL is a reload, which preserves
  // browser history state. Start from another page to open a fresh shared URL.
  await page.goto('/marketplace');
  await page.goto(shared.pathname + shared.search);
  await expect(stop).toHaveValue('1');
  await expect(search).toHaveValue('');
  await expect.poll(() => requested.some((query) => query.get('pickupStopIndex') === '1')).toBe(true);

  const removeSelection = await request.put(`/api/v1/deliveries/routes/${id}`, { headers, data: { stops: [] } });
  expect(removeSelection.status()).toBe(200);
  await page.goto(shared.pathname + shared.search);
  await expect(page.getByRole('status').filter({ hasText: 'The selected pickup stop is no longer on this route' })).toBeVisible();
  await expect(stop).toHaveValue('');
  await expect(species).toHaveValue('rabbit');
  await expect(sex).toHaveValue('doe');
  expect(new URL(page.url()).searchParams.get('stop')).toBeNull();
});
