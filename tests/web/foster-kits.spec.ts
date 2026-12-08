import { expect, test } from '@playwright/test';

test('foster a kit and navigate between both litter journal entries', async ({ page, request }, info) => {
  const email = `foster-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Foster Fixture', rabbitryName: 'Foster Rabbitry', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const createLitter = async (code: string) => {
    const response = await request.post('/api/v1/litters', { headers, data: { code, bredDate: '2027-01-01' } });
    expect(response.status()).toBe(201);
    const { litter: { id } } = await response.json();
    const kindled = await request.put(`/api/v1/litters/${id}`, { headers, data: { kindleDate: '2027-02-01', bornAlive: 1, autoGenerateKits: true } });
    expect(kindled.status()).toBe(200);
    return id;
  };
  const source = await createLitter('NATAL');
  const destination = await createLitter('FOSTER');
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/litters/${source}`);
  await page.getByRole('button', { name: 'Foster', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /^Foster Kit/ });
  await expect(dialog).toContainText('original parents, date of birth and weight history');
  await dialog.getByLabel('Destination litter').selectOption(destination);
  await dialog.getByLabel('Foster date').fill('2027-02-04');
  await dialog.getByLabel('Notes (optional)').fill('Shared foster plan');
  await dialog.getByRole('button', { name: 'Move kit' }).click();
  await expect(page.getByText('Kit #1 fostered to FOSTER')).toBeVisible();
  await expect(page.getByText('Shared foster plan')).toBeVisible();
  await page.getByRole('link', { name: 'View litter FOSTER' }).click();
  await expect(page.getByRole('heading', { name: 'Litter FOSTER' })).toBeVisible();
  await expect(page.getByText('Kit #1 fostered from NATAL')).toBeVisible();
  await page.getByRole('link', { name: 'NATAL', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Litter NATAL' })).toBeVisible();
});
