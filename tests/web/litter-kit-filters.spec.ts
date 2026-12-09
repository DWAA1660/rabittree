import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('individual kit search and status filters do not narrow batch weighing', async ({ page, request }, info) => {
  const runId = randomUUID();
  const email = `kit-filter-${info.project.name}-${runId}@example.test`;
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Kit fixture', rabbitryName: `Kit ${runId}`, seedDemo: false,
  }});
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const headers = { Authorization: `Bearer ${token}` };
  const litter = await request.post('/api/v1/litters', { headers, data: {
    code: 'KIT-FILTER-FIXTURE', bredDate: '2027-03-01',
  }});
  expect(litter.status()).toBe(201);
  const id = (await litter.json()).litter.id;
  for (const [name, tattoo, status] of [['Alder Kit', 'A-123', 'growing'], ['Birch Kit', 'B-456', 'kept']]) {
    const created = await request.post(`/api/v1/litters/${id}/kits`, { headers, data: { name, tattoo, status } });
    expect(created.status()).toBe(201);
  }
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  await page.goto(`/litters/${id}`);
  const search = page.getByRole('searchbox', { name: 'Search kits' });
  await search.fill('b-456');
  await expect(page.getByText('Showing 1 of 2 kits; 1 hidden by filters.', { exact: false })).toBeVisible();
  await expect(page.getByRole('row', { name: /Birch Kit/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Alder Kit/ })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Kit status' }).selectOption('growing');
  await expect(page.getByText('No kits match this filter.')).toBeVisible();
  await page.getByRole('button', { name: 'Batch Weigh All Kits' }).click();
  const batch = page.getByRole('dialog', { name: 'Batch Weigh Entire Litter' });
  await expect(batch.getByText('Kit 1 of 2: Alder Kit (A-123)', { exact: true })).toBeVisible();
  await batch.getByRole('button', { name: 'Skip Kit' }).click();
  await expect(batch.getByText('Kit 2 of 2: Birch Kit (B-456)', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Clear kit filters' }).click();
  await expect(page.getByRole('row', { name: /Alder Kit/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Birch Kit/ })).toBeVisible();
});
