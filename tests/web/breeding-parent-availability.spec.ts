import { expect, test } from '@playwright/test';

test('record breeding preserves valid parents per species and labels unavailable animals', async ({ page, request }, info) => {
  const email = `breeding-parent-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Breeding fixture', rabbitryName: 'Parent picker', seedDemo: false,
  }});
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  async function make(name: string, tattoo: string, sex: 'buck' | 'doe', status: 'active' | 'archived') {
    const response = await request.post('/api/v1/rabbits', { headers, data: {
      name, tattoo, sex, status, species: 'rabbit', breed: 'Holland Lop',
    }});
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }
  const buck = await make('Active sire', 'PS1', 'buck', 'active');
  const doe = await make('Active dam', 'PD1', 'doe', 'active');
  await make('Archived sire', 'PS2', 'buck', 'archived');
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/litters?new=1');
  const sire = page.getByLabel(/^Sire/);
  const dam = page.getByLabel(/^Dam/);
  await expect(sire.getByRole('option', { name: /Archived sire.*archived \(unavailable\)/ })).toBeDisabled();
  await sire.selectOption(buck);
  await dam.selectOption(doe);
  await page.getByRole('button', { name: /Rabbit \(31-day gestation\)/ }).click();
  await expect(sire).toHaveValue(buck);
  await page.getByRole('button', { name: /Cavy \(68-day gestation\)/ }).click();
  await expect(sire).toHaveValue('');
  await expect(dam).toHaveValue('');
  await expect(page.getByText('Choose a sire and dam for the selected species.')).toBeVisible();
  await page.getByRole('button', { name: /Rabbit \(31-day gestation\)/ }).click();
  await expect(sire).toHaveValue(buck);
  await expect(dam).toHaveValue(doe);
});
