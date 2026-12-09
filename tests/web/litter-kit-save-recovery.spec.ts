import { expect, test } from '@playwright/test';

test('Add Kit submits once and a rejected edit keeps the draft without changing the row', async ({ page, request }, info) => {
  const email = `kit-edit-${info.project.name}-${info.retry}@example.test`;
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Kit fixture', rabbitryName: 'Kit editor', seedDemo: false,
  }});
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const litter = await request.post('/api/v1/litters', { headers, data: { code: 'KIT-EDIT-FIXTURE', bredDate: '2027-03-01' } });
  expect(litter.status()).toBe(201);
  const id = (await litter.json()).litter.id;
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  let created = 0;
  await page.route(`**/api/v1/litters/${id}/kits`, async (route) => {
    if (route.request().method() === 'POST') {
      created++;
      await new Promise<void>((resolve) => setTimeout(resolve, 220));
    }
    await route.continue();
  });
  await page.goto(`/litters/${id}`);
  const add = page.getByRole('button', { name: 'Add Kit', exact: true });
  await add.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page.getByRole('button', { name: 'Adding kit…' })).toBeDisabled();
  const row = page.getByRole('row', { name: /Kit #1/ });
  await expect(row).toBeVisible();
  expect(created).toBe(1);
  const current = await request.get(`/api/v1/litters/${id}`, { headers });
  expect(current.status()).toBe(200);
  const kits = (await current.json()).kits;
  expect(kits).toHaveLength(1);
  await page.route(`**/api/v1/kits/${kits[0].id}`, (route) =>
    route.fulfill({ status: 400, json: { error: 'Fixture rejected kit update' } }), { times: 1 });
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit kit' });
  await edit.getByPlaceholder('Kit Name').fill('Rejected draft');
  await edit.getByPlaceholder('Notes', { exact: true }).fill('Still editable.');
  await edit.getByRole('button', { name: 'Save Kit' }).click();
  await expect(edit.getByRole('alert')).toContainText('Fixture rejected kit update');
  await expect(edit.getByPlaceholder('Kit Name')).toHaveValue('Rejected draft');
  await expect(edit.getByPlaceholder('Notes', { exact: true })).toHaveValue('Still editable.');
  await expect(row).toContainText('Kit #1');
});
