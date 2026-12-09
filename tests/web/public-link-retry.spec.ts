import { expect, test, type APIRequestContext } from '@playwright/test';

async function fixtureHeaders(request: APIRequestContext, key: string) {
  const signup = await request.post('/api/v1/auth/register', { data: {
    email: `public-retry-${key}@example.test`, password: 'fixture-only-password',
    ownerName: 'Fixture Breeder', rabbitryName: 'Fixture Public Retry', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  return { Authorization: 'Bearer ' + (await signup.json()).token };
}

test('public route retries an interrupted request without changing the share URL', async ({ page, request }, info) => {
  const headers = await fixtureHeaders(request, `route-${info.project.name}`);
  const title = 'Fixture route with retry';
  const created = await request.post('/api/v1/deliveries/routes', {
    headers, data: { title, origin: 'Alpha', destination: 'Beta', departureDate: '2027-09-01', isPublic: true },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const link = `/routes/${id}`;
  await page.route(`**/api/v1/public/routes/${id}*`, (route) => route.abort('failed'), { times: 1 });
  await page.goto(link);
  await expect(page.getByRole('alert')).toHaveText('Could not load this delivery route');
  await page.getByRole('button', { name: 'Retry loading route' }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(link);

  await page.goto('/routes/nonexistent-fixture-route');
  await expect(page.getByRole('heading', { name: 'Delivery route not found' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry loading route' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
});

test('public pedigrees retry temporary service errors and discard stale generation results', async ({ page, request }, info) => {
  const headers = await fixtureHeaders(request, `pedigree-${info.project.name}`);
  const imported = await request.post('/api/v1/pedigrees/import', { headers, data: { pedigree: {
    name: 'Public Retry Fixture', sire: { name: 'Fixture Sire', sex: 'buck' },
  } } });
  expect(imported.status()).toBe(201);
  const { shareToken } = await imported.json();
  const link = `/p/${shareToken}`;
  const endpoint = `**/api/v1/public/pedigree/${shareToken}?generations=`;
  await page.route(endpoint + '4', (route) => route.fulfill({ status: 503, body: '<h1>Temporarily unavailable</h1>' }), { times: 1 });
  await page.goto(link);
  await expect(page.getByRole('alert')).toHaveText('Could not load this pedigree');
  await page.getByRole('button', { name: 'Retry loading pedigree' }).click();
  await expect(page.getByRole('button', { name: '4-Gen', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(new URL(page.url()).pathname).toBe(link);

  let release!: () => void;
  let markFinished!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const finished = new Promise<void>((resolve) => { markFinished = resolve; });
  await page.route(endpoint + '6', async (route) => {
    await pending;
    try { await route.fulfill({ status: 403, json: { isPrivate: true } }); }
    catch { /* The obsolete request may already be aborted. */ }
    finally { markFinished(); }
  });
  const requested = page.waitForRequest((request) => request.url().includes(`/${shareToken}?generations=6`));
  try {
    await page.getByRole('button', { name: '6-Gen', exact: true }).click();
    await requested;
    await page.getByRole('button', { name: '8-Gen', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Modern Tree (8-Gen)', exact: true })).toBeVisible();
  } finally {
    release();
  }
  await finished;
  await expect(page.getByRole('heading', { name: 'Private Pedigree' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '8-Gen', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.route('**/api/v1/public/pedigree/private-fixture?*', (route) => route.fulfill({
    status: 403, json: { isPrivate: true, rabbitName: 'Private Fixture' },
  }));
  await page.goto('/p/private-fixture');
  await expect(page.getByRole('heading', { name: 'Private Pedigree' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry loading pedigree' })).toHaveCount(0);
  await page.goto('/p/nonexistent-fixture-pedigree');
  await expect(page.getByRole('heading', { name: 'Shared pedigree not found' })).toBeVisible();
});
