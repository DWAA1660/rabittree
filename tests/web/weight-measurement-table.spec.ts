import { expect, test } from '@playwright/test';

test('growth measurements have semantic headers, chronological rows, notes, and use workspace units', async ({ page, request }, info) => {
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `growth-table-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Growth Fixture', rabbitryName: 'Growth Fixture', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name: 'Growth fixture rabbit' } });
  expect(rabbit.status()).toBe(201);
  const { id } = await rabbit.json();
  for (const measurement of [
    { recordedAt: '2027-03-08', weightGrams: 2500, notes: 'Second measurement in the evening.' },
    { recordedAt: '2027-03-04', weightGrams: 1250, notes: 'First measurement including a longer note to wrap on a small screen.' },
  ]) {
    const result = await request.post(`/api/v1/rabbits/${id}/weights`, { headers, data: measurement });
    expect(result.status()).toBe(201);
  }
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);

  async function open(unit: 'kg' | 'g') {
    const settings = await request.put('/api/v1/settings', { headers, data: { weightUnit: unit } });
    expect(settings.ok()).toBeTruthy();
    await page.goto(`/rabbits/${id}`);
    await page.getByRole('button', { name: 'Weights (2)', exact: true }).click();
    return page.getByRole('table', { name: /^Weight measurements/ });
  }

  const table = await open('kg');
  await expect(table.getByRole('columnheader')).toHaveText(['Date', 'Weight', 'Notes', 'Actions']);
  await expect(table.getByRole('rowheader')).toHaveText(['2027-03-04', '2027-03-08']);
  const first = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '2027-03-04' }) });
  const second = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '2027-03-08' }) });
  await expect(first.getByRole('cell', { name: '1.25 kg', exact: true })).toBeVisible();
  await expect(second.getByRole('cell', { name: '2.50 kg', exact: true })).toBeVisible();
  await expect(first.getByRole('cell', { name: /First measurement including a longer note/ })).toBeVisible();
  await expect(second.getByRole('cell', { name: 'Second measurement in the evening.' })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Edit weight recorded 2027-03-04' })).toBeVisible();
  expect(await table.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await table.evaluate((element) => element.clientWidth + 1));

  const grams = await open('g');
  await expect(grams.getByRole('cell', { name: '1250 g', exact: true })).toBeVisible();
  await expect(grams.getByRole('cell', { name: '2500 g', exact: true })).toBeVisible();
});
