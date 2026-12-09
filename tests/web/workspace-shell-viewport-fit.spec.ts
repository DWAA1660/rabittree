import { expect, test } from '@playwright/test';

test('workspace header controls remain hittable and a long More title wraps inside the drawer', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Responsive matrix runs on desktop and touch Chromium');
  const email = `workspace-fit-${info.project.name}@example.test`;
  const password = 'workspace-fit-fixture-only';
  const name = 'A'.repeat(100);
  const registered = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Geometry fixture', rabbitryName: name, seedDemo: false,
  } });
  expect(registered.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const sizes = [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes.filter(([w]) => info.project.name === 'desktop' || w < 400)) {
    await page.setViewportSize({ width, height });
    const header = page.locator('.workspace-header');
    const settings = header.getByRole('link', { name: 'Workspace settings', exact: true });
    await expect(settings).toBeVisible();
    const allFit = await header.locator('.workspace-utilities').evaluate(utilities =>
      [...utilities.querySelectorAll('button, a')].every(element => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth &&
          element.contains(document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2));
      }));
    expect(allFit, `all workspace header hit targets at ${width}px`).toBe(true);
    if (width === 320) {
      await expect(header.getByRole('link', { name: 'RabbitTree', exact: true })).toBeVisible();
      await settings.click();
      await expect(page).toHaveURL(/\/settings$/);
      await page.goBack();
      await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
    }

    if (width < 1024) {
      const more = page.getByRole('button', { name: 'More', exact: true });
      await more.click();
      const dialog = page.getByRole('dialog', { name, exact: true });
      const title = dialog.getByRole('heading', { name, exact: true });
      const close = dialog.getByRole('button', { name: 'Close menu', exact: true });
      await expect(title).toBeVisible();
      await expect(close).toBeVisible();
      const drawerFits = await dialog.evaluate(element => {
        const drawerBounds = element.getBoundingClientRect();
        const heading = element.querySelector('h2')!;
        const closeButton = element.querySelector('button[aria-label="Close menu"]')!;
        const range = document.createRange();
        range.selectNodeContents(heading);
        const text = range.getBoundingClientRect();
        const closeBounds = closeButton.getBoundingClientRect();
        return element.scrollWidth <= element.clientWidth + 1 &&
          text.left >= drawerBounds.left - 1 && text.right <= drawerBounds.right + 1 &&
          closeBounds.left >= drawerBounds.left && closeBounds.right <= drawerBounds.right;
      });
      expect(drawerFits, `wrapped title and close button at ${width}px`).toBe(true);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(more).toBeFocused();
    }
  }
});
