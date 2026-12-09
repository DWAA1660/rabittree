import { expect, test } from '@playwright/test';

test('long Breed Chain labels stay inside their cards and Edit/Delete remain reachable', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test covers its own viewport and text-size matrix.');
  const signup = await request.post('/api/v1/auth/register', { data: {
    email: 'breed-chain-card-reflow@example.test', password: 'fixture-only-password',
    ownerName: 'Template fixture', rabbitryName: 'Template fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const name = 'Fixture' + 'W'.repeat(72);
  const description = 'Description' + 'M'.repeat(100);
  const title = 'Step' + 'W'.repeat(100);
  const template = await request.post('/api/v1/breed-chains', {
    headers: { Authorization: 'Bearer ' + token },
    data: { name, description, isDefault: true, steps: [{ title, dayOffset: 13, category: 'breeding' }] },
  });
  expect(template.status()).toBe(201);
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  const writes: string[] = [];
  page.on('request', req => {
    if (req.url().includes('/api/v1/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method());
  });
  await page.goto('/tasks');
  await page.getByRole('button', { name: /Breed Chain Templates/ }).click();
  const heading = page.getByRole('heading', { name, exact: true });
  await expect(heading).toBeVisible();
  const card = heading.locator('../../..');
  const edit = card.getByRole('button', { name: 'Edit chain' });
  const remove = card.getByRole('button', { name: 'Delete chain' });
  for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const textSize of [100, 200]) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size + '%'; }, textSize);
      await card.scrollIntoViewIfNeeded();
      const metrics = await card.evaluate(element => {
        const box = element.getBoundingClientRect();
        const content = [...element.querySelectorAll('h3, p, span, button')].map((child) => {
          if (child instanceof HTMLButtonElement) return child.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(child);
          return range.getBoundingClientRect();
        });
        return {left: box.left, right: box.right, leftmost: Math.min(...content.map(rect => rect.left)), rightmost: Math.max(...content.map(rect => rect.right))};
      });
      expect(metrics.left).toBeGreaterThanOrEqual(-1);
      expect(metrics.right).toBeLessThanOrEqual(width + 1);
      expect(metrics.leftmost).toBeGreaterThanOrEqual(metrics.left - 1);
      expect(metrics.rightmost).toBeLessThanOrEqual(metrics.right + 1);
      await expect(card.getByText('Day +13')).toBeVisible();
      await edit.focus();
      await page.keyboard.press('Tab');
      await expect(remove).toBeFocused();
      await expect(remove).toBeInViewport();
    }
  }
  expect(writes).toEqual([]);
});
