import { expect, test } from '@playwright/test';

test('profitability date filters include unassigned amounts and reconcile with the ledger', async ({ page, request }, info) => {
  const email = `breeder-profitability-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'ROI owner', rabbitryName: 'ROI Rabbitry', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name: 'Fixture Doe', sex: 'doe' } });
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  for (const row of [
    { type: 'income', amountCents: 2500, date: '2027-05-01', rabbitId, description: 'Fixture sale' },
    { type: 'expense', amountCents: 725, date: '2027-05-12', rabbitId, description: 'Fixture linked fee' },
    { type: 'expense', amountCents: 450, date: '2027-05-31', description: 'Fixture general fee' },
    { type: 'income', amountCents: 99900, date: '2027-06-01', description: 'Outside ROI period' },
  ]) {
    expect((await request.post('/api/v1/finances/transactions', { headers, data: { category: 'Fixture', ...row } })).status()).toBe(201);
  }
  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(email);
  await auth.getByLabel('Password', { exact: true }).fill(password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/finances');
  await page.getByRole('button', { name: 'Charts & Breeder ROI' }).click();

  const report = page.getByRole('region', { name: 'Per-Breeder Profitability Breakdown' });
  const start = report.getByLabel('Profitability start date');
  const end = report.getByLabel('Profitability end date');
  await start.fill('2027-05-01');
  await end.fill('2027-05-31');
  const table = report.getByRole('table');
  await expect(table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Fixture Doe' }) }).getByRole('cell')).toHaveText(['$25.00', '$7.25', '$17.75']);
  await expect(table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Unassigned' }) }).getByRole('cell')).toHaveText(['$0.00', '$4.50', '-$4.50']);
  await expect(table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Period total' }) }).getByRole('cell')).toHaveText(['$25.00', '$11.75', '$13.25']);

  await report.getByRole('button', { name: 'Compare in ledger (dates only)' }).click();
  const filters = page.getByRole('region', { name: 'Filter ledger' });
  await expect(filters.getByLabel('Start date')).toHaveValue('2027-05-01');
  await expect(filters.getByLabel('End date')).toHaveValue('2027-05-31');
  await expect(filters.getByRole('status')).toHaveText(/3 entries.*Income \$25\.00.*Expenses \$11\.75.*Net \$13\.25/);
  await expect(page.getByText('Outside ROI period', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Charts & Breeder ROI' }).click();
  await expect(start).toHaveValue('2027-05-01');
  await end.fill('2027-04-30');
  await expect(report.getByRole('alert')).toContainText('Start date cannot be after end date.');
  await expect(report.getByRole('button', { name: 'Compare in ledger (dates only)' })).toBeDisabled();
});
