import { expect, test } from '@playwright/test';

test('Ledger entry and filter cards keep controls within the viewport at large text sizes', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Explicit matrix covers small phones through desktop.');
  const reg = await request.post('/api/v1/auth/register', {
    data: { email: `ledger-large-text-${info.project.name}@example.test`, password: 'fixture-only-password',
      ownerName: 'Fixture owner', rabbitryName: 'Large text finance fixture', seedDemo: false },
  });
  expect(reg.status()).toBe(201);
  const { token } = await reg.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/finances');
  const entry = page.getByRole('form', { name: 'Ledger entry' });
  const filters = page.getByRole('region', { name: 'Filter ledger' });
  await expect(entry).toBeVisible();
  for (const [width, height] of [[320, 640], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const size of ['100%', '200%']) {
      await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
      const [entryBox, filterBox] = await Promise.all([entry.boundingBox(), filters.boundingBox()]);
      for (const box of [entryBox!, filterBox!]) {
        expect(box.x, `left edge at ${width}×${height}, ${size}`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `right edge at ${width}×${height}, ${size}`).toBeLessThanOrEqual(width);
      }
      for (const panel of [entry, filters]) {
        const offside = await panel.evaluate(node => {
          const box = node.getBoundingClientRect();
          return [...node.querySelectorAll('input, button, select')].filter(control => {
            const rect = control.getBoundingClientRect();
            return rect.left < box.left - 1 || rect.right > box.right + 1;
          }).map(control => control.getAttribute('aria-label') || control.textContent || control.tagName);
        });
        expect(offside, `contained controls at ${width}×${height}, ${size}`).toEqual([]);
      }
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  const field = filters.getByRole('searchbox');
  await field.fill('synthetic ledger search');
  await filters.getByRole('button', { name: 'Clear filters' }).click();
  await expect(field).toHaveValue('');
});
