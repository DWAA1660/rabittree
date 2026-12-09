import { expect, test } from '@playwright/test';

test('a concurrent workspace change requires reviewing a new backup preview before restoring', async ({ page, request, context }, info) => {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `restore-revision-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Backup fixture', rabbitryName: `Backup fixture ${info.project.name}`, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/rabbits', { headers, data: { name: 'Existing fixture', tattoo: 'BACKUP-TEST' } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const exported = await request.get('/api/v1/export/json', { headers });
  expect(exported.ok()).toBeTruthy();
  const backup = await exported.json();
  expect(backup.rabbits).toHaveLength(1);
  await context.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Workspace Settings' })).toBeVisible();
  await page.locator('input[type=file][accept*="application/json"]').setInputFiles({
    name: 'fixture-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(page.getByRole('heading', { name: 'Preview: fixture-backup.json' })).toBeVisible();

  // A separate authenticated client changes the same workspace while the
  // browser is still reviewing that snapshot. This avoids changing browser focus.
  const edited = await request.put(`/api/v1/rabbits/${id}`, {
    headers, data: { notes: 'Edited after review' },
  });
  expect(edited.status()).toBe(200);

  const [staleResponse] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/import/json' && response.request().method() === 'POST'),
    page.getByRole('button', { name: 'Confirm restore' }).click(),
  ]);
  expect(staleResponse.status()).toBe(409);
  expect(await staleResponse.json()).toMatchObject({ code: 'STALE_BACKUP_PREVIEW' });
  await expect(page.getByRole('alert').filter({ hasText: 'workspace changed since' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm restore' })).toHaveCount(0);
  const before = await (await request.get('/api/v1/rabbits', { headers })).json();
  expect(before).toHaveLength(1);
  expect(before[0].notes).toBe('Edited after review');
  await page.getByRole('button', { name: 'Refresh backup preview' }).click();
  await expect(page.getByRole('button', { name: 'Confirm restore' })).toBeEnabled();
  await expect(page.getByRole('alert').filter({ hasText: 'workspace changed since' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm restore' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Added / })).toBeVisible();
  const after = await (await request.get('/api/v1/rabbits', { headers })).json();
  expect(after).toHaveLength(2);
  expect(after.find((rabbit: { id: string }) => rabbit.id === id).notes).toBe('Edited after review');
});
