import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  const email = `audit-listing-state-${key}@example.test`;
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

test('distinguishes unlisting from sold, and refuses to undo a listing with newer edits', async ({ page, request }, info) => {
  const headers = await login(page, request, info.project.name);
  async function create(name: string) {
    const result = await request.post('/api/v1/rabbits', { headers,
      data: { name, sex: 'doe', breed: 'Rex', status: 'for_sale', isPublicForSale: true, priceCents: 4000 } });
    expect(result.status()).toBe(201);
    return result.json();
  }
  const unlist = await create(`Unlist fixture ${info.project.name}`);
  const sold = await create(`Sold fixture ${info.project.name}`);
  async function herdStatus(id: string) {
    const list = await request.get('/api/v1/rabbits', { headers });
    return (await list.json()).find((rabbit: { id: string }) => rabbit.id === id)?.status;
  }
  async function isPublic(id: string) {
    const list = await request.get('/api/v1/public/marketplace');
    return (await list.json()).listings.some((rabbit: { id: string }) => rabbit.id === id);
  }
  await page.goto('/marketplace');
  const unlistAction = page.getByRole('button', { name: `Unlist: ${unlist.name}`, exact: true });
  await unlistAction.click();
  const removed = page.getByRole('dialog', { name: 'Unlist animal' });
  await expect(removed).toContainText('without marking the animal sold');
  await removed.getByRole('button', { name: 'Keep listing' }).click();
  expect(await herdStatus(unlist.id)).toBe('for_sale');
  expect(await isPublic(unlist.id)).toBe(true);

  await unlistAction.click();
  await removed.getByRole('button', { name: 'Confirm unlist' }).click();
  await expect(unlistAction).toHaveCount(0);
  expect(await herdStatus(unlist.id)).toBe('active');
  expect(await isPublic(unlist.id)).toBe(false);
  await page.getByRole('button', { name: 'Undo listing change' }).click();
  await expect(unlistAction).toBeVisible();
  expect(await herdStatus(unlist.id)).toBe('for_sale');
  expect(await isPublic(unlist.id)).toBe(true);

  const soldAction = page.getByRole('button', { name: `Mark sold: ${sold.name}`, exact: true });
  await soldAction.click();
  const soldDialog = page.getByRole('dialog', { name: 'Mark listing sold' });
  await expect(soldDialog).toContainText('marked Sold in your herd');
  await soldDialog.getByRole('button', { name: 'Confirm sold' }).click();
  await expect(soldAction).toHaveCount(0);
  expect(await herdStatus(sold.id)).toBe('sold');
  expect(await isPublic(sold.id)).toBe(false);
  const edited = await request.put(`/api/v1/rabbits/${sold.id}`, { headers, data: { notes: 'Newer herd edit preserved' } });
  expect(edited.status()).toBe(200);
  await page.getByRole('button', { name: 'Undo listing change' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'this listing changed' })).toBeVisible();
  expect(await herdStatus(sold.id)).toBe('sold');
  expect(await isPublic(sold.id)).toBe(false);
});
