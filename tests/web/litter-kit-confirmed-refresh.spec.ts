import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('reopening Kit Edit uses the confirmed save while the litter refresh is still pending', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'One desktop and one touch profile exercise the same request ordering.');
  const key = randomUUID();
  const registration = await request.post('/api/v1/auth/register', {
    data: {
      email: `kit-refresh-${key}@example.test`,
      password: 'fixture-only-password',
      ownerName: 'Kit refresh fixture',
      rabbitryName: `Kit refresh ${key}`,
      seedDemo: false,
    },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/litters', {
    headers, data: { bredDate: '2027-07-01', code: 'Kit refresh fixture' },
  });
  expect(created.status()).toBe(201);
  const { litter } = await created.json();
  const litterPath = `/api/v1/litters/${litter.id}`;
  const seeded = await request.post(litterPath + '/kits', {
    headers, data: { name: 'Original kit', notes: 'Original note' },
  });
  expect(seeded.status()).toBe(201);
  const kit = await seeded.json();

  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto(`/litters/${litter.id}`);
  const edit = page.getByRole('button', { name: 'Edit', exact: true }).first();
  const dialog = page.getByRole('dialog', { name: 'Edit kit' });
  const notes = dialog.getByPlaceholder('Notes');
  await edit.click();
  await expect(notes).toHaveValue('Original note');

  let releaseRefresh!: () => void;
  const holdRefresh = new Promise<void>(resolve => { releaseRefresh = resolve; });
  await page.route(url => url.pathname === litterPath, async route => {
    if (route.request().method() === 'GET') await holdRefresh;
    await route.continue();
  });
  try {
    const refresh = page.waitForRequest(req => req.method() === 'GET' && new URL(req.url()).pathname === litterPath);
    const saved = page.waitForResponse(res =>
      res.request().method() === 'PUT' && new URL(res.url()).pathname === `/api/v1/kits/${kit.id}`);
    await dialog.getByPlaceholder('Kit Name').fill('Confirmed kit');
    await notes.fill('Confirmed note');
    await dialog.getByRole('button', { name: 'Save Kit', exact: true }).click();
    const confirmation = await saved;
    expect(confirmation.ok()).toBe(true);
    expect(await confirmation.json()).toMatchObject({ id: kit.id, name: 'Confirmed kit', notes: 'Confirmed note' });
    await refresh;
    await expect(dialog).toBeHidden();
    await edit.click();
    await expect(dialog.getByPlaceholder('Kit Name')).toHaveValue('Confirmed kit');
    await expect(notes).toHaveValue('Confirmed note');
  } finally {
    releaseRefresh();
  }
});
