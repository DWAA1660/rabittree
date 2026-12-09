import { expect, test } from '@playwright/test';

test('birth counts start blank and an explicitly observed zero remains in history', async ({ page, request }, info) => {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `birth-counts-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Birth count fixture', rabbitryName: 'Birth count fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/litters', { headers, data: { bredDate: '2027-04-01', code: 'BIRTH-FIXTURE' } });
  expect(created.status()).toBe(201);
  const { litter: { id } } = await created.json();
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto(`/litters/${id}`);

  const newBirth = page.getByRole('form', { name: 'Record litter birth' });
  await expect(page.getByText('Counts not recorded', { exact: true })).toBeVisible();
  const alive = newBirth.getByLabel('Born Alive', { exact: true });
  const dead = newBirth.getByLabel('Born Dead', { exact: true });
  const save = newBirth.getByRole('button', { name: 'Record Kindling & Generate Kits' });
  await expect(alive).toHaveValue('');
  await expect(dead).toHaveValue('');
  await expect(save).toBeDisabled();

  // A regular edit of an unkindled litter must omit blanks, not send empty numeric fields.
  await page.getByRole('button', { name: 'Edit Litter', exact: true }).click();
  const saveEdit = page.getByRole('button', { name: 'Save Litter', exact: true });
  const update = page.waitForRequest((req) => req.method() === 'PUT' && new URL(req.url()).pathname === `/api/v1/litters/${id}`);
  await saveEdit.click();
  const submitted = (await update).postDataJSON();
  expect(submitted).not.toHaveProperty('bornAlive');
  expect(submitted).not.toHaveProperty('bornDead');
  await expect(saveEdit).toHaveCount(0);
  await expect(page.getByText('Counts not recorded', { exact: true })).toBeVisible();

  await newBirth.getByLabel('Kindle Date', { exact: true }).fill('2027-05-02');
  await alive.fill('0');
  await expect(save).toBeDisabled();
  await dead.fill('2');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(newBirth).toHaveCount(0);
  await expect(page.getByText('0 / 2', { exact: true })).toBeVisible();
  const { litter, kits } = await (await request.get(`/api/v1/litters/${id}`, { headers })).json();
  expect(litter).toMatchObject({ bornAlive: 0, bornDead: 2, kindleDate: '2027-05-02' });
  expect(kits).toHaveLength(0);

  await page.getByRole('button', { name: 'Edit Litter', exact: true }).click();
  await expect(page.getByLabel('Born Alive', { exact: true })).toHaveValue('0');
  await expect(page.getByLabel('Born Dead', { exact: true })).toHaveValue('2');
  await page.getByRole('button', { name: 'Save Litter', exact: true }).click();
  await expect(page.getByText('0 / 2', { exact: true })).toBeVisible();
});
