import { expect, test, type APIRequestContext } from '@playwright/test';

async function register(request: APIRequestContext, key: string) {
  const email = `route-removal-${key}@example.test`;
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

test('review blocks destructive deletion and safely closes a booked route', async ({ page, request }, info) => {
  const driver = await register(request, `driver-${info.project.name}`);
  const buyer = await register(request, `buyer-${info.project.name}`);
  const other = await register(request, `other-${info.project.name}`);
  const title = 'Reserved fixture route';
  const id = await makeRoute(request, driver.headers, title);
  const base = `/api/v1/deliveries/routes/${id}`;
  const confirmPreview = async () => {
    const response = await request.get(`${base}/removal-preview`, { headers: driver.headers });
    expect(response.status()).toBe(200);
    return await response.json();
  };
  expect((await request.get(`${base}/removal-preview`, { headers: buyer.headers })).status()).toBe(404);
  const empty = await confirmPreview();
  expect(empty).toMatchObject({ activeReservations: 0, canDelete: true });
  const requested = await request.post(`${base}/reservations`, { headers: buyer.headers, data: { spotsRequested: 1 } });
  expect(requested.status()).toBe(201);
  const ride = await requested.json();
  expect((await request.put(`/api/v1/deliveries/reservations/${ride.id}`, {
    headers: driver.headers, data: { status: 'approved' },
  })).status()).toBe(200);
  expect((await request.delete(base, { headers: driver.headers })).status()).toBe(409);
  expect((await request.post(`${base}/retire`, { headers: driver.headers, data: { revision: empty.revision } })).status()).toBe(409);
  expect(await confirmPreview()).toMatchObject({ activeReservations: 1, canDelete: false });

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(driver.email);
  await form.getByLabel('Password', { exact: true }).fill(driver.password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/deliveries?tab=routes');
  const remove = page.getByRole('button', { name: `Remove route ${title}`, exact: true });
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Remove route' });
  await expect(dialog).toContainText('1 active reservation');
  await expect(dialog.getByRole('button', { name: 'Edit or reschedule route' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Delete route', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Keep route' }).click();
  expect(await confirmPreview()).toMatchObject({ activeReservations: 1 });

  await remove.click();
  await dialog.getByRole('button', { name: 'Cancel reservations and close route' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Route closed' })).toBeVisible();
  expect(await confirmPreview()).toMatchObject({ activeReservations: 0, reservationHistory: 1, canDelete: false });
  const routes = await request.get('/api/v1/deliveries/routes', { headers: driver.headers });
  expect(await routes.json()).toEqual(expect.arrayContaining([expect.objectContaining({ id, status: 'cancelled', isPublic: false, bookedSpots: 0 })]));
  expect((await request.post(`${base}/reservations`, { headers: other.headers, data: { spotsRequested: 1 } })).status()).toBe(404);
  expect((await request.delete(base, { headers: driver.headers })).status()).toBe(409);
});

test('a route with no dependent bookings can still be deleted', async ({ request }, info) => {
  const driver = await register(request, `empty-${info.project.name}`);
  const id = await makeRoute(request, driver.headers, 'Empty fixture route');
  const base = `/api/v1/deliveries/routes/${id}`;
  expect((await request.delete(base, { headers: driver.headers })).status()).toBe(200);
  expect((await request.get(`${base}/removal-preview`, { headers: driver.headers })).status()).toBe(404);
});

test('active handoffs block closing the route and keep their association', async ({ request }, info) => {
  const driver = await register(request, `handoff-${info.project.name}`);
  const id = await makeRoute(request, driver.headers, 'Handoff fixture route');
  const base = `/api/v1/deliveries/routes/${id}`;
  const handoff = await request.post('/api/v1/deliveries/pickups', {
    headers: driver.headers, data: { routeId: id, scheduledDate: '2027-09-01' },
  });
  expect(handoff.status()).toBe(201);
  const preview = await request.get(`${base}/removal-preview`, { headers: driver.headers });
  const { revision, activeHandoffs, canDelete } = await preview.json();
  expect({ activeHandoffs, canDelete }).toEqual({ activeHandoffs: 1, canDelete: false });
  expect((await request.delete(base, { headers: driver.headers })).status()).toBe(409);
  expect((await request.post(`${base}/retire`, { headers: driver.headers, data: { revision } })).status()).toBe(409);
  const routes = await request.get('/api/v1/deliveries/routes', { headers: driver.headers });
  expect(await routes.json()).toEqual(expect.arrayContaining([expect.objectContaining({ id, status: 'open', bookedSpots: 1 })]));
});

test('closing a completed route leaves its history but cannot reactivate a cancelled booking', async ({ request }, info) => {
  const driver = await register(request, `completed-driver-${info.project.name}`);
  const buyer = await register(request, `completed-buyer-${info.project.name}`);
  const id = await makeRoute(request, driver.headers, 'Completed fixture route');
  const base = `/api/v1/deliveries/routes/${id}`;
  const reservation = await request.post(`${base}/reservations`, { headers: buyer.headers, data: { spotsRequested: 1 } });
  expect(reservation.status()).toBe(201);
  const { id: ride } = await reservation.json();
  const reservationUrl = `/api/v1/deliveries/reservations/${ride}`;
  expect((await request.put(reservationUrl, { headers: driver.headers, data: { status: 'approved' } })).status()).toBe(200);
  expect((await request.put(base, { headers: driver.headers, data: { status: 'completed' } })).status()).toBe(200);
  const preview = await request.get(`${base}/removal-preview`, { headers: driver.headers });
  const { revision } = await preview.json();
  expect((await request.post(`${base}/retire`, { headers: driver.headers, data: { revision } })).status()).toBe(200);

  expect((await request.put(reservationUrl, { headers: driver.headers, data: { status: 'approved' } })).status()).toBe(409);
  const routes = await request.get('/api/v1/deliveries/routes?scope=mine', { headers: driver.headers });
  expect(await routes.json()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id, status: 'completed', isPublic: false, bookedSpots: 0 }),
  ]));
});
