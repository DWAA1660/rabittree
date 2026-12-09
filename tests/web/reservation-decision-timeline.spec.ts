import { expect, test, type APIRequestContext } from '@playwright/test';

async function account(request: APIRequestContext, name: string) {
  const email = `reservation-history-${name}@example.test`;
  const password = 'fixture-only-password';
  const created = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: name, rabbitryName: `History Fixture ${name}`, seedDemo: false,
  } });
  expect(created.status()).toBe(201);
  const { token } = await created.json();
  return { email, password, headers: { Authorization: `Bearer ${token}` } };
}

test('reservation decisions are dated, available after reload, and visible only to participants', async ({ request, page }, info) => {
  const driver = await account(request, `driver-${info.project.name}`);
  const buyer = await account(request, `buyer-${info.project.name}`);
  const other = await account(request, `other-${info.project.name}`);
  const route = await request.post('/api/v1/deliveries/routes', { headers: driver.headers, data: {
    title: 'Decision audit fixture', routeType: 'rabbit_train', departureDate: '2099-08-01',
    origin: 'Alpha', destination: 'Beta', totalSpots: 6, isPublic: true,
  } });
  expect(route.status()).toBe(201);
  const { id: routeId } = await route.json();
  async function createReservation(headers: Record<string, string>) {
    const created = await request.post(`/api/v1/deliveries/routes/${routeId}/reservations`, {
      headers, data: { pickupCity: 'Alpha', stopCity: 'Beta', spotsRequested: 1, rabbitSummary: 'Fixture rabbit' },
    });
    expect(created.status()).toBe(201);
    return (await created.json()).id as string;
  }
  const id = await createReservation(buyer.headers);
  const path = `/api/v1/deliveries/reservations/${id}`;
  const revised = await request.put(path, { headers: driver.headers, data: {
    action: 'tweak_dropoff', status: 'pending', proposedDropoffCity: 'Beta library',
  } });
  expect(revised.status()).toBe(200);
  const approved = await request.put(path, { headers: buyer.headers, data: { action: 'approve_dropoff', status: 'approved' } });
  expect(approved.status()).toBe(200);
  expect((await request.get(`${path}/timeline`, { headers: other.headers })).status()).toBe(404);
  const visible = await request.get(`${path}/timeline`, { headers: buyer.headers });
  expect(visible.status()).toBe(200);
  const timeline = await visible.json();
  expect(timeline.status).toBe('approved');
  expect(timeline.events.map((event: { kind: string }) => event.kind)).toEqual(['requested', 'revised', 'approved']);
  expect(timeline.events[1].proposedDropoffCity).toBe('Beta library');
  expect(timeline.events[2].dropoffCity).toBe('Beta library');
  expect(timeline.events.every((event: { occurredAt: string }) => /^\d{4}-\d{2}-\d{2}T/.test(event.occurredAt))).toBe(true);

  const deniedId = await createReservation(other.headers);
  const deniedPath = `/api/v1/deliveries/reservations/${deniedId}`;
  const denied = await request.put(deniedPath, { headers: driver.headers, data: { status: 'declined', declineReason: 'Fixture trailer unavailable' } });
  expect(denied.status()).toBe(200);
  const deniedVisible = await request.get(`${deniedPath}/timeline`, { headers: other.headers });
  expect(await deniedVisible.json()).toMatchObject({
    status: 'declined', events: [{ kind: 'requested' }, { kind: 'denied', reason: 'Fixture trailer unavailable', deniedBy: 'driver' }],
  });

  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(buyer.email);
  await auth.getByLabel('Password', { exact: true }).fill(buyer.password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/deliveries?tab=dash');
  const buyerCard = page.locator('#buyer-transport-requests');
  for (let round = 0; round < 2; round++) {
    await buyerCard.getByText('Decision history', { exact: true }).click();
    await expect(buyerCard.getByText('Current status: Approved')).toBeVisible();
    await expect(buyerCard.getByText('Proposed drop-off: Beta library', { exact: true })).toBeVisible();
    await expect(buyerCard.locator('time')).toHaveCount(3);
    if (round === 0) await page.reload();
  }
});
