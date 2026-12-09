import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

async function register(request: APIRequestContext, key: string) {
  const email = `transport-layout-${key}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Test owner', rabbitryName: `Layout ${key}`, seedDemo: false },
  });
  expect(response.status()).toBe(201);
  return { email, password, headers: { Authorization: `Bearer ${(await response.json()).token}` } };
}
async function login(page: Page, user: { email: string; password: string }) {
  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(user.email);
  await auth.getByLabel('Password', { exact: true }).fill(user.password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
}
async function expectInside(locator: Locator, container: Locator, width: number) {
  await expect(locator).toBeVisible();
  const bounds = await container.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  const edges = await locator.evaluate((e) => {
    const range = document.createRange();
    range.selectNodeContents(e);
    return Array.from(range.getClientRects(), rect => [rect.left, rect.right]);
  });
  for (const [left, right] of [[box!.x, box!.x + box!.width], ...edges]) {
    expect(left).toBeGreaterThanOrEqual(bounds!.x - 1);
    expect(right).toBeLessThanOrEqual(bounds!.x + bounds!.width + 1);
  }
}
const sizes = [[320, 568], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]];

test('long incoming handoff details and edit action remain in view', async ({ page, request }, info) => {
  const user = await register(request, 'handoff-' + info.project.name);
  const rabbitName = 'RidgelineContinentalChampionshipRabbitryCollective'.repeat(2).slice(0, 95);
  const contactName = 'NorthwestInternationalLivestockTransportCoordinator'.repeat(2).slice(0, 95);
  const location = 'JuniperCreekCountyFairgroundsNorthwestLivestockEntrance'.repeat(2).slice(0, 95);
  const notes = 'Gate reference: ' + location;
  const rabbit = await request.post('/api/v1/rabbits', { headers: user.headers, data: {
    name: rabbitName, breed: 'Rex', sex: 'doe',
  } });
  expect(rabbit.status()).toBe(201);
  const handoff = await request.post('/api/v1/deliveries/pickups', { headers: user.headers, data: {
    pickupType: 'incoming_pickup', contactName, scheduledDate: '2099-05-01', location, rabbitId: (await rabbit.json()).id, notes,
  } });
  expect(handoff.status()).toBe(201);
  await login(page, user);
  await page.goto('/deliveries?tab=pickups');
  const card = page.locator('.transport-handoff').filter({ hasText: notes });
  await expect(card).toBeVisible();
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const label of [rabbitName, 'Seller or driver: ' + contactName, 'Your pickup address · ' + location, notes, 'scheduled']) {
      await expectInside(card.getByText(label, { exact: true }), card, width);
    }
    await expectInside(card.getByRole('button', { name: 'Review handoff removal' }), card, width);
    await expectInside(card.getByRole('button', { name: 'Edit handoff' }), card, width);
    await expectInside(card.getByRole('button', { name: 'Complete & record purchase' }), card, width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await card.getByRole('button', { name: 'Review handoff removal' }).click();
  const review = page.getByRole('dialog', { name: 'Review handoff removal' });
  await expect(review.getByRole('button', { name: 'Record cancellation' })).toBeVisible();
  await review.getByRole('button', { name: 'Keep handoff' }).click();
  await expect(review).not.toBeVisible();
  await expect(card.getByText('scheduled', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Edit handoff' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});