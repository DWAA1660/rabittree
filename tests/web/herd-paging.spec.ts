import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('Herd pages a large account without loading parent choices and keeps staged selection through search', async ({ page, request }, info) => {
  const runId = randomUUID();
  const email = `herd-paging-${info.project.name}-${runId}@example.test`;
  const password = 'fixture-only-password';
  const registered = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Herd Paging', rabbitryName: `Herd ${runId}`, seedDemo: false,
  } });
  expect(registered.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  const requested: string[] = [];
  page.on('request', (req) => { requested.push(new URL(req.url()).pathname); });
  const animal = (n: number) => ({
    id: `animal-${n}`, name: `Fixture ${n}`, tattoo: `TAG${n}`, cage: `C${n}`,
    species: 'rabbit', sex: 'buck', status: 'active', origin: 'born_here', prefix: '', breed: 'Holland Lop',
  });
  await page.route('**/api/v1/rabbits/herd-page?*', async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const current = Number(query.get('page') || 1);
    const filter = query.get('q');
    const records = filter ? [animal(3999)] : Array.from({ length: 48 }, (_, i) => animal((current - 1) * 48 + i + 1));
    await route.fulfill({ json: { items: records, page: current, pages: filter ? 1 : 84, total: filter ? 1 : 4000, hasCavies: false } });
  });
  await page.route('**/api/v1/rabbits/herd-parent-choices', (route) => route.fulfill({ json: [animal(4000)] }));
  await page.goto('/rabbits');
  await expect(page.getByText('Showing 48 of 4000 animals')).toBeVisible();
  expect(requested).not.toContain('/api/v1/rabbits');
  expect(requested).not.toContain('/api/v1/rabbits/herd-parent-choices');

  await page.getByRole('button', { name: 'Select animals', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Select Fixture 1 (#TAG1)', exact: true }).check();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Page 2 of 84')).toBeVisible();
  await expect(page.getByText('1 selected (up to 50)')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Select Fixture 49 (#TAG49)', exact: true }).check();
  await page.getByPlaceholder('Search name, tattoo, breed, variety, cage...').fill('3999');
  await expect(page.getByText('Showing 1 of 1 animals')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Select Fixture 3999 (#TAG3999)', exact: true })).toBeVisible();
  await expect(page.getByText('2 selected (up to 50)')).toBeVisible();

  await page.getByRole('button', { name: 'Add Rabbit', exact: true }).first().click();
  await expect.poll(() => requested.filter((p) => p === '/api/v1/rabbits/herd-parent-choices').length).toBe(1);
  expect(requested).not.toContain('/api/v1/rabbits');
});
