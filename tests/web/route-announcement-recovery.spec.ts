import { expect, test, type APIRequestContext } from '@playwright/test';

async function register(request: APIRequestContext, key: string) {
  const email = `route-announcement-${key}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: key, rabbitryName: `Fixture ${key}`, seedDemo: false },
  });
  expect(response.status()).toBe(201);
  const { token, user } = await response.json();
  return { email, password, id: user.id as string, headers: { Authorization: `Bearer ${token}` } };
}

async function makeRoute(request: APIRequestContext, headers: Record<string, string>, title: string) {
  const response = await request.post('/api/v1/deliveries/routes', {
    headers, data: { title, origin: 'Alpha', destination: 'Beta', departureDate: '2027-09-01', isPublic: true },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id as string;
}

test('previews active riders and retries a lost response without duplicating the broadcast', async ({ page, request }, info) => {
  const driver = await register(request, `driver-${info.project.name}`);
  const rider = await register(request, `rider-${info.project.name}`);
  const title = 'Announcement fixture route';
  const id = await makeRoute(request, driver.headers, title);
  const base = `/api/v1/deliveries/routes/${id}`;
  const reservation = await request.post(`${base}/reservations`, { headers: rider.headers, data: { spotsRequested: 1 } });
  expect(reservation.status()).toBe(201);

  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const attempts: string[] = [];
  await page.route(`**${base}/announcements`, async (route) => {
    const key = route.request().headers()['idempotency-key'];
    attempts.push(key);
    const response = await route.fetch();
    if (attempts.length === 1) {
      await gate;
      return route.fulfill({ status: 503, json: { error: 'Fixture lost the successful acknowledgement' } });
    }
    return route.fulfill({ response });
  });

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(driver.email);
  await form.getByLabel('Password', { exact: true }).fill(driver.password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/deliveries?tab=routes');
  await page.getByRole('button', { name: /Requests & updates/ }).click();
  await page.getByRole('button', { name: /Announcements \(0\)/ }).click();
  const composer = page.getByRole('region', { name: 'Route announcement' });
  const draft = 'Synthetic route update';
  await composer.getByLabel('Announcement text').fill(draft);
  await composer.getByRole('button', { name: 'Preview announcement' }).click();
  await expect(composer.getByText(/Audience: Riders with a pending or approved reservation/)).toContainText('currently 1');
  await expect(composer.getByText(draft, { exact: true })).toBeVisible();
  expect(attempts).toHaveLength(0);
  try {
    await composer.getByRole('button', { name: 'Send announcement' }).evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(composer.getByRole('status')).toHaveText('Sending announcement…');
    await expect(composer.getByRole('button', { name: 'Sending…' })).toBeDisabled();
  } finally {
    release();
  }
  await expect(composer.getByRole('alert')).toContainText('Your draft was kept');
  expect(attempts).toHaveLength(1);
  await composer.getByRole('button', { name: 'Edit draft' }).click();
  await expect(composer.getByLabel('Announcement text')).toHaveValue(draft);
  await composer.getByRole('button', { name: 'Preview announcement' }).click();
  await composer.getByRole('button', { name: 'Send announcement' }).click();
  await expect(composer.getByRole('status')).toHaveText('Announcement sent to 1 reserved rider.');
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  expect(attempts[0]).toMatch(/^[a-f0-9-]{36}$/i);
  const hub = await request.get(`${base}/hub`, { headers: driver.headers });
  expect((await hub.json()).announcements.filter((entry: { body: string }) => entry.body === draft)).toHaveLength(1);
  const inbox = await request.get(`/api/v1/community/messages/${driver.id}`, { headers: rider.headers });
  expect(inbox.status()).toBe(200);
  expect((await inbox.json()).messages.filter((entry: { body: string }) => entry.body.endsWith(draft))).toHaveLength(1);
});
