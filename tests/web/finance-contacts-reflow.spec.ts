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

test('long saved contact details do not hide edit or delete', async ({ page, request }, info) => {
  const user = await account(request, 'contacts-reflow-' + info.project.name);
  const name = 'RidgelineContinentalChampionshipRabbitryCollective'.repeat(2).slice(0, 95);
  const organization = 'NorthwestContinentalChampionshipRabbitryOrganization'.repeat(2).slice(0, 95);
  const email = 'northwesternlivestockregistrationcoordinatorforwintershows@example.test';
  const notes = email.repeat(2);
  const created = await request.post('/api/v1/contacts', { headers: user.headers, data: {
    name, rabbitryName: organization, email, notes, contactType: 'buyer',
  } });
  expect(created.status()).toBe(201);
  await login(page, user);
  await page.goto('/finances');
  await page.getByRole('button', { name: /Contacts & Waitlist/ }).click();
  const article = page.getByRole('article', { name, exact: true });
  const form = page.getByRole('form', { name: 'Contact details' });
  await page.getByRole('searchbox', { name: 'Search contacts' }).fill(organization.slice(0, 25));
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const field of [name, organization, email, notes]) {
      await textFits(article.getByText(field, { exact: true }), width);
    }
    for (const control of [form, article.getByRole('button', { name: 'Edit contact' }), article.getByRole('button', { name: 'Delete contact' })]) {
      const bounds = await control.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await article.getByRole('button', { name: 'Edit contact' }).click();
  await expect(form.getByPlaceholder('Contact Name *')).toHaveValue(name);
  await expect(form.getByPlaceholder('Rabbitry / Business')).toHaveValue(organization);
});