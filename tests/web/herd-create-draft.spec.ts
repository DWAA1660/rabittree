import { expect, test } from '@playwright/test';

test('recovers animal form edits only for the originating account and clears on discard or save', async ({ page, request }, info) => {
  const password = 'fixture-only-password';
  async function register(key: string) {
    const email = `herd-draft-${key}-${info.project.name}@example.test`;
    const res = await request.post('/api/v1/auth/register', { data: {
      email, password, ownerName: 'Draft fixture', rabbitryName: 'Draft fixture', seedDemo: false,
    } });
    expect(res.status()).toBe(201);
    return email;
  }
  async function login(email: string) {
    await page.goto('/auth?mode=login');
    const login = page.locator('form');
    await login.getByLabel('Email Address').fill(email);
    await login.getByLabel('Password', { exact: true }).fill(password);
    await login.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  }
  async function logout() {
    const signOut = page.locator('button[aria-label="Sign out"]:visible');
    if (!await signOut.count()) await page.getByRole('button', { name: 'More', exact: true }).click();
    await signOut.click();
  }

  const breeder = await register('first');
  const other = await register('second');
  const name = page.getByPlaceholder('e.g. Clover');
  const restore = page.getByRole('button', { name: 'Restore draft' });
  await login(breeder);
  await page.goto('/rabbits?new=1');
  await name.fill('Private unsaved breeder');
  await page.reload();
  await expect(restore).toBeVisible();
  await expect(name).toHaveCount(0);

  await page.getByRole('button', { name: 'Close new animal form' }).click();
  await logout();
  await login(other);
  await page.goto('/rabbits?new=1');
  await expect(restore).toHaveCount(0);
  await expect(name).toHaveValue('');

  await page.getByRole('button', { name: 'Close new animal form' }).click();
  await logout();
  await login(breeder);
  await page.goto('/rabbits?new=1');
  await restore.click();
  await expect(name).toHaveValue('Private unsaved breeder');
  await page.getByRole('button', { name: 'Discard draft' }).click();

  await page.goto('/rabbits?new=1');
  await expect(restore).toHaveCount(0);
  await expect(name).toHaveValue('');
  await name.fill('Synthetic saved breeder');
  await page.getByRole('button', { name: 'Save Rabbit', exact: true }).click();
  await expect(name).toHaveCount(0);
  await page.goto('/rabbits?new=1');
  await expect(restore).toHaveCount(0);
  await expect(name).toHaveValue('');
});
