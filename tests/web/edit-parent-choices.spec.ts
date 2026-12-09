import { expect, test } from '@playwright/test';

test('editing an animal keeps its current archived parent distinguishable while searching', async ({ page, request }, info) => {
  const email = `audit-edit-parents-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Parent QA', rabbitryName: 'Parent fixture', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const headers = { Authorization: `Bearer ${(await account.json()).token}` };
  async function rabbit(data: Record<string, unknown>) {
    const res = await request.post('/api/v1/rabbits', { headers, data: { species: 'rabbit', breed: 'Holland Lop', sex: 'buck', ...data } });
    expect(res.status()).toBe(201);
    return (await res.json()).id as string;
  }
  const archived = await rabbit({ name: 'Identical parent', tattoo: 'A-12', status: 'archived' });
  const current = await rabbit({ name: 'Identical parent', tattoo: 'B-12' });
  const child = await rabbit({ name: 'Synthetic descendant', tattoo: 'CH-1', sireId: archived, sex: 'doe' });
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/rabbits/${child}`);
  await page.getByRole('button', { name: 'Edit Rabbit' }).click();
  const search = page.getByRole('searchbox', { name: 'Search sire (father)' });
  const sire = page.getByRole('combobox', { name: 'Sire (Father)', exact: true });
  await expect(sire).toHaveValue(archived);
  await expect(sire.getByRole('option', { name: 'Identical parent · #A-12 · Archived · Current parent' })).toHaveCount(1);
  await search.focus();
  await search.pressSequentially('B-12');
  await expect(sire.getByRole('option', { name: 'Identical parent · #B-12 · Active' })).toHaveCount(1);
  await expect(sire).toHaveValue(archived);
  await sire.selectOption(current);
  await expect(sire).toHaveValue(current);
});
