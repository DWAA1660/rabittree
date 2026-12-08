import { expect, test } from '@playwright/test';

test('route planner supports combobox keyboard navigation, current results and pointer selection', async ({ page, request }, info) => {
  const email = `place-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Place Test',
    rabbitryName: `Place ${info.project.name}`, seedDemo: false,
  } });
  expect(response.status()).toBe(201);

  await page.route('**/api/v1/geo/search?*', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const names = params.get('kind') === 'address'
      ? ['Park County Fairgrounds, Cody, Wyoming']
      : params.get('q') === 'Boul' ? ['Boulder, Colorado', 'Boulder City, Nevada'] : ['Cody, Wyoming'];
    await route.fulfill({ json: names.map((label) => ({ label, secondary: 'Verified result', lat: 40, lon: -104 })) });
  });
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  await page.goto('/deliveries');
  await page.getByRole('button', { name: 'Plan route', exact: true }).click();
  const start = page.getByRole('combobox', { name: 'Start town' });
  const end = page.getByRole('combobox', { name: 'Destination town' });
  const list = page.getByRole('listbox', { name: 'Verified places' });

  await start.fill('Boul');
  await expect(list.getByRole('option')).toHaveCount(2);
  await expect(page.getByText('2 verified matches available.', { exact: true })).toHaveAttribute('role', 'status');
  await expect(start).toHaveAttribute('aria-controls', (await list.getAttribute('id'))!);

  await start.press('ArrowDown');
  const first = list.getByRole('option', { name: /^Boulder, Colorado/ });
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(start).toHaveAttribute('aria-activedescendant', (await first.getAttribute('id'))!);
  await start.press('ArrowUp');
  const second = list.getByRole('option', { name: /^Boulder City/ });
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await start.press('Escape');
  await expect(start).toHaveValue('Boul');
  await expect(start).toBeFocused();
  await expect(start).toHaveAttribute('aria-expanded', 'false');
  await expect(list).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Plan route', exact: true })).toBeVisible();
  await start.press('ArrowUp');
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await start.press('Enter');
  await expect(start).toHaveValue('Boulder City, Nevada');
  await expect(start).toBeFocused();
  await expect(page.getByText('Place verified.', { exact: true })).toHaveAttribute('role', 'status');

  await end.fill('Boul');
  await expect(list.getByRole('option')).toHaveCount(2);
  await end.fill('Cod');
  await expect(first).toHaveCount(0);
  const cody = list.getByRole('option', { name: /^Cody, Wyoming/ });
  await expect(cody).toBeVisible();
  if (info.project.use.hasTouch) await cody.tap();
  else await cody.click();
  await expect(end).toHaveValue('Cody, Wyoming');
  await expect(list).toHaveCount(0);
  await expect(page.getByText('Place verified.', { exact: true })).toHaveCount(2);

  const stop = page.getByRole('combobox', { name: 'Search & click town...' });
  await stop.fill('Cod');
  await list.getByRole('option', { name: /^Cody, Wyoming/ }).click();
  const venue = page.getByRole('combobox', { name: 'Search street, fairgrounds, expo center, Tractor Supply...' });
  await venue.focus();
  await page.getByRole('button', { name: 'Fairgrounds', exact: true }).click();
  await expect(venue).toBeFocused();
  await expect(list.getByRole('option', { name: /^Park County Fairgrounds/ })).toBeVisible();
  await venue.press('ArrowDown');
  await venue.press('Enter');
  await expect(venue).toHaveValue('Park County Fairgrounds, Cody, Wyoming');
  await expect(page.getByText('Place verified.', { exact: true })).toHaveCount(4);
});
