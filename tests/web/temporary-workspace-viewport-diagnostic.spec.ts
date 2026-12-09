import { expect, test } from '@playwright/test';

test('DIAGNOSTIC only: workspace header and More drawer geometry', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Matrix runs only on desktop and mobile Chromium');
  const email = `shell-geometry-${info.project.name}@example.test`;
  const password = 'shell-geometry-fixture-only';
  const rabbitryName = 'A'.repeat(100);
  const register = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Geometry fixture', rabbitryName, seedDemo: false,
  } });
  expect(register.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const widths = info.project.name === 'desktop' ? [320, 390, 768, 1024, 1440] : [320, 390];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 720 });
    const header = await page.evaluate(() => {
      const brand = document.querySelector('.workspace-mobile-brand .workspace-brand')!;
      const avatar = document.querySelector('.workspace-header-avatar')!;
      const header = document.querySelector('.workspace-header-inner')!;
      const utilities = document.querySelector('.workspace-utilities')!;
      const rect = (element: Element) => {
        const { left, right, width } = element.getBoundingClientRect();
        return Object.fromEntries(Object.entries({ left, right, width }).map(([key, value]) => [key, Math.round(value * 10) / 10]));
      };
      const right = avatar.getBoundingClientRect().right;
      const middleY = avatar.getBoundingClientRect().top + 12;
      return { viewport: window.innerWidth, client: document.documentElement.clientWidth, header: rect(header),
        brand: rect(brand), utilities: rect(utilities), settings: rect(avatar),
        outsideViewport: Math.round(Math.max(0, right - window.innerWidth) * 10) / 10,
        visibleCenter: avatar.contains(document.elementFromPoint((avatar.getBoundingClientRect().left + right) / 2, middleY)),
      };
    });
    let drawer = null;
    if (width < 1024) {
      await page.getByRole('button', { name: 'More', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: rabbitryName, exact: true });
      await expect(dialog).toBeVisible();
      drawer = await dialog.evaluate(element => {
        const title = element.querySelector('h2')!;
        const close = element.querySelector('button[aria-label="Close menu"]')!;
        const round = (n: number) => Math.round(n * 10) / 10;
        return { titleWidth: round(title.getBoundingClientRect().width),
          closeLeft: round(close.getBoundingClientRect().left), closeRight: round(close.getBoundingClientRect().right),
          dialogRight: round(element.getBoundingClientRect().right), dialogScrollWidth: element.scrollWidth,
          closeWhollyOutsideDialog: close.getBoundingClientRect().left >= element.getBoundingClientRect().right };
      });
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    }
    console.log('WORKSPACE_GEOMETRY ' + JSON.stringify({ project: info.project.name, width, header, drawer }));
  }
});
