import { expect, test } from '@playwright/test';

test('Community bio editor keeps actions reachable in short and enlarged layouts', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Test covers its own viewport matrix.');
  const email = 'audit-community-bio@example.test';
  const password = 'fixture-only-password';
  expect((await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Fixture owner', rabbitryName: 'Fixture Bio Rabbitry', seedDemo: false },
  })).status()).toBe(201);
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  let writes = 0;
  await page.route('**/api/v1/settings', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    writes += 1;
    return route.abort();
  });
  await page.goto('/community');
  const trigger = page.getByRole('button', { name: 'Edit Bio', exact: true });
  for (const { width, height } of [
    { width: 320, height: 640 }, { width: 390, height: 844 }, { width: 568, height: 320 },
    { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize({ width, height });
    for (const text of ['100%', '200%']) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, text);
      await trigger.click();
      const dialog = page.getByRole('dialog', { name: 'Edit Your Social Bio' });
      const heading = dialog.getByRole('heading', { name: 'Edit Your Social Bio' });
      const save = dialog.getByRole('button', { name: 'Save Bio' });
      await expect(dialog.getByLabel('Rabbitry Bio')).toBeVisible();
      const top = await heading.evaluate((node) => Math.round(node.getBoundingClientRect().top));
      expect.soft(top, `Opening top ${width} × ${height}, ${text}`).toBeGreaterThanOrEqual(0);
      await save.focus();
      const box = await save.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return { bottom: Math.round(rect.bottom), right: Math.round(rect.right) };
      });
      expect.soft(box.bottom, `Focused Save bottom ${width} × ${height}, ${text}`).toBeLessThanOrEqual(height);
      expect.soft(box.right, `Focused Save right ${width} × ${height}, ${text}`).toBeLessThanOrEqual(width);
      if (text === '200%') await page.keyboard.press('Escape');
      else await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  }
  expect(writes).toBe(0);
});
