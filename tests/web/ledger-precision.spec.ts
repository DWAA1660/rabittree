import { expect, test } from '@playwright/test';

test('ledger rejects half-cents and saves a large decimal without rounding', async ({ page, request }, info) => {
  const email = `ledger-precision-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registered = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Ledger owner', rabbitryName: 'Test Ledger', seedDemo: false },
  });
  expect(registered.status()).toBe(201);
  const { token } = await registered.json();
  const headers = { Authorization: `Bearer ${token}` };
  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(email);
  await auth.getByLabel('Password', { exact: true }).fill(password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  await page.goto('/finances');
  const form = page.getByRole('form', { name: 'Ledger entry' });
  const amount = form.getByLabel(/Amount/);
  await expect(amount).toHaveAccessibleDescription('Use up to 2 decimal places, without thousands separators.');
  await form.getByPlaceholder(/Description/).fill('Large exact ledger entry');
  await amount.fill('0.005');
  await form.getByRole('button', { name: 'Save Entry' }).click();
  await expect(form.getByRole('alert')).toContainText('at most two decimal places');
  await expect(amount).toHaveValue('0.005');
  const before = await request.get('/api/v1/finances/transactions', { headers });
  expect(await before.json()).toHaveLength(0);

  await amount.fill('12345678901.29');
  await form.getByRole('button', { name: 'Save Entry' }).click();
  await expect(page.getByText('Large exact ledger entry', { exact: true })).toBeVisible();
  const after = await request.get('/api/v1/finances/transactions', { headers });
  expect(await after.json()).toMatchObject([{ amountCents: 1234567890129 }]);
  await page.getByRole('button', { name: 'Edit transaction' }).click();
  await expect(amount).toHaveValue('12345678901.29');
});
