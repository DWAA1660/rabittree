import { expect, test, type Page } from '@playwright/test';

async function noHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}

test('public landing and the Marketplace fit and expose navigation', async ({ page }) => {
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await noHorizontalOverflow(page);
  await page.goto('/marketplace');
  await expect(page.getByRole('heading', { name: 'Marketplace', exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('Search breed, color, rabbitry, city...')).toBeVisible();
  await noHorizontalOverflow(page);
});

test('sign-in, route planner and pedigree import fit the viewport', async ({ page, request }, info) => {
  const email = `wright-${info.project.name}@example.test`;
  const response = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Test Breeder',
    rabbitryName: `Test ${info.project.name}`, seedDemo: false,
  }});
  expect(response.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await noHorizontalOverflow(page);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  await page.goto('/deliveries');
  await page.getByRole('button', { name: 'Plan route', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Plan route', exact: true })).toBeVisible();
  const create = page.getByRole('button', { name: 'Create route', exact: true });
  await create.scrollIntoViewIfNeeded();
  await expect(create).toBeInViewport();
  await noHorizontalOverflow(page);
  await page.goto('/ocr-import');
  await expect(page.getByRole('heading', { name: 'Import Pedigrees', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Choose File/ })).toBeVisible();
  await noHorizontalOverflow(page);
});

test('installed shell can cold-start offline and does not cache API responses', async ({ page, context, request }, info) => {
  test.skip(info.project.name !== 'phone', 'One cold-start fixture is enough.');
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const health = await page.evaluate(async () => {
    const res = await fetch('/api/v1/healthcheck');
    return res.ok && !(await caches.match('/api/v1/healthcheck'));
  });
  expect(health).toBe(true);
  const email = 'offline-barn@example.test';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Test Breeder',
    rabbitryName: 'Offline Barn', seedDemo: true,
  } });
  expect(signup.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/rabbits');
  await expect(page.getByText('Bramble', { exact: false }).first()).toBeVisible();
  await context.setOffline(true);
  // A new page, not a screen left open while online.
  const offline = await context.newPage();
  await offline.goto('/rabbits');
  await expect(offline.getByRole('heading', { name: 'Herd', exact: true })).toBeVisible();
  await expect(offline.getByText('Bramble', { exact: false }).first()).toBeVisible();
});

test('help links lead to stable, distinct guides on a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Guide links do not change with viewport.');
  await page.goto('/help#guide-rabbits-detail');
  await expect(page.locator('#guide-rabbits-detail')).toContainText('Rabbit Profile');
  await expect(page.locator('#guide-rabbits')).toContainText('Herd Directory');
  await expect(page.locator('#guide-rabbits-detail')).toBeInViewport();
  await page.goto('/help#install');
  await expect(page.getByRole('heading', { name: 'Install or update RabbitTree' })).toBeInViewport();
});
