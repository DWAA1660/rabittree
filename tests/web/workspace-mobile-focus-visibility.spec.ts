import { expect, test, type Locator, type Page } from '@playwright/test';

async function expectClearOfNavigation(page: Page, control: Locator) {
  await expect(control).toBeFocused();
  await expect.poll(async () => {
    const [clear, hit] = await control.evaluate(node => {
      const r = node.getBoundingClientRect();
      const nav = document.querySelector('[aria-label="Quick navigation"]')!.getBoundingClientRect();
      const header = document.querySelector('.workspace-header')!.getBoundingClientRect();
      const center = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return [r.top >= header.bottom - 1 && r.bottom <= nav.top + 1, node.contains(center)];
    });
    return clear && hit;
  }).toBe(true);
}

test('keyboard focus remains above Quick navigation on short and enlarged workspace pages', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Exercise desktop and mobile browser engines at explicit widths.');
  const reg = await request.post('/api/v1/auth/register', {
    data: { email: `mobile-focus-${info.project.name}@example.test`, password: 'fixture-only-password',
      ownerName: 'Fixture owner', rabbitryName: 'Workspace focus fixture', seedDemo: false },
  });
  expect(reg.status()).toBe(201);
  const { token } = await reg.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);

  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/reports');
  const preset = page.getByRole('button', { name: 'This year', exact: true });
  await preset.focus();
  await page.keyboard.press('Tab');
  await expectClearOfNavigation(page, page.getByLabel('Start date', { exact: true }));
  await page.keyboard.press('Shift+Tab');
  await expectClearOfNavigation(page, preset);

  await page.setViewportSize({ width: 390, height: 360 });
  await page.goto('/finances');
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const filters = page.getByRole('region', { name: 'Filter ledger' });
  const search = filters.getByRole('searchbox', { name: 'Search ledger' });
  await filters.getByRole('button', { name: 'Clear filters' }).focus();
  await page.keyboard.press('Tab');
  await expectClearOfNavigation(page, search);
  await page.keyboard.press('Tab');
  await expectClearOfNavigation(page, filters.getByRole('combobox').first());
});
