import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function fixtureAccount(request: APIRequestContext, name: string) {
  const email = `transport-${name}@example.test`;
  const password = 'fixture-only-password';
  const result = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: name, rabbitryName: `Rabbitry ${name}`, seedDemo: false,
  } });
  expect(result.status()).toBe(201);
  const { token } = await result.json();
  return { email, password, headers: { Authorization: `Bearer ${token}` } };
}

async function signIn(page: Page, account: { email: string; password: string }) {
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(account.email);
  await form.getByLabel('Password', { exact: true }).fill(account.password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
}

test('Back and Escape preserve unsent route drafts without creating routes', async ({ page, request }, info) => {
  const account = await fixtureAccount(request, `draft-${info.project.name}`);
  await signIn(page, account);
  await page.goto('/deliveries?tab=routes');
  const trigger = page.getByRole('button', { name: 'Plan route', exact: true }).first();
  await trigger.click();
  const title = page.getByRole('textbox', { name: 'Route title' });
  const heading = page.getByRole('heading', { name: 'Plan route', exact: true });
  await title.fill('Not published');
  await title.press('Escape');
  await expect(page.getByRole('region', { name: 'Unsaved route draft' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(title).toHaveValue('Not published');
  await page.goBack();
  await expect(heading).toHaveCount(0);
  await page.reload();
  await trigger.click();
  await expect(title).toHaveValue('Not published');
  await expect(page.getByText('Local draft restored.', { exact: false })).toBeVisible();
  await title.press('Escape');
  await page.getByRole('button', { name: 'Discard draft' }).click();
  await expect(heading).toHaveCount(0);
  await trigger.click();
  await expect(title).toHaveValue('');
  const routes = await request.get('/api/v1/deliveries/routes', { headers: account.headers });
  expect(await routes.json()).toEqual([]);
});

test('handoff preview separates no deposit, paid-in-full and approved credit', async ({ page, request }, info) => {
  const account = await fixtureAccount(request, `payment-${info.project.name}`);
  await signIn(page, account);
  await page.goto('/deliveries?tab=pickups');
  await page.getByRole('button', { name: 'Schedule handoff', exact: true }).first().click();
  const price = page.getByRole('textbox', { name: /Sale price/ });
  const deposit = page.getByRole('textbox', { name: /Deposit received/ });
  const save = page.getByRole('button', { name: 'Save handoff' });
  await price.fill('-1');
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  await price.fill('25');
  await expect(page.getByText(/Balance due:.*25.00.*No deposit/)).toBeVisible();
  await deposit.fill('25');
  await expect(page.getByText('Paid in full. Balance due:', { exact: false })).toBeVisible();
  await deposit.fill('26');
  await expect(deposit).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  await page.getByRole('checkbox', { name: /Record the excess.* as credit/ }).check();
  await expect(page.getByText(/Balance due:.*0.00.*Credit:.*1.00/)).toBeVisible();
  await expect(save).toBeEnabled();
});

test('public itinerary exposes an ordered text alternative with distances and instructions', async ({ page, request }, info) => {
  const account = await fixtureAccount(request, `itinerary-${info.project.name}`);
  const result = await request.post('/api/v1/deliveries/routes', { headers: account.headers, data: {
    title: 'Transport fixture', departureDate: '2099-01-08', departureTimeZone: 'America/Denver',
    origin: 'Cody, Wyoming', originLat: 44.526, originLon: -109.056,
    destination: 'Billings, Montana', destinationLat: 45.787, destinationLon: -108.496,
    notes: 'Bring an animal carrier.',
    stops: [{ city: 'Powell, Wyoming', lat: 44.753, lon: -108.757, eta: '2099-01-08T10:30',
      timeZone: 'America/Denver', meetingSpot: 'Meet by the east gate.' }],
  } });
  expect(result.status()).toBe(201);
  const { id } = await result.json();
  await page.goto(`/routes/${id}`);
  const region = page.getByRole('region', { name: 'Text itinerary' });
  const list = region.getByRole('list');
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('listitem').nth(0)).toContainText('Cody, Wyoming');
  await expect(list.getByRole('listitem').nth(1)).toContainText(/Powell, Wyoming.*10:30 AM \(America\/Denver\).*mi from previous stop.*Handoff: Meet by the east gate\./);
  await expect(list.getByRole('listitem').nth(2)).toContainText('Billings, Montana');
  await expect(region).toContainText('Bring an animal carrier.');
});
