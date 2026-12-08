import { expect, test } from '@playwright/test';

test('filter overdue cages and preview bulk cleaning before changing dates', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'phone', 'The bulk flow is viewport-independent.');
  const email = 'cage-cleaning@example.test';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Fixture Keeper', rabbitryName: 'Fixture Cages', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await signup.json()).token };
  for (const [code, lastSanitizedAt] of [['Overdue A', '2000-01-01'], ['Overdue B', '2000-02-01'], ['Never Logged', null]] as const) {
    expect((await request.post('/api/v1/barn/cages', { headers, data: { code, lastSanitizedAt, sanitationIntervalDays: 7 } })).status()).toBe(201);
  }
  await page.goto('/auth?mode=login&next=%2Fbarn');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await form.getByRole('button', { name: 'Sign In' }).click();
  await page.getByLabel('Cleaning status').selectOption('overdue');
  await expect(page.getByText('Never Logged', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Select visible cages' }).click();
  await page.getByRole('button', { name: 'Review cleaning (2)' }).click();
  const review = page.getByRole('region', { name: 'Review cages to mark cleaned' });
  await expect(review.getByRole('listitem')).toHaveCount(2);
  const before = await request.get('/api/v1/barn/cages', { headers });
  expect((await before.json()).filter((cage: { lastSanitizedAt: string }) => cage.lastSanitizedAt?.startsWith('2000'))).toHaveLength(2);
  await review.getByRole('button', { name: 'Confirm cleaning' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Recorded cleaning for 2 cages.' })).toBeVisible();
  await expect(page.getByText('No cages match this cleaning status.')).toBeVisible();
  const after = await request.get('/api/v1/barn/cages', { headers });
  expect((await after.json()).find((cage: { code: string }) => cage.code === 'Never Logged').lastSanitizedAt).toBeNull();
});
