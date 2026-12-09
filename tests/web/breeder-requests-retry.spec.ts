import { expect, test } from '@playwright/test';

test('failed seller transport requests can be retried without obscuring the dashboard', async ({ page, request }, info) => {
  const email = `seller-retry-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Seller', rabbitryName: 'Test Seller', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  let attempts = 0;
  await page.route('**/api/v1/deliveries/breeder-requests', (route) => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { error: 'Fixture network interruption' } })
      : route.continue();
  });
  await page.goto('/deliveries?tab=dash');
  await expect(page.getByRole('heading', { name: 'Transporter Dashboard' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load seller transport requests' })).toBeVisible();
  await expect(page.getByText('No seller transport requests.', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry seller requests' }).click();
  await expect(page.getByText('No seller transport requests.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Transporter Dashboard' })).toBeVisible();
  expect(attempts).toBe(2);
});
