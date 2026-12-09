import { expect, test } from '@playwright/test';

test('kit growth measurements remain readable and keyboard scrollable at large text', async ({ page, request }, info) => {
  const email = `kit-growth-table-${info.project.name}-${info.retry}@example.test`;
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Growth fixture', rabbitryName: 'Kit growth table', seedDemo: false,
  }});
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const litter = await request.post('/api/v1/litters', { headers, data: {
    code: 'GROWTH-TABLE', bredDate: '2027-03-01',
  }});
  expect(litter.status()).toBe(201);
  const id = (await litter.json()).litter.id;
  const kindling = await request.put(`/api/v1/litters/${id}`, { headers, data: { kindleDate: '2027-04-01', bornAlive: 1 } });
  expect(kindling.status()).toBe(200);
  const kit = await request.post(`/api/v1/litters/${id}/kits`, { headers, data: { name: 'Maple', tattoo: 'MG1' } });
  expect(kit.status()).toBe(201);
  const kitId = (await kit.json()).id;
  for (const [recordedAt, weightGrams] of [['2027-04-05', 150], ['2027-04-08', 230]]) {
    const record = await request.post(`/api/v1/kits/${kitId}/weights`, { headers, data: { recordedAt, weightGrams } });
    expect(record.status()).toBe(201);
  }
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  await page.goto(`/litters/${id}`);
  await page.addStyleTag({ content: 'html { font-size: 150% !important; }' });
  const region = page.getByRole('region', { name: 'Scroll kit growth measurements' });
  const table = region.getByRole('table', { name: 'Kit growth measurements' });
  await expect(table.getByRole('columnheader', { name: 'Weight' })).toBeVisible();
  const rows = table.getByRole('row').filter({ hasText: 'Maple' });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('2027-04-08');
  await expect(rows.first().getByRole('cell', { name: '7 d' })).toBeVisible();
  await expect(rows.last()).toContainText('2027-04-05');
  await region.focus();
  await expect(region).toBeFocused();
  if (info.project.name === 'small-phone') {
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  }
});
