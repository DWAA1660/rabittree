import { expect, test } from '@playwright/test';

test('litter cards, herd choices and chain templates fail and recover independently', async ({ page, request }, info) => {
  const email = `litters-load-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Litter fixture', rabbitryName: 'Litter load', seedDemo: false },
  });
  expect(account.status()).toBe(201);
  const headers = { Authorization: `Bearer ${(await account.json()).token}` };
  const litter = await request.post('/api/v1/litters', { headers, data: { code: 'LOAD-AUDIT', bredDate: '2027-04-01' } });
  expect(litter.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(email);
  await auth.getByLabel('Password', { exact: true }).fill(password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  await page.route('**/api/v1/rabbits', (route) => route.fulfill({ status: 503, json: { error: 'Parent choices unavailable' } }), { times: 1 });
  await page.route('**/api/v1/breed-chains', (route) => route.fulfill({ status: 503, json: { error: 'Template fixture failure' } }), { times: 1 });
  await page.goto('/litters?new=1');
  await expect(page.getByRole('link', { name: /LOAD-AUDIT/ })).toBeVisible();
  await expect(page.getByText('Could not load parent choices.')).toBeVisible();
  await expect(page.getByText('Could not load breed chain templates.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry parent choices' }).click();
  await expect(page.getByText('Could not load parent choices.')).toHaveCount(0);
  await expect(page.getByText('Could not load breed chain templates.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry breed chain templates' }).click();
  await expect(page.getByText('Could not load breed chain templates.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close breeding form' }).click();

  await page.route('**/api/v1/litters?status=archived', (route) => route.fulfill({ status: 503, json: { error: 'Litter list unavailable' } }), { times: 1 });
  await page.getByRole('button', { name: 'archived', exact: true }).click();
  await expect(page.getByText('Could not load litters.')).toBeVisible();
  await expect(page.getByText('No litters in this view yet.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry litters' }).click();
  await expect(page.getByText('No litters in this view yet.')).toBeVisible();
});
