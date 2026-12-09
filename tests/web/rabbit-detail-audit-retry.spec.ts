import { expect, test } from '@playwright/test';

test('rabbit profiles distinguish unavailable from missing while switching records', async ({ page, request }, info) => {
  const email = `rabbit-detail-retry-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Fixture breeder', rabbitryName: 'Profile fixture', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const headers = { Authorization: `Bearer ${(await registration.json()).token}` };
  async function rabbit(name: string, tattoo: string) {
    const res = await request.post('/api/v1/rabbits', { headers, data: {
      name, tattoo, species: 'rabbit', sex: 'buck', breed: 'Holland Lop', status: 'active', dob: '2026-05-12',
    }});
    expect(res.status()).toBe(201);
    const payload = await res.json();
    return (payload.rabbit ?? payload).id as string;
  }
  const first = await rabbit('Alder Fixture', 'RF1');
  const second = await rabbit('Birch Fixture', 'RF2');
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/rabbits/${first}`);
  await expect(page.getByRole('heading', { name: 'Alder Fixture' })).toBeVisible();
  let attempt = 0;
  await page.route(`**/api/v1/rabbits/${second}`, (route) => ++attempt === 1
    ? route.fulfill({ status: 503, json: { error: 'Fixture interrupted request' } }) : route.continue());
  await page.getByRole('link', { name: 'Back to Herd' }).click();
  await page.getByRole('link', { name: /Birch Fixture/ }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load this rabbit profile.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Alder Fixture' })).toHaveCount(0);
  await expect(page.getByText('Rabbit profile not found')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry rabbit profile' }).click();
  await expect(page.getByRole('heading', { name: 'Birch Fixture' })).toBeVisible();
  await page.goto('/rabbits/rab_missing_fixture');
  await expect(page.getByRole('heading', { name: 'Rabbit profile not found' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry rabbit profile' })).toHaveCount(0);
});
