import { expect, test } from '@playwright/test';

test('pasted pedigree previews and validates without writing, then imports only when confirmed', async ({ page, request }, info) => {
  const email = `ped-json-preview-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Fixture Breeder', rabbitryName: 'JSON Preview Fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await signup.json()).token };
  const existing = await request.post('/api/v1/rabbits', { headers, data: { name: 'Existing Fixture Sire', sex: 'buck' } });
  expect(existing.status()).toBe(201);

  let imports = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/pedigrees/import')) imports++;
  });
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/pedigrees');
  const input = page.getByLabel('Pedigree JSON', { exact: true });
  const previewButton = page.getByRole('button', { name: 'Preview pedigree import' });
  const confirmButton = page.getByRole('button', { name: 'Confirm pedigree import' });
  const invalid = '{"pedigree":{"name":"New Fixture Kit","sire":[]}}';
  await input.fill(invalid);
  await previewButton.click();
  await expect(page.getByRole('alert')).toContainText('sire: enter an animal object or null');
  await expect(input).toHaveValue(invalid);
  await expect(confirmButton).toHaveCount(0);

  await input.fill(JSON.stringify({ pedigree: {
    name: 'New Fixture Kit',
    sire: { name: 'Existing Fixture Sire', sex: 'buck' },
    dam: { name: 'Fixture Dam', sex: 'doe' },
  } }));
  await previewButton.click();
  const preview = page.getByRole('region', { name: 'Pedigree import preview' });
  await expect(preview).toContainText('Create a new animal: New Fixture Kit');
  await expect(preview).toContainText('2 ancestor records to import');
  await expect(preview).toContainText('Possible matching records: 1');
  await expect(preview.getByRole('listitem')).toHaveText('Existing Fixture Sire');
  expect(imports).toBe(0);
  const before = await request.get('/api/v1/rabbits?includeExternal=true', { headers });
  expect(await before.json()).toHaveLength(1);

  await confirmButton.click();
  await expect(page).toHaveURL(/\/rabbits\/[^/]+$/);
  expect(imports).toBe(1);
  const after = await request.get('/api/v1/rabbits?includeExternal=true', { headers });
  expect(await after.json()).toHaveLength(4);
});
