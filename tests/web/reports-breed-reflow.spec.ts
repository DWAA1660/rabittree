import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

async function account(request: APIRequestContext, key: string) {
  const email = `${key}@example.test`;
  const password = 'fixture-only-password';
  const reg = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Test owner', rabbitryName: 'Layout Fixture', seedDemo: false },
  });
  expect(reg.status()).toBe(201);
  return { email, password, headers: { Authorization: `Bearer ${(await reg.json()).token}` } };
}
async function login(page: Page, user: { email: string; password: string }) {
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(user.email);
  await form.getByLabel('Password', { exact: true }).fill(user.password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
}
async function textFits(locator: Locator, width: number) {
  await expect(locator).toBeVisible();
  const info = await locator.evaluate((e) => {
    const range = document.createRange();
    range.selectNodeContents(e);
    const box = e.getBoundingClientRect();
    return { left: box.left, right: box.right, lines: Array.from(range.getClientRects(), r => [r.left, r.right]) };
  });
  expect(info.right).toBeLessThanOrEqual(width + 1);
  expect(info.lines.length).toBeGreaterThan(0);
  for (const [left, right] of info.lines) {
    expect(left).toBeGreaterThanOrEqual(info.left - 1);
    expect(right).toBeLessThanOrEqual(info.right + 1);
  }
}
const sizes = [[320, 568], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]];

test('long imported breed and active count stay on screen', async ({ page, request }, info) => {
  const user = await account(request, 'report-reflow-' + info.project.name);
  const breed = 'RidgelineContinentalChampionshipRabbitryCollective'.repeat(2).slice(0, 77);
  const created = await request.post('/api/v1/rabbits', {
    headers: user.headers, data: { name: 'Fixture Doe', breed, sex: 'doe' },
  });
  expect(created.status()).toBe(201);
  await login(page, user);
  await page.goto('/reports');
  const label = page.getByText(breed, { exact: true });
  await expect(label).toBeVisible();
  const card = label.locator('../..');
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await textFits(label, width);
    await textFits(card.getByText('1', { exact: true }), width);
    await textFits(page.getByText('0 processed (0 weighed)', { exact: true }), width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});