import { expect, test } from '@playwright/test';

test('a failed private show entry request is not presented as an empty list', async ({ page, request }, info) => {
  const email = `show-entries-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Show entrant', rabbitryName: 'Fixture Show Entries', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  await page.route('**/api/v1/shows/entries', (route) =>
    route.fulfill({ status: 503, json: { error: 'Fixture show entries unavailable' } }), { times: 1 });
  await page.goto('/shows');
  await page.getByRole('button', { name: /My Show Entries/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load show entries' })).toBeVisible();
  await expect(page.getByText('No show entries yet.', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry show entries' }).click();
  await expect(page.getByText('No show entries yet.', { exact: true })).toBeVisible();
});
