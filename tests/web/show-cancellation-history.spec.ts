import { expect, test, type APIRequestContext } from '@playwright/test';

async function register(request: APIRequestContext, key: string) {
  const email = `show-cancel-${key}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: key, rabbitryName: `Fixture ${key}`, seedDemo: false },
  });
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  return { email, password, headers: { Authorization: `Bearer ${token}` } };
}

test('keeps public show links and participant records after cancellation', async ({ page, request }, info) => {
  const host = await register(request, `host-${info.project.name}`);
  const guest = await register(request, `guest-${info.project.name}`);
  const title = `Public fixture show ${info.project.name}`;
  const created = await request.post('/api/v1/shows/upcoming', { headers: host.headers,
    data: { title, startDate: '2027-09-01', city: 'Fixture Town', publiclyListed: true, forceCreate: true, iAmGoing: false },
  });
  expect(created.status()).toBe(201);
  const show = await created.json();
  const base = `/api/v1/shows/upcoming/${show.id}`;
  expect((await request.delete(base, { headers: host.headers })).status()).toBe(409);
  expect((await request.post(`${base}/rsvp?view=public`, {
    headers: guest.headers, data: { status: 'going', addCalendarTask: false },
  })).status()).toBe(200);
  expect((await request.post(`${base}/cancel`, { headers: guest.headers })).status()).toBe(404);

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(host.email);
  await form.getByLabel('Password', { exact: true }).fill(host.password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/shows');
  const action = page.getByRole('button', { name: `Review cancellation of ${title}`, exact: true });
  await action.click();
  const dialog = page.getByRole('dialog', { name: 'Review show cancellation' });
  await expect(dialog).toContainText('1 existing RSVPs');
  await expect(dialog).toContainText('same public link');
  await expect(dialog.getByRole('button', { name: 'Permanently delete' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Keep show' }).click();
  await expect(action).toBeFocused();
  const publicEndpoint = `/api/v1/public/shows/${show.id}`;
  expect(await (await request.get(publicEndpoint)).json()).toMatchObject({ title, cancelled: false });

  await action.click();
  await dialog.getByRole('button', { name: 'Record cancellation' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await (await request.get(publicEndpoint)).json()).toMatchObject({ title, cancelled: true });
  expect(await (await request.get(`${base}/rsvp`, { headers: guest.headers })).json()).toMatchObject({ status: 'going' });
  expect((await request.post(`${base}/rsvp?view=public`, {
    headers: guest.headers, data: { status: 'interested', addCalendarTask: false },
  })).status()).toBe(409);
  expect((await request.delete(base, { headers: host.headers })).status()).toBe(409);
  await page.goto(`/shows/${show.id}`);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(page.getByText('This show is not accepting new RSVPs.', { exact: true })).toBeVisible();
});

test('will not delete a private event after participant records exist', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop', 'API-only fixture');
  const host = await register(request, 'private-host');
  const guest = await register(request, 'private-guest');
  const out = await request.post('/api/v1/shows/upcoming', { headers: host.headers,
    data: { title: 'Private fixture show', city: 'Fixture Town', startDate: '2027-09-30', publiclyListed: false, forceCreate: true, iAmGoing: false },
  });
  expect(out.status()).toBe(201);
  const show = await out.json();
  const base = `/api/v1/shows/upcoming/${show.id}`;
  expect((await request.post(`${base}/rsvp`, {
    headers: guest.headers, data: { status: 'interested', addCalendarTask: false },
  })).status()).toBe(200);
  const preview = await request.get(`${base}/removal-preview`, { headers: host.headers });
  expect(await preview.json()).toMatchObject({ publiclyListed: false, rsvpCount: 1, canDelete: false });
  expect((await request.delete(base, { headers: host.headers })).status()).toBe(409);

  const emptyShow = await request.post('/api/v1/shows/upcoming', { headers: host.headers,
    data: { title: 'Empty private fixture', city: 'Fixture Town', startDate: '2027-10-01', publiclyListed: false, forceCreate: true, iAmGoing: false },
  });
  expect(emptyShow.status()).toBe(201);
  expect((await request.delete(`/api/v1/shows/upcoming/${(await emptyShow.json()).id}`, { headers: host.headers })).status()).toBe(200);
});
