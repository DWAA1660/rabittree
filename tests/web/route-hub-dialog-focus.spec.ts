import { expect, test } from '@playwright/test';

test('Route Hub traps app focus, closes with Escape and restores its trigger at narrow sizes', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This fixture sets six explicit viewport sizes in a single account.');
  test.setTimeout(60_000);
  const email = 'route-hub-focus@example.test';
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Hub tester', rabbitryName: 'Hub Fixture Rabbitry', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const headers = { Authorization: `Bearer ${token}` };
  const titles = ['Short route', 'LongestRouteNameWithoutSpaces'.repeat(4).slice(0, 99)];
  const routes = [];
  for (const title of titles) {
    const route = await request.post('/api/v1/deliveries/routes', { headers, data: {
      title, origin: 'Alpha', destination: 'Beta', routeType: 'rabbit_train', departureDate: '2099-09-01', isPublic: true,
    } });
    expect(route.status()).toBe(201);
    routes.push({ title, id: (await route.json()).id as string });
  }
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/deliveries?tab=routes');

  const writes: string[] = [];
  page.on('request', (req) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()) && /\/api\/v1\/deliveries\//.test(req.url())) writes.push(req.url());
  });
  for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 },
    { width: 1024, height: 768 }, { width: 1440, height: 900 }, { width: 568, height: 320 }]) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      const trigger = page.locator(`button[data-route-hub-return="${route.id}"]`);
      await trigger.press('Enter');
      const dialog = page.getByRole('dialog', { name: `Route Hub: ${route.title}` });
      const close = dialog.getByRole('button', { name: 'Close Route Hub' });
      await expect(close).toBeFocused();
      const bounds = await close.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);

      for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        expect(await page.evaluate(() => document.activeElement === document.body ||
          Boolean(document.activeElement?.closest('dialog[open]')))).toBe(true);
      }
      await dialog.getByRole('button', { name: /Announcements/ }).press('Enter');
      await close.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  }
  expect(writes).toEqual([]);
});
