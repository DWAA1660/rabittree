import { expect, test } from '@playwright/test';

test('Settings downloads a backup and CSV in the browser and reports an export failure', async ({ page, request }, info) => {
  const email = `file-export-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Export Fixture', rabbitryName: 'Export Fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto('/settings');
  for (const [button, filename] of [['Records-Only JSON', /^rabbittree-records-.*\.json$/], ['Finances CSV', /^rabbittree-finances\.csv$/]] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: button }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(filename);
    expect(await download.failure()).toBeNull();
    await expect(page.getByRole('status').filter({ hasText: /^Download started:/ })).toBeVisible();
  }
  await page.route('**/export/json?media=true', (route) => route.fulfill({
    status: 413, json: { error: 'Synthetic size limit. Try a records-only export.' },
  }));
  await page.getByRole('button', { name: 'Portable Backup With Photos' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Try a records-only export.' })).toBeVisible();
});
