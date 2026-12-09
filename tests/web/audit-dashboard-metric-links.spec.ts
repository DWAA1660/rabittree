import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('dashboard statistics open the exact filtered list and let users clear it', async ({ page, request }, info) => {
  const runId = randomUUID();
  const email = `audit-dashboard-metrics-${info.project.name}-${runId}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Metric fixture', rabbitryName: `Metric ${runId}`, seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: 'Bearer ' + token };
  expect((await request.put('/api/v1/settings', { headers, data: { timeZone: 'UTC' } })).ok()).toBeTruthy();
  const make = async (path: string, data: object) => {
    const response = await request.post('/api/v1' + path, { headers, data });
    expect(response.status(), path).toBe(201);
    return await response.json();
  };
  await make('/rabbits', { name: 'Metric active animal', status: 'active' });
  await make('/rabbits', { name: 'Metric junior animal', status: 'junior' });
  await make('/rabbits', { name: 'Metric sold animal', status: 'sold' });
  await make('/rabbits', { name: 'Metric external animal', status: 'active', origin: 'external' });
  await make('/litters', { code: 'METRIC-BRED', bredDate: '2090-01-01' });
  const { litter: archived } = await make('/litters', { code: 'METRIC-ARCHIVED', bredDate: '2090-01-01' });
  expect((await request.put('/api/v1/litters/' + archived.id, { headers, data: { status: 'archived' } })).ok()).toBeTruthy();
  await make('/tasks', { title: 'Metric overdue task', dueDate: '2020-01-01' });
  await make('/tasks', { title: 'Metric future task', dueDate: '2090-01-01' });
  const monthStart = new Date().toISOString().slice(0, 7) + '-01';
  await make('/finances/transactions', { type: 'income', amountCents: 800, date: monthStart, category: 'sales', description: 'Metric current income' });
  await make('/finances/transactions', { type: 'expense', amountCents: 200, date: monthStart, category: 'feed', description: 'Metric current expense' });
  await make('/finances/transactions', { type: 'income', amountCents: 900, date: '2020-01-01', category: 'sales', description: 'Metric old income' });

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In', exact: true }).click();
  const stats = page.getByRole('region', { name: 'Rabbitry statistics' });
  await expect(stats).toBeVisible();

  const herd = stats.getByRole('link', { name: /^Active herd/ });
  await expect(herd.locator('.overview-stat-value')).toHaveText('2');
  await herd.click();
  await expect(page.getByRole('button', { name: 'Clear dashboard herd filter' })).toBeVisible();
  await expect(page.getByText('Metric active animal', { exact: true })).toBeVisible();
  await expect(page.getByText('Metric junior animal', { exact: true })).toBeVisible();
  await expect(page.getByText('Metric sold animal', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Metric external animal', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear dashboard herd filter' }).click();
  await expect(page.getByText('Metric sold animal', { exact: true })).toBeVisible();

  await page.goto('/');
  const litters = stats.getByRole('link', { name: /^Active litters/ });
  await expect(litters.locator('.overview-stat-value')).toHaveText('1');
  await litters.click();
  await expect(page.getByRole('button', { name: 'Clear dashboard litters filter' })).toBeVisible();
  await expect(page.getByText('METRIC-BRED', { exact: true })).toBeVisible();
  await expect(page.getByText('METRIC-ARCHIVED', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear dashboard litters filter' }).click();
  await expect(page.getByText('METRIC-ARCHIVED', { exact: true })).toBeVisible();

  await page.goto('/');
  const tasks = stats.getByRole('link', { name: /^Tasks due/ });
  await expect(tasks.locator('.overview-stat-value')).toHaveText('1');
  await tasks.click();
  await expect(page.getByRole('button', { name: 'Clear dashboard task filter' })).toBeVisible();
  await expect(page.getByText('Metric overdue task', { exact: true })).toBeVisible();
  await expect(page.getByText('Metric future task', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear dashboard task filter' }).click();
  await expect(page.getByText('Metric future task', { exact: true })).toBeVisible();

  await page.goto('/');
  await stats.getByRole('link', { name: /^Net income this month/ }).click();
  await expect(page.getByRole('button', { name: 'Clear dashboard finance filter' })).toBeVisible();
  await expect(page.getByText('Metric current income', { exact: true })).toBeVisible();
  await expect(page.getByText('Metric current expense', { exact: true })).toBeVisible();
  await expect(page.getByText('Metric old income', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear dashboard finance filter' }).click();
  await expect(page.getByText('Metric old income', { exact: true })).toBeVisible();
});

test('the dashboard Active Herd scopes counts and pages before applying explicit filters', async ({ page, request }, info) => {
  const runId = randomUUID();
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `metric-paged-herd-${info.project.name}-${runId}@example.test`,
    password: 'fixture-only-password', ownerName: 'Metric Herd fixture', rabbitryName: `Herd ${runId}`, seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const records = [
    ...Array.from({ length: 27 }, (_, i) => ({ name: `A sold ${i + 1}`, status: 'sold', origin: 'born_here', sex: 'buck' })),
    ...Array.from({ length: 25 }, (_, i) => ({ name: `B external ${i + 1}`, status: 'active', origin: 'external', sex: 'doe' })),
    ...Array.from({ length: 52 }, (_, i) => ({
      name: `Z qualifying ${i + 1}`,
      status: ['active', 'junior', 'for_sale'][i % 3],
      origin: 'born_here',
      sex: i % 2 ? 'doe' : 'buck',
    })),
  ];
  for (let first = 0; first < records.length; first += 8) {
    for (const response of await Promise.all(records.slice(first, first + 8).map((data) =>
      request.post('/api/v1/rabbits', { headers, data })))) {
      expect(response.status()).toBe(201);
    }
  }
  // Even an explicit ancestor toggle sent to the API cannot widen the dashboard cohort.
  const scoped = await request.get('/api/v1/rabbits/herd-page?scope=active-herd&includeExternal=true&page=2', { headers });
  expect(scoped.ok()).toBeTruthy();
  const result = await scoped.json();
  expect(result).toMatchObject({ page: 2, pages: 2, total: 52 });
  expect(result.items.map((record: { name: string }) => record.name)).toEqual(
    ['Z qualifying 49', 'Z qualifying 50', 'Z qualifying 51', 'Z qualifying 52']);

  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/');
  const stats = page.getByRole('region', { name: 'Rabbitry statistics' });
  const link = stats.getByRole('link', { name: /^Active herd/ });
  await expect(link.locator('.overview-stat-value')).toHaveText('52');
  await link.click();
  await expect(page.getByText('Showing 48 of 52 animals')).toBeVisible();
  await expect(page.getByText('Z qualifying 1', { exact: true })).toBeVisible();
  await expect(page.getByText('A sold 1', { exact: true })).toHaveCount(0);
  await expect(page.getByText('B external 1', { exact: true })).toHaveCount(0);
  const ancestors = page.getByRole('checkbox', { name: 'Show pedigree-only ancestors' });
  await expect(ancestors).toBeDisabled();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Showing 4 of 52 animals')).toBeVisible();
  await expect(page.getByText('Z qualifying 52', { exact: true })).toBeVisible();
  await expect(page.getByText('Z qualifying 1', { exact: true })).toHaveCount(0);

  await page.getByRole('combobox', { name: 'Filter by sex' }).selectOption('doe');
  await expect(page.getByText('Showing 26 of 26 animals')).toBeVisible();
  await expect(page.getByText('Z qualifying 1', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Z qualifying 2', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Filter by status' }).selectOption('sold');
  await expect(page.getByText('Showing 0 of 0 animals')).toBeVisible();

  await page.getByRole('combobox', { name: 'Filter by sex' }).selectOption('buck');
  await page.getByRole('button', { name: 'Clear dashboard herd filter' }).click();
  await expect(page.getByText('Showing 27 of 27 animals')).toBeVisible();
  await expect(page.getByText('A sold 1', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter by status' })).toHaveValue('sold');
  await expect(page.getByRole('combobox', { name: 'Filter by sex' })).toHaveValue('buck');
  await expect(ancestors).toBeEnabled();
});
