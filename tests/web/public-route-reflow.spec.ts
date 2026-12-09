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

test('public route title and full stop handoff stay visible across viewports', async ({ page, request }, info) => {
  const user = await account(request, 'route-reflow-' + info.project.name);
  const title = 'RidgelineContinentalChampionshipRabbitryCollective'.repeat(2).slice(0, 95);
  const meetingSpot = 'JuniperCreekCountyFairgroundsNorthwestLivestockEntrance'.repeat(2).slice(0, 95);
  const notes = 'Driver notes: ' + meetingSpot;
  const created = await request.post('/api/v1/deliveries/routes', { headers: user.headers, data: {
    title, notes, routeType: 'rabbit_train', origin: 'Cody Wyoming', destination: 'Powell Wyoming',
    departureDate: '2099-05-01', departureTimeZone: 'America/Denver', isPublic: true, totalSpots: 6,
    stops: [{ city: 'Meeteetse Wyoming', eta: '2099-05-01T08:30', meetingSpot, timeZone: 'America/Denver' }],
  } });
  expect(created.status()).toBe(201);
  await login(page, user);
  await page.goto('/routes/' + (await created.json()).id);
  const heading = page.getByRole('heading', { name: title, exact: true });
  const handoff = page.getByText('Handoff: ' + meetingSpot, { exact: true });
  const filter = page.getByRole('combobox', { name: 'Your pickup from driver' });
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await textFits(heading, width);
    await textFits(page.getByText(notes, { exact: true }), width);
    await textFits(handoff, width);
    await expect(filter).toBeVisible();
    expect((await filter.boundingBox())!.x + (await filter.boundingBox())!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole('button', { name: /Meeteetse Wyoming/ }).click();
  await expect(filter.locator('option:checked')).toContainText('Meeteetse Wyoming');
});