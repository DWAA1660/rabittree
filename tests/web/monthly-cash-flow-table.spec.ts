import { expect, test } from '@playwright/test';

test('monthly cash flow exposes the chart data in a keyboard-accessible table', async ({ page, request }, info) => {
  const email = `cash-flow-table-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Cash flow owner', rabbitryName: 'Cash Flow Rabbitry', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  for (const row of [
    { type: 'income', category: 'Rabbit Sales', amountCents: 2500, date: '2027-05-07' },
    { type: 'expense', category: 'Feed & Pellets', amountCents: 725, date: '2027-05-15' },
    { type: 'expense', category: 'Feed & Pellets', amountCents: 300, date: '2027-06-05' },
  ]) {
    const created = await request.post('/api/v1/finances/transactions', { headers, data: row });
    expect(created.status()).toBe(201);
  }

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/finances');
  await page.getByRole('button', { name: 'Charts & Breeder ROI' }).press('Enter');
  const region = page.getByRole('region', { name: 'Monthly cash flow table' });
  await expect(region).toHaveAttribute('tabindex', '0');
  const table = region.getByRole('table', { name: 'Monthly cash flow amounts' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('columnheader')).toHaveText(['Month', 'Income', 'Expenses', 'Net']);
  const may = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'May 2027' }) });
  await expect(may.getByRole('cell')).toHaveText(['$25.00', '$7.25', '$17.75']);
  const june = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'June 2027' }) });
  await expect(june.getByRole('cell')).toHaveText(['$0.00', '$3.00', '-$3.00']);
});
