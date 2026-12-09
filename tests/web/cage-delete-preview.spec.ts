import { expect, test } from '@playwright/test';

test('cage removal previews assigned animals, refuses a stale preview and never moves them', async ({ page, request }, info) => {
  const password = 'fixture-only-password';
  async function account(key: string) {
    const email = `audit-cage-delete-${key}-${info.project.name}@example.test`;
    const response = await request.post('/api/v1/auth/register', { data: {
      email, password, ownerName: 'Cage fixture', rabbitryName: 'Barn fixture', seedDemo: false,
    } });
    expect(response.status()).toBe(201);
    return { email, headers: { Authorization: `Bearer ${(await response.json()).token}` } };
  }
  const owner = await account('owner');
  const outsider = await account('outsider');
  const code = 'A-42';
  const cage = await request.post('/api/v1/barn/cages', { headers: owner.headers, data: { code, section: 'Audit Barn' } });
  expect(cage.status()).toBe(201);
  const id = (await cage.json()).id as string;
  const endpoint = `/api/v1/barn/cages/${id}`;
  async function animal(name: string, tattoo: string, cageCode: string) {
    const res = await request.post('/api/v1/rabbits', { headers: owner.headers, data: {
      name, tattoo, cage: cageCode, sex: 'doe', breed: 'Holland Lop',
    } });
    expect(res.status()).toBe(201);
    return (await res.json()).id as string;
  }
  const oldId = await animal('Original occupant', 'OA42', code);
  const newId = await animal('Arriving occupant', 'NA42', 'B-01');
  expect((await request.get(`${endpoint}/deletion-impact`, { headers: outsider.headers })).status()).toBe(404);
  expect((await request.delete(endpoint, { headers: owner.headers })).status()).toBe(409);

  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(owner.email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/barn');
  const open = page.getByRole('button', { name: 'Review deletion for cage A-42' });
  await open.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Original occupant', { exact: false })).toBeVisible();
  await expect(dialog.getByText(/recorded cage codes stay unchanged/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  const remove = dialog.getByRole('button', { name: 'Permanently remove cage' });
  await expect(remove).toBeVisible();
  const moved = await request.put(`/api/v1/rabbits/${newId}`, { headers: owner.headers, data: { cage: code } });
  expect(moved.status()).toBe(200);
  await remove.click();
  await expect(dialog.getByRole('alert')).toContainText('Cage assignments changed');
  await expect(remove).toHaveCount(0);
  await expect(open).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Review current assignments' }).click();
  await expect(dialog.getByText('Arriving occupant', { exact: false })).toBeVisible();
  await remove.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/Removed cage A-42 from the map/)).toBeVisible();
  await expect(open).toHaveCount(0);

  for (const animalId of [oldId, newId]) {
    const details = await request.get(`/api/v1/rabbits/${animalId}`, { headers: owner.headers });
    expect(details.status()).toBe(200);
    expect((await details.json()).rabbit.cage).toBe(code);
  }
});
