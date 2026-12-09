import { expect, test } from '@playwright/test';

test('workspace navigation focuses and titles the destination without stealing focus during editing', async ({ page, request }, info) => {
  const email = `workspace-focus-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Focus fixture', rabbitryName: 'Focus rabbitry', seedDemo: false },
  });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  await page.addInitScript((fixture) => localStorage.setItem('rabbittree_token', fixture), token);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  const settings = page.getByRole('link', { name: 'Workspace settings', exact: true });
  await settings.focus();
  await page.keyboard.press('Enter');
  const settingHeading = page.getByRole('heading', { name: 'Workspace Settings', exact: true });
  await expect(settingHeading).toBeFocused();
  await expect(page).toHaveTitle('Workspace Settings | RabbitTree');
  const field = page.getByRole('textbox', { name: 'Rabbitry / Caviary Name', exact: true });
  const originalName = await field.inputValue();
  await field.fill('Edited focus fixture');
  await expect(field).toBeFocused();
  await expect(page).toHaveTitle('Workspace Settings | RabbitTree');
  await field.fill(originalName);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeFocused();
  await expect(page).toHaveTitle('Rabbitry overview | RabbitTree');
});
