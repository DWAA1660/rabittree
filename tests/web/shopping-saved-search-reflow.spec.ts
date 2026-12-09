import { expect, test } from '@playwright/test';

test('saved search labels wrap without changing keyboard reopening or removal', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test explicitly covers six viewport sizes.');
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `shopping-saved-search-reflow-${info.retry}@example.test`, password: 'fixture-only-password',
    ownerName: 'Shopping saved search layout fixture', rabbitryName: 'Shopping saved search layout fixture', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  await page.addInitScript(t => localStorage.setItem('rabbittree_token', t), token);
  const query = 'ResponsiveBuyerFixture'.repeat(8);
  await page.goto('/marketplace');
  await page.getByPlaceholder('Search breed, color, rabbitry, city...').fill(query);
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('button', { name: 'Save this search', exact: true }).click();
  await page.getByRole('link', { name: 'Open saved searches' }).click();
  const link = page.getByRole('link', { name: `“${query}”`, exact: true });
  const remove = page.getByRole('button', { name: `Remove saved search: “${query}”` });
  await expect(link).toBeVisible();
  for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const fontSize of ['100%', '200%']) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, fontSize);
      const fits = await link.evaluate(a => {
        const row = a.closest('li')!.getBoundingClientRect();
        const remove = a.closest('li')!.querySelector('button')!.getBoundingClientRect();
        const text = new Range();
        text.selectNodeContents(a);
        return [...text.getClientRects(), remove].every(r => r.left >= row.left - 1 && r.right <= row.right + 1);
      });
      expect(fits, `${width}×${height} at ${fontSize}`).toBe(true);
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await link.focus();
  await page.keyboard.press('Tab');
  await expect(remove).toBeFocused();
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByPlaceholder('Search breed, color, rabbitry, city...')).toHaveValue(query);
  await page.goBack();
  await expect(link).toBeVisible();
  await link.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(link).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Browse and save a search' })).toBeVisible();
});
