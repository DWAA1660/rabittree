import { expect, test } from '@playwright/test';

test('retains dirty Settings on cancelled navigation and clears the guard on discard or save', async ({ page, request }, info) => {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `unsaved-settings-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Settings fixture', rabbitryName: 'Settings fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto('/');
  const overviewHeading = page.getByRole('heading', { name: 'Rabbitry overview' });
  await expect(overviewHeading).toBeVisible();
  const settings = page.getByRole('link', { name: 'Workspace settings', exact: true });
  const overview = page.getByRole('link', { name: 'Overview', exact: true }).first();
  const name = page.getByLabel('Rabbitry / Caviary Name', { exact: true });
  const warning = page.getByRole('dialog', { name: 'Leave Settings without saving?' });
  await settings.click();
  await name.fill('Do not discard');
  await expect(page.getByRole('status').filter({ hasText: 'You have unsaved profile settings.' })).toBeVisible();
  await overview.click();
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: 'Stay in Settings' }).click();
  await expect(name).toHaveValue('Do not discard');
  await expect(page).toHaveURL(/\/settings$/);
  await overview.click();
  await warning.getByRole('button', { name: 'Discard edits and leave' }).click();
  await expect(overviewHeading).toBeVisible();
  await expect(overviewHeading).toBeFocused();
  await expect(page).toHaveTitle('Rabbitry overview | RabbitTree');

  await settings.click();
  await expect(name).toHaveValue('Settings fixture');
  await name.fill('Discard inside the page');
  await page.getByRole('button', { name: 'Discard edits', exact: true }).click();
  await expect(name).toHaveValue('Settings fixture');
  await page.evaluate(() => history.back());
  await expect(overviewHeading).toBeVisible();
  await expect(warning).toHaveCount(0);

  await settings.click();
  await name.fill('Saved synthetic name');
  await page.evaluate(() => history.back());
  await expect(warning).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(warning).not.toBeVisible();
  await expect(name).toHaveValue('Saved synthetic name');
  await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved!', exact: true })).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(overviewHeading).toBeVisible();
  await expect(warning).toHaveCount(0);
});
