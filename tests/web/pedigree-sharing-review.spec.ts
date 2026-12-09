import { expect, test } from '@playwright/test';

test('pedigree sharing previews signed-out access, waits for acknowledgement, and reports clipboard outcomes', async ({ page, request }, info) => {
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `pedigree-sharing-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Sharing fixture', rabbitryName: 'Sharing fixture', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/rabbits', { headers, data: { name: 'Pedigree sharing fixture' } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const detail = `/api/v1/rabbits/${id}`;
  expect((await request.put(detail, { headers, data: { isPedigreePublic: false } })).ok()).toBeTruthy();
  const pedigree = await request.get(`${detail}/pedigree`, { headers });
  expect(pedigree.ok()).toBeTruthy();
  const { shareToken } = await pedigree.json();
  const publicPath = `/api/v1/public/pedigree/${shareToken}`;
  expect((await request.get(publicPath)).status()).toBe(403);
  await page.addInitScript((fixtureToken) => {
    localStorage.setItem('rabbittree_token', fixtureToken);
    const writes: string[] = [];
    Object.assign(window, { clipboardFixtureWrites: writes });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => {
        writes.push(value);
        if (writes.length === 1) throw new Error('Fixture clipboard denied');
      },
    } });
  }, token);
  await page.goto(`/rabbits/${id}`);
  await page.getByRole('button', { name: /^Pedigree \(/ }).click();
  const on = page.getByRole('button', { name: 'Make pedigree public', exact: true });
  const off = page.getByRole('button', { name: 'Turn off public sharing', exact: true });
  const copy = page.getByRole('button', { name: 'Copy public pedigree link', exact: true });
  await expect(page.getByText('Signed-out access: off', { exact: true })).toBeVisible();
  await expect(copy).toHaveCount(0);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let changes = 0;
  await page.route(`**${detail}`, async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    changes++;
    if (changes === 1) await gate;
    if (changes === 2) return route.fulfill({ status: 503, json: { error: 'Fixture sharing unavailable' } });
    await route.continue();
  });

  await on.click();
  const makePublic = page.getByRole('dialog', { name: 'Make this pedigree public?' });
  await expect(makePublic).toContainText('without signing in');
  await makePublic.getByRole('button', { name: 'Confirm public sharing' }).click();
  try {
    await expect(makePublic.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await expect(page.getByText('Signed-out access: off', { exact: true })).toBeVisible();
    await expect(copy).toHaveCount(0);
    expect((await request.get(publicPath)).status()).toBe(403);
  } finally {
    release();
  }
  await expect(makePublic).not.toBeVisible();
  await expect(page.getByText('Signed-out access: on', { exact: true })).toBeVisible();
  expect((await request.get(publicPath)).status()).toBe(200);

  await copy.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not copy automatically' })).toBeVisible();
  await expect(page.getByLabel('Public pedigree link')).toHaveValue(new RegExp(`/p/${shareToken}$`));
  await copy.click();
  await expect(page.getByRole('status').filter({ hasText: 'Public link copied.' })).toBeVisible();

  await off.click();
  const makePrivate = page.getByRole('dialog', { name: 'Turn off public pedigree sharing?' });
  await expect(makePrivate).toContainText('Previously shared links will stop opening');
  await makePrivate.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(off).toBeFocused();
  expect(changes).toBe(1);
  await off.click();
  const confirmOff = makePrivate.getByRole('button', { name: 'Confirm turning off sharing' });
  await confirmOff.click();
  await expect(makePrivate.getByRole('alert')).toContainText('Fixture sharing unavailable');
  expect((await request.get(publicPath)).status()).toBe(200);
  await confirmOff.click();
  await expect(makePrivate).not.toBeVisible();
  await expect(page.getByText('Signed-out access: off', { exact: true })).toBeVisible();
  await expect(copy).toHaveCount(0);
  expect((await request.get(publicPath)).status()).toBe(403);
});
