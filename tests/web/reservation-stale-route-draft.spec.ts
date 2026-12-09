import { expect, test, type APIRequestContext } from '@playwright/test';

async function account(request: APIRequestContext, name: string) {
  const email = `reservation-refresh-${name}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: name, rabbitryName: `Fixture ${name}`, seedDemo: false,
  } });
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  return { email, password, headers: { Authorization: `Bearer ${token}` } };
}

test('changing a route requires explicit replacement without losing the request draft', async ({ page, request }, info) => {
  const driver = await account(request, `driver-${info.project.name}`);
  const buyer = await account(request, `buyer-${info.project.name}`);
  const created = await request.post('/api/v1/deliveries/routes', {
    headers: driver.headers,
    data: { title: 'Draft refresh fixture', routeType: 'rabbit_train', origin: 'Origin', destination: 'Destination',
      departureDate: '2099-05-01', isPublic: true, acceptedSpecies: 'rabbits', rabbitSpots: 6,
      stops: [{ city: 'Old Town', meetingSpot: 'Old library', eta: '' }] },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(buyer.email);
  await auth.getByLabel('Password', { exact: true }).fill(buyer.password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/deliveries?tab=trains&routeId=${id}&driverPickup=Origin&reserveStop=Old%20Town&rabbit=Fixture`);
  const dialog = page.getByRole('dialog', { name: 'Request a Hole / Custom Stop' });
  const dropOff = dialog.getByRole('combobox', { name: /Driver drop-off/ });
  const notes = dialog.getByRole('textbox', { name: 'Notes for the driver' });
  const submit = dialog.getByRole('button', { name: 'Send Request & Open Chat' });
  await expect(dropOff).toHaveValue('Old Town');
  await notes.fill('Keep these exact fixture notes.');

  const changed = await request.put(`/api/v1/deliveries/routes/${id}`, {
    headers: driver.headers, data: { rabbitSpots: 3, stops: [{ city: 'Replacement Town', meetingSpot: 'New library', eta: '' }] },
  });
  expect(changed.status()).toBe(200);
  expect(await changed.json()).toMatchObject({ rabbitSpots: 3, totalSpots: 3 });
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('Drop-off “Old Town” was removed');
  await expect(dialog.getByRole('alert')).toContainText('Availability changed from 6 to 3 open rabbit spaces');
  await expect(notes).toHaveValue('Keep these exact fixture notes.');
  await expect(dropOff).toHaveValue('');
  const empty = await request.get('/api/v1/deliveries/my-requests', { headers: buyer.headers });
  expect(await empty.json()).toEqual([]);

  await dropOff.selectOption('Replacement Town');
  await submit.click();
  await expect(dialog).toHaveCount(0);
  const requests = await request.get('/api/v1/deliveries/my-requests', { headers: buyer.headers });
  expect(await requests.json()).toMatchObject([{
    routeId: id, pickupCity: 'Origin', stopCity: 'Replacement Town', notes: 'Keep these exact fixture notes.',
  }]);
});
