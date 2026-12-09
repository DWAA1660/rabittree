import { expect, test, type Locator } from '@playwright/test';

const viewports = [[320, 640], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]];

async function textFits(locator: Locator) {
  return locator.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].every(line => line.left >= rect.left - 1 && line.right <= rect.right + 1);
  });
}

test('Calendar feed text and actions fit at narrow widths and large text sizes', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Explicit viewport matrix covers narrow through desktop.');
  const registration = await request.post('/api/v1/auth/register', {
    data: { email: `calendar-feed-reflow-${info.project.name}@example.test`, password: 'fixture-only-password',
      ownerName: 'Fixture owner', rabbitryName: 'Calendar feed reflow fixture', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/tasks');
  const card = page.getByRole('region', { name: 'Calendar feed' });
  const heading = card.getByRole('heading', { name: /External Calendar Sync/ });
  const copy = card.getByText(/Subscribe by URL/);
  const replace = card.getByRole('button', { name: 'Replace calendar link' });
  await expect(heading).toBeVisible();
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const size of ['100%', '200%']) {
      await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
      expect(await textFits(heading), `heading at ${width}×${height}, ${size} text`).toBe(true);
      expect(await textFits(copy), `privacy copy at ${width}×${height}, ${size} text`).toBe(true);
      const [cardBox, replaceBox] = await Promise.all([card.boundingBox(), replace.boundingBox()]);
      expect(replaceBox!.x + replaceBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);
    }
  }
  await card.getByRole('button', { name: 'Show calendar URL' }).click();
  await expect(card.getByRole('textbox', { name: 'Current calendar URL' })).toBeVisible();
  await replace.click();
  const dialog = page.getByRole('dialog', { name: 'Replace your calendar link?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep existing link' }).click();
  await expect(dialog).toBeHidden();
  await expect(replace).toBeFocused();
});
