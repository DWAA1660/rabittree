import { randomUUID } from 'node:crypto';
import { expect, test, type Page, type APIRequestContext, type Locator } from '@playwright/test';

const sizes = [[320, 250], [320, 568], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]];
async function createFixture(page: Page, request: APIRequestContext, label: string) {
  const id = randomUUID();
  const registration = await request.post('/api/v1/auth/register', {
    data: { email: label.replaceAll(' ', '-') + '-' + id + '@example.test', password: 'fixture-only-password',
      ownerName: 'Responsive fixture', rabbitryName: label + ' ' + id, seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  return { Authorization: 'Bearer ' + token };
}

async function assertTextFits(text: Locator, boundary: Locator, edge: number, description: string) {
  const area = await boundary.boundingBox();
  expect(area).not.toBeNull();
  const lines = await text.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return Array.from(range.getClientRects(), line => ({ left: line.left, right: line.right }));
  });
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(line.left, description).toBeGreaterThanOrEqual(area!.x - 1);
    expect(line.right, description).toBeLessThanOrEqual(Math.min(area!.x + area!.width, edge) + 1);
  }
}

test('long adjustment reasons stay in their inventory card without clipping controls', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Full matrix and small-phone Chromium.');
  const headers = await createFixture(page, request, 'inventory reflow');
  const initial = await request.post('/api/v1/barn/inventory', { headers, data: {
    name: 'Fixture Hay', unit: 'bales', quantity: 2, reorderLevel: 1, category: 'hay',
  } });
  expect(initial.status()).toBe(201);
  const { id } = await initial.json();
  const reason = 'SupplierAdjustmentConfirmationCodeNorthwestFacility';
  const adjustment = await request.put('/api/v1/barn/inventory/' + id, { headers, data: { delta: 1, adjustmentReason: reason } });
  expect(adjustment.ok()).toBe(true);
  await page.goto('/barn');
  await page.getByRole('button', { name: /Feed & Supply Inventory/ }).click();
  const card = page.getByRole('article', { name: 'Fixture Hay' });
  await card.getByText('Recent adjustment history', { exact: true }).click();
  const label = card.getByText('+1 bales · ' + reason, { exact: true });
  const edit = card.getByRole('button', { name: 'Edit item' });
  await expect(label).toBeVisible();
  await expect(card.locator('time')).toHaveAttribute('datetime', /^\d{4}-/);
  for (const scale of [100, 200]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, scale);
    for (const [w, h] of sizes.filter(([width]) => info.project.name === 'desktop' || width <= 390)) {
      await page.setViewportSize({ width: w, height: h });
      const area = await card.boundingBox();
      const action = await edit.boundingBox();
      expect(area!.x + area!.width, w + '×' + h + ' at ' + scale + '%').toBeLessThanOrEqual(w + 1);
      expect(action!.x + action!.width).toBeLessThanOrEqual(w);
      await assertTextFits(label, card, w, w + '×' + h + ' at ' + scale + '%');
    }
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '100%'; });
  await edit.click();
  await expect(page.getByRole('heading', { name: 'Edit Supply Item' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(label).toBeVisible();
});
