import { expect, test } from '@playwright/test';

test('keeps Herd search, filters, scroll and sort and labels similarly named parents', async ({ page, request }, info) => {
  const email = `audit-herd-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Herd test owner', rabbitryName: 'Herd audit fixture', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  async function add(name: string, tattoo: string, cage: string, status = 'active', dob = '2025-01-01') {
    const response = await request.post('/api/v1/rabbits', { headers, data: {
      name, tattoo, cage, status, dob, sex: 'buck', breed: 'Holland Lop', species: 'rabbit',
    } });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }

  const ten = await add('Herd Twin', 'TAG10', 'B2', 'active', '2023-07-01');
  const two = await add('Herd Twin', 'TAG2', 'B10', 'active', '2024-07-01');
  const former = await add('Herd Twin', 'TAG7', 'C1', 'archived');
  let bottom = '';
  for (let index = 0; index < 14; index++) {
    bottom = await add(`Herd Adult ${index}`, `TST${index}`, `D${index}`);
  }
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  await page.goto('/rabbits?species=rabbit&sex=buck&status=active');
  const search = page.getByPlaceholder('Search name, tattoo, breed, variety, cage...');
  await search.fill('Herd');
  const sort = page.getByRole('combobox', { name: 'Sort by' });
  const cards = page.locator(`a[href="/rabbits/${two}"], a[href="/rabbits/${ten}"]`);
  await sort.selectOption('tattoo');
  await expect(cards.first()).toHaveAttribute('href', `/rabbits/${two}`);
  await sort.selectOption('cage');
  await expect(cards.first()).toHaveAttribute('href', `/rabbits/${ten}`);
  await sort.selectOption('age');
  await expect(cards.first()).toHaveAttribute('href', `/rabbits/${ten}`);
  await sort.selectOption('tattoo');
  // Wait for the new server order before scrolling a card from the replaced list.
  await expect(cards.first()).toHaveAttribute('href', `/rabbits/${two}`);
  const bottomCard = page.locator(`a[href="/rabbits/${bottom}"]`);
  await bottomCard.scrollIntoViewIfNeeded();
  const priorScroll = await page.evaluate(() => window.scrollY);
  expect(priorScroll).toBeGreaterThan(0);
  await bottomCard.click();
  await expect(page).toHaveURL(new RegExp(`/rabbits/${bottom}$`));
  await page.goBack();
  await expect(search).toHaveValue('Herd');
  await expect(page.getByRole('combobox', { name: 'Filter by species' })).toHaveValue('rabbit');
  await expect(page.getByRole('combobox', { name: 'Filter by sex' })).toHaveValue('buck');
  await expect(page.getByRole('combobox', { name: 'Filter by status' })).toHaveValue('active');
  await expect(sort).toHaveValue('tattoo');
  await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), priorScroll)).toBeLessThan(30);

  await page.goto('/rabbits');
  await expect(sort).toHaveValue('tattoo');
  await page.getByRole('button', { name: 'Add Rabbit', exact: true }).first().click();
  const sireSearch = page.getByRole('textbox', { name: 'Search sire (father)' });
  const sire = page.getByRole('combobox', { name: 'Sire (Father)', exact: true });
  await sireSearch.fill('Herd Twin');
  await expect(sire.getByRole('option', { name: 'Herd Twin · #TAG2 · Active' })).toHaveCount(1);
  await expect(sire.getByRole('option', { name: 'Herd Twin · #TAG7 · Archived' })).toHaveCount(1);
  await sire.selectOption(former);
  await sireSearch.fill('TAG10');
  await expect(sire).toHaveValue(former);
  await expect(sire.getByRole('option', { name: 'Herd Twin · #TAG7 · Archived' })).toHaveCount(1);
  await expect(sire.getByRole('option', { name: 'Herd Twin · #TAG2 · Active' })).toHaveCount(0);
});
