import { expect, test } from '@playwright/test';

test('Barn keeps a healthy panel usable and copies only restock information', async ({ page, request }, info) => {
  const email = `barn-independent-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const created = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Barn fixture', rabbitryName: 'Barn QA', seedDemo: false,
  } });
  expect(created.status()).toBe(201);
  const cage = { id: 'fake-cage', code: 'CAGE-A1', section: 'Synthetic Row', cageType: 'breeder_doe', dimensions: '30 x 36',
    lastSanitizedAt: null, sanitationIntervalDays: 7, status: 'active', notes: '', occupants: [] };
  const supply = (name: string, quantity: number) => ({
    id: name, name, quantity, unit: 'bags', category: 'feed', reorderLevel: 2,
    lastRestockedAt: null, supplier: '', notes: 'Private fixture notes: do not copy.', recentAdjustments: [],
  });
  let cages: 'full' | 'fail' | 'empty' = 'full';
  let inventory: 'full' | 'fail' = 'fail';
  await page.route('**/api/v1/barn/cages', (route) => cages === 'fail'
    ? route.fulfill({ status: 503, json: { error: 'Fixture cage failure' } })
    : route.fulfill({ json: cages === 'empty' ? [] : [cage] }));
  await page.route('**/api/v1/barn/inventory', (route) => inventory === 'fail'
    ? route.fulfill({ status: 503, json: { error: 'Fixture inventory failure' } })
    : route.fulfill({ json: [supply('Threshold pellets', 2), supply('Low pellets', 1), supply('Full pellets', 8)] }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: (text: string) => { document.documentElement.dataset.fixtureClipboard = text; return Promise.resolve(); },
    } });
  });

  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/barn');
  await expect(page.getByText('CAGE-A1', { exact: true })).toBeVisible();
  const cageTab = page.getByRole('button', { name: /Cage & Hutch Map/ });
  const inventoryTab = page.getByRole('button', { name: /Feed & Supply Inventory/ });
  await inventoryTab.click();
  await expect(page.getByText('Could not load inventory.')).toBeVisible();
  await expect(page.getByText(/No feed or supplies tracked yet/)).toHaveCount(0);
  inventory = 'full';
  await page.getByRole('button', { name: 'Retry inventory' }).click();
  await expect(page.getByRole('heading', { name: 'Full pellets' })).toBeVisible();

  await page.getByRole('checkbox', { name: 'Low stock only' }).check();
  await expect(page.getByRole('heading', { name: 'Full pellets' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Threshold pellets' })).toBeVisible();
  await page.getByRole('button', { name: 'Restock shortlist' }).click();
  await expect(page.getByLabel('Restock list text')).toHaveValue(/Threshold pellets: 2 bags on hand/);
  await page.getByRole('button', { name: 'Copy restock list' }).click();
  await expect(page.getByText('Restock shortlist copied.')).toBeVisible();
  const copy = await page.locator('html').getAttribute('data-fixture-clipboard');
  expect(copy).toContain('Low pellets: 1 bags on hand');
  expect(copy).not.toContain('Private fixture notes');
  expect(copy).not.toContain('Full pellets');

  cages = 'fail';
  await page.reload();
  await expect(page.getByText('Could not load cages.')).toBeVisible();
  await expect(page.getByText(/No cages mapped yet/)).toHaveCount(0);
  await inventoryTab.click();
  await expect(page.getByRole('heading', { name: 'Full pellets' })).toBeVisible();
  await cageTab.click();
  cages = 'empty';
  await page.getByRole('button', { name: 'Retry cages' }).click();
  await expect(page.getByText(/No cages mapped yet/)).toBeVisible();
  await expect(page.getByText('Could not load cages.')).toHaveCount(0);
});
