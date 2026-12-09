import { expect, test, type APIRequestContext } from '@playwright/test';

async function register(request: APIRequestContext, key: string) {
  const email = `handoff-removal-${key}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: key, rabbitryName: `Fixture ${key}`, seedDemo: false },
  });
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  return { email, password, headers: { Authorization: `Bearer ${token}` } };
}

async function makeRoute(request: APIRequestContext, headers: Record<string, string>, title: string) {
  const response = await request.post('/api/v1/deliveries/routes', {
    headers, data: { title, origin: 'Alpha', destination: 'Beta', departureDate: '2027-09-01', isPublic: true },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id as string;
}

test('previews a linked handoff and keeps reservation and handoff history on cancellation', async ({ page, request }, info) => {
  const driver = await register(request, `driver-${info.project.name}`);
  const rider = await register(request, `rider-${info.project.name}`);
  const routeTitle = 'Handoff fixture route';
  const routeId = await makeRoute(request, driver.headers, routeTitle);
  const reserved = await request.post(`/api/v1/deliveries/routes/${routeId}/reservations`, {
    headers: rider.headers, data: { spotsRequested: 1, pickupCity: 'Alpha', stopCity: 'Beta' },
  });
  expect(reserved.status()).toBe(201);
  const booking = await reserved.json();
  expect((await request.put(`/api/v1/deliveries/reservations/${booking.id}`, {
    headers: driver.headers, data: { status: 'approved' },
  })).status()).toBe(200);

  const rabbit = await request.post('/api/v1/rabbits', { headers: rider.headers, data: { name: 'Synthetic animal', breed: 'Rex', sex: 'doe' } });
  expect(rabbit.status()).toBe(201);
  const animal = await rabbit.json();
  expect((await request.post('/api/v1/deliveries/pickups', {
    headers: rider.headers, data: { pickupType: 'barn_pickup', contactName: 'Fixture incompatible pickup',
      scheduledDate: '2027-09-01', reservationId: booking.id, rabbitId: animal.id },
  })).status()).toBe(400);
  const newPickup = await request.post('/api/v1/deliveries/pickups', {
    headers: rider.headers, data: { pickupType: 'incoming_pickup', contactName: 'Fixture driver',
      scheduledDate: '2027-09-01', reservationId: booking.id, rabbitId: animal.id },
  });
  expect(newPickup.status()).toBe(201);
  const pickup = await newPickup.json();
  const base = `/api/v1/deliveries/pickups/${pickup.id}`;
  const removalPreview = async () => {
    const response = await request.get(`${base}/removal-preview`, { headers: rider.headers });
    expect(response.status()).toBe(200);
    return response.json();
  };
  expect((await request.get(`${base}/removal-preview`, { headers: driver.headers })).status()).toBe(404);
  expect((await request.delete(base, { headers: rider.headers })).status()).toBe(409);
  expect((await request.put(base, { headers: rider.headers, data: { pickupType: 'barn_pickup' } })).status()).toBe(409);
  const before = await removalPreview();
  expect(before).toMatchObject({ canCancel: true, canDelete: false, reservation: { id: booking.id, status: 'approved' } });
  expect((await request.post(`${base}/cancel`, { headers: rider.headers, data: { version: 'stale' } })).status()).toBe(409);

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(rider.email);
  await form.getByLabel('Password', { exact: true }).fill(rider.password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/deliveries?tab=trains&hub=${routeId}`);
  await page.getByRole('button', { name: 'Schedule my pickup' }).click();
  const pickupForm = page.getByRole('dialog', { name: 'Schedule handoff' });
  await expect(pickupForm.getByRole('radio', { name: /Pick up an incoming animal/ })).toBeChecked();
  await pickupForm.getByRole('radio', { name: /Buyer pickup at my barn/ }).check();
  const matchPickup = '**/api/v1/deliveries/pickups';
  await page.route(matchPickup, async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({ status: 422, json: { error: 'Fixture draft captured' } });
    } else await route.continue();
  });
  const [sent] = await Promise.all([
    page.waitForRequest((outgoing) => outgoing.method() === 'POST' && outgoing.url().endsWith('/api/v1/deliveries/pickups')),
    pickupForm.getByRole('button', { name: 'Save handoff' }).click(),
  ]);
  expect(sent.postDataJSON()).toMatchObject({ pickupType: 'barn_pickup', reservationId: null });
  await page.unroute(matchPickup);
  await page.goto('/deliveries?tab=pickups');
  const action = page.getByRole('button', { name: 'Review handoff removal' });
  await action.click();
  const dialog = page.getByRole('dialog', { name: 'Review handoff removal' });
  await expect(dialog).toContainText('Synthetic animal');
  await expect(dialog).toContainText('2027-09-01');
  await expect(dialog).toContainText(routeTitle);
  await expect(dialog).toContainText('does not cancel a route reservation');
  await expect(dialog.getByRole('button', { name: 'Permanently delete' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Keep handoff' }).click();
  await expect(action).toBeFocused();
  expect((await removalPreview()).handoff.status).toBe('scheduled');

  await action.click();
  await dialog.getByRole('button', { name: 'Record cancellation' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'History', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(action).toBeVisible();
  expect(await removalPreview()).toMatchObject({ canCancel: false, canDelete: false,
    handoff: { status: 'cancelled' }, reservation: { id: booking.id, status: 'approved' } });
  expect((await request.delete(base, { headers: rider.headers })).status()).toBe(409);
});
