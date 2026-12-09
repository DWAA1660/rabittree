import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('finds cages by section, code, and occupant while preserving collapsed sections and selection', async ({ page, request }, info) => {
  const runId = randomUUID();
  const email = `barn-cage-search-${info.project.name}-${runId}@example.test`;
  const password = 'fixture-only-password';
  const registered = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Cage search fixture', rabbitryName: `Barn fixture ${runId}`, seedDemo: false,
  } });
  expect(registered.status()).toBe(201);
  const base = { dimensions: '', status: 'active', cageType: 'breeder_doe', notes: '',
    lastSanitizedAt: null, sanitationIntervalDays: 7 };
  await page.route('**/api/v1/barn/cages', (route) => route.fulfill({ json: [
    { ...base, id: 'cage-n1', code: 'N-1', section: 'North row',
      occupants: [{ id: 'occ-clover', name: 'Clover', tattoo: 'N101', sex: 'doe', breed: 'Holland Lop' }] },
    { ...base, id: 'cage-n2', code: 'N-2', section: 'North row', occupants: [] },
    { ...base, id: 'cage-s2', code: 'S-2', section: 'South row', occupants: [] },
  ] }));
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/barn');
  const search = page.getByRole('searchbox', { name: 'Search cages' });
  const north = page.getByRole('button', { name: /^North row/ });
  await search.fill('CloVer');
  await expect(page.getByRole('link', { name: /Clover/ })).toBeVisible();
  await expect(page.getByText('N-2', { exact: true })).toHaveCount(0);
  await search.fill(' ｎ１０１ ');
  await expect(page.getByRole('link', { name: /Clover/ })).toBeVisible();
  await expect(page.getByText('N-2', { exact: true })).toHaveCount(0);
  const cleaning = page.getByLabel('Cleaning status');
  await cleaning.selectOption('upcoming');
  await expect(page.getByText('No cages match this search and cleaning status.')).toBeVisible();
  await cleaning.selectOption('unlogged');
  await expect(page.getByRole('link', { name: /Clover/ })).toBeVisible();
  await search.fill('South row');
  await expect(page.getByText('S-2', { exact: true })).toBeVisible();
  await expect(north).toHaveCount(0);
  await search.fill('N-1');
  await page.getByRole('checkbox', { name: 'Select N-1 for cleaning' }).check();
  await north.press('Enter');
  await expect(north).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('checkbox', { name: 'Select N-1 for cleaning' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Review cleaning (1)' }).click();
  await expect(page.getByRole('region', { name: 'Review cages to mark cleaned' }).getByText('North row: N-1')).toBeVisible();
  await page.getByRole('button', { name: 'Clear cage search' }).click();
  await expect(north).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(north).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('S-2', { exact: true })).toBeVisible();
  await north.click();
  await expect(page.getByText('N-1', { exact: true })).toBeVisible();
});
