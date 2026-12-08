import { expect, test } from '@playwright/test';

test('supply taps show a dated adjustment and can be undone', async ({ page, request }, info) => {
  const email = `inventory-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Inventory Fixture', rabbitryName: 'Inventory Rabbitry', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const seeded = await request.post('/api/v1/barn/inventory', {
    headers: { Authorization: `Bearer ${token}` }, data: { name: 'Pellet bags', quantity: 4, unit: 'bags' },
  });
  expect(seeded.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/barn');
  await page.getByRole('button', { name: /Feed & Supply Inventory/ }).click();
  const item = page.getByRole('article', { name: 'Pellet bags' });
  await item.getByRole('button', { name: 'Use 1', exact: true }).click();
  await expect(item.getByText('3 bags', { exact: true })).toBeVisible();
  await item.getByText('Recent adjustment history', { exact: true }).click();
  await expect(item.getByText('-1 bags · Used supplies', { exact: true })).toBeVisible();
  await expect(item.locator('time')).toHaveAttribute('datetime', /^\d{4}-/);
  await item.getByRole('button', { name: 'Undo last adjustment' }).click();
  await expect(item.getByText('4 bags', { exact: true })).toBeVisible();
  await expect(item.getByText('+1 bags · Undo: Used supplies', { exact: true })).toBeVisible();
  await expect(item.getByRole('button', { name: 'Undo last adjustment' })).toHaveCount(0);
});
