import { expect, test } from '@playwright/test';

test('Marketplace filter controls fit after reopening a short saved search at large text', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test explicitly covers six viewport sizes.');
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `marketplace-filter-reflow-${info.retry}@example.test`, password: 'fixture-only-password',
    ownerName: 'Marketplace filter layout fixture', rabbitryName: 'Marketplace filter layout fixture', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  await page.addInitScript(t => localStorage.setItem('rabbittree_token', t), token);
  await page.goto('/marketplace');
  const search = page.getByPlaceholder('Search breed, color, rabbitry, city...');
  const species = page.getByRole('combobox', { name: 'Species', exact: true });
  const price = page.getByRole('spinbutton', { name: 'Maximum price (listing currency)' });
  const filter = page.getByRole('button', { name: 'Filter', exact: true });
  await search.fill('Holland Lop');
  await species.selectOption('rabbit');
  await expect(species).toHaveValue('rabbit');
  await search.fill('Holland Lop');
  await price.fill('45.25');
  await filter.click();
  await page.getByRole('button', { name: 'Save this search', exact: true }).click();
  await page.getByRole('link', { name: 'Open saved searches' }).click();
  await page.getByRole('link', { name: /Holland Lop.*Rabbits.*45\.25/ }).click();
  await expect(search).toHaveValue('Holland Lop');
  await expect(species).toHaveValue('rabbit');
  await expect(price).toHaveValue('45.25');
  for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const fontSize of ['100%', '200%']) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, fontSize);
      const overflow = await search.evaluate(input => {
        const form = input.closest('form')!;
        const edge = document.documentElement.clientWidth;
        return [form, ...form.querySelectorAll('input,select,button')]
          .filter(e => e.getClientRects().length)
          .filter(e => {
            const box = e.getBoundingClientRect();
            return box.left < -1 || box.right > edge + 1;
          })
          .map(e => e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.textContent?.trim() || e.tagName);
      });
      expect(overflow, `${width}×${height} at ${fontSize}`).toEqual([]);
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await price.fill('50.00');
  await filter.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/maxPrice=50\.00/);
  await expect(search).toHaveValue('Holland Lop');
  await expect(species).toHaveValue('rabbit');
});
