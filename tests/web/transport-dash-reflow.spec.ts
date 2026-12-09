import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

async function register(request: APIRequestContext, key: string) {
  const email = `transport-layout-${key}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Test owner', rabbitryName: 'Transport Layout Fixture', seedDemo: false },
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

test('buyer can read the full proposed drop-off and reach both decisions', async ({ page, request }, info) => {
  const buyer = await register(request, 'dash-buyer-' + info.project.name);
  const driver = await register(request, 'dash-driver-' + info.project.name);
  const title = 'RidgelineContinentalChampionshipRabbitryCollective'.repeat(2).slice(0, 95);
  const animal = 'NorthwestInternationalLivestockTransportCoordinator'.repeat(2).slice(0, 95);
  const proposedDropoffCity = 'JuniperCreekCountyFairgroundsNorthwestLivestockEntrance'.repeat(2).slice(0, 95);
  const route = await request.post('/api/v1/deliveries/routes', { headers: driver.headers, data: {
    title, routeType: 'rabbit_train', origin: 'Cody Wyoming', destination: 'Powell Wyoming',
    departureDate: '2099-05-01', departureTimeZone: 'America/Denver', isPublic: true, totalSpots: 6,
  } });
  expect(route.status()).toBe(201);
  const routeId = (await route.json()).id;
  const reservation = await request.post(`/api/v1/deliveries/routes/${routeId}/reservations`, {
    headers: buyer.headers, data: { pickupCity: 'Cody Wyoming', stopCity: 'Powell Wyoming', spotsRequested: 1, rabbitSummary: animal },
  });
  expect(reservation.status()).toBe(201);
  const decision = await request.put(`/api/v1/deliveries/reservations/${(await reservation.json()).id}`, {
    headers: driver.headers, data: { action: 'tweak_dropoff', status: 'pending', proposedDropoffCity },
  });
  expect(decision.ok()).toBeTruthy();
  await login(page, buyer);
  await page.goto('/deliveries?tab=dash');
  const panel = page.locator('#buyer-transport-requests');
  await expect(panel.getByText(proposedDropoffCity, { exact: true })).toBeVisible();
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const label of [title + ' (2099-05-01)', '🐇 ' + animal, proposedDropoffCity]) {
      await expectInside(panel.getByText(label, { exact: true }), panel, width);
    }
    for (const name of [/Approve New Drop-Off/, /Decline/]) {
      await expectInside(panel.getByRole('button', { name }), panel, width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});