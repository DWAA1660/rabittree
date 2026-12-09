import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('registered offspring can be searched by tattoo and sorted by birth date', async ({ page, request }, info) => {
  const runId = randomUUID();
  const email = `offspring-search-${info.project.name}-${runId}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email,password,ownerName:'Family fixture',rabbitryName:`Family ${runId}`,seedDemo:false,
  }});
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  async function add(name: string, tattoo: string, dob?: string, sireId?: string) {
    const result = await request.post('/api/v1/rabbits', { headers, data: {
      name,tattoo,dob,sireId,sex:'buck',species:'rabbit',breed:'Holland Lop',status:'active',
    }});
    expect(result.status()).toBe(201);
    return (await result.json()).id as string;
  }
  const parent = await add('Fixture parent', 'P1', '2025-01-01');
  await add('Old fixture', 'O1', '2026-01-01', parent);
  const newer = await add('New fixture', 'N1', '2026-04-01', parent);
  await add('Undated fixture', 'U1', undefined, parent);
  await add('Grandchild fixture', 'G1', '2027-01-01', newer);
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  await page.goto(`/rabbits/${parent}`);
  await page.getByRole('button', { name: /Litters & Offspring/ }).click();
  const offspring = page.getByRole('region', { name: /Registered Offspring/ });
  await expect(offspring.getByRole('link').first()).toContainText('New fixture');
  await expect(offspring.getByRole('link').last()).toContainText('Undated fixture');
  await offspring.getByLabel('Sort offspring').selectOption('oldest');
  await expect(offspring.getByRole('link').first()).toContainText('Old fixture');
  await expect(offspring.getByRole('link').last()).toContainText('Undated fixture');
  const search = offspring.getByLabel('Search offspring');
  await search.fill('n1');
  await expect(offspring.getByRole('link')).toHaveCount(1);
  await expect(offspring.getByRole('link').first()).toContainText('New fixture');
  await search.fill('no matches');
  await expect(offspring.getByText('No offspring match this search.')).toBeVisible();
  await offspring.getByRole('button', { name: 'Clear offspring search' }).click();
  await expect(offspring.getByRole('link')).toHaveCount(3);
  await search.fill('new fixture');
  await expect(offspring.getByRole('link')).toHaveCount(1);
  await offspring.getByRole('link', { name: /New fixture/ }).click();
  await expect(page.getByRole('heading', { name: 'New fixture', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Litters & Offspring/ }).click();
  await expect(offspring.getByLabel('Search offspring')).toHaveValue('');
  await expect(offspring.getByLabel('Sort offspring')).toHaveValue('recent');
  await expect(offspring.getByRole('link', { name: /Grandchild fixture/ })).toBeVisible();
});
