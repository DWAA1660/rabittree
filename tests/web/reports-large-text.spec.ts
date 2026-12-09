import { expect, test } from '@playwright/test';

const viewports = [[320, 640], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]];

test('Report summary names, values, and captions reflow at 200% text size', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Explicit viewport matrix covers narrow through desktop.');
  const registration = await request.post('/api/v1/auth/register', {
    data: { email: `reports-large-text-${info.project.name}@example.test`, password: 'fixture-only-password',
      ownerName: 'Fixture owner', rabbitryName: 'Large text report fixture', seedDemo: true },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/reports');
  const titles = ['Total Litters', 'Total Kits Born', 'Meat Harvested', 'Avg Dress-Out %'];
  await expect(page.getByRole('heading', { name: 'Production Reports' })).toBeVisible();
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const size of ['100%', '200%']) {
      await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
      for (const title of titles) {
        const label = page.getByText(title, { exact: true });
        await expect(label).toBeVisible();
        const card = await label.evaluate(node => {
          const parent = node.parentElement!;
          return [...parent.children].map(child => {
            const range = document.createRange();
            range.selectNodeContents(child);
            const rect = child.getBoundingClientRect();
            return [...range.getClientRects()].every(line => line.left >= rect.left - 1 && line.right <= rect.right + 1);
          });
        });
        expect(card, `${title} at ${width}×${height}, ${size} text`).toEqual([true, true, true]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
