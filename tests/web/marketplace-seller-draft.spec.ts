import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  const email = `audit-seller-listing-${key}@example.test`;
  const password = 'fixture-only-password';
  const created = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Community fixture', rabbitryName: 'Community test rabbitry', seedDemo: false },
  });
  expect(created.status()).toBe(201);
  const { token } = await created.json();
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  return { Authorization: `Bearer ${token}` };
}

test('recovers a seller draft and retries only the failed file', async ({ page, request }, info) => {
  const headers = await login(page, request, info.project.name);
  const animal = await request.post('/api/v1/rabbits', {
    headers, data: { name: `Seller draft fixture ${info.project.name}`, breed: 'Rex', sex: 'doe' },
  });
  expect(animal.status()).toBe(201);
  const { id } = await animal.json();
  const uploaded: Array<{ id: string; photoUrl: string }> = [];
  const attempts: Record<string, number> = {};
  await page.route(`**/api/v1/rabbits/${id}/photos`, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: uploaded });
    const payload = route.request().postData() || '';
    const name = payload.match(/filename="([^"]+)"/)?.[1] || 'unknown.png';
    const count = (attempts[name] || 0) + 1;
    attempts[name] = count;
    if (name !== 'first.png' && count === 1) return route.fulfill({ status: 503, json: { error: 'Fixture failure' } });
    const photo = { id: name, photoUrl: `/uploads/seller-fixture-${name}` };
    uploaded.push(photo);
    return route.fulfill({ status: 201, json: photo });
  });
  const file = (name: string) => ({ name, mimeType: 'image/png', buffer: Buffer.from('synthetic bytes intercepted by fixture') });
  await page.goto('/marketplace');
  await page.getByRole('button', { name: 'List an animal' }).click();
  const herd = page.getByLabel('Select Rabbit from Your Herd');
  await herd.selectOption(id);
  await page.getByPlaceholder('e.g. 125').fill('79.50');
  await page.getByPlaceholder(/Temperament, show potential/).fill('Synthetic draft, do not publish');
  await page.getByLabel(/Local Pickup Only/).check();
  const files = page.getByLabel('Add listing photos');
  await files.setInputFiles([file('first.png'), file('second.png')]);
  await expect(page.getByText('Listing Photos (1 / 10)')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Retry second.png', exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish Sale Listing' })).toBeDisabled();
  await retry.click();
  await expect(page.getByText('Listing Photos (2 / 10)')).toBeVisible();
  expect(attempts).toMatchObject({ 'first.png': 1, 'second.png': 2 });

  await files.setInputFiles(file('third.png'));
  await expect(page.getByRole('button', { name: 'Retry third.png', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'List an animal' }).click();
  await expect(page.getByText('Unfinished listing restored. It was not published.')).toBeVisible();
  await expect(herd).toHaveValue(id);
  await expect(page.getByPlaceholder('e.g. 125')).toHaveValue('79.50');
  await expect(page.getByPlaceholder(/Temperament, show potential/)).toHaveValue('Synthetic draft, do not publish');
  await expect(page.getByLabel(/Local Pickup Only/)).toBeChecked();
  await expect(page.getByText('Listing Photos (2 / 10)')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Pending listing photos' })).toContainText('third.png Choose this file again');
  await expect(page.getByRole('button', { name: 'Publish Sale Listing' })).toBeDisabled();
  expect(attempts).toMatchObject({ 'first.png': 1, 'second.png': 2, 'third.png': 1 });
  const marketplace = await request.get('/api/v1/public/marketplace');
  expect((await marketplace.json()).listings.some((item: { id: string }) => item.id === id)).toBe(false);
});
