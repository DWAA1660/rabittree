import { expect, test } from '@playwright/test';

test('reviews live litter deletion counts before permitting an irreversible action', async ({ page, request }, info) => {
  const email = `litter-delete-preview-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Deletion fixture', rabbitryName: 'Deletion fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/litters', { headers, data: { bredDate: '2027-07-01', code: 'DELETE-TEST' } });
  expect(created.status()).toBe(201);
  const { litter: { id } } = await created.json();
  const path = `/api/v1/litters/${id}`;
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/litters/${id}`);
  const review = page.getByRole('button', { name: 'Review litter deletion' });
  const dialog = page.getByRole('dialog');
  const confirmDelete = dialog.getByRole('button', { name: 'Permanently delete litter' });
  await review.click();
  await expect(dialog).toContainText('Litter observation entries: 0');
  await expect(dialog).toContainText('They stay on your task list');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(review).toBeFocused();
  expect((await request.get(path, { headers })).status()).toBe(200);

  await review.click();
  await expect(confirmDelete).toBeEnabled();
  expect((await request.post(`${path}/logs`, { headers, data: { title: 'Added after review' } })).status()).toBe(201);
  await confirmDelete.click();
  await expect(dialog.getByRole('alert')).toContainText('affected records changed');
  await expect(confirmDelete).toBeDisabled();
  await dialog.getByRole('button', { name: 'Reload preview' }).click();
  await expect(dialog).toContainText('Litter observation entries: 1');
  await confirmDelete.click();
  await expect(page).toHaveURL(/\/litters$/);
  expect((await request.get(path, { headers })).status()).toBe(404);
});
