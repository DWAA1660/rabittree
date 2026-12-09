import { expect, test } from '@playwright/test';

test('listing editor keeps keyboard focus, restores its opener and retains an unpublished draft', async ({ page, request }, info) => {
  const email = `listing-keyboard-${info.project.name}@example.test`;
  const password = 'synthetic-local-password';
  const created = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Listing keyboard fixture', rabbitryName: 'Fixture rabbitry', seedDemo: false },
  });
  expect(created.status()).toBe(201);
  const { token } = await created.json();
  const animal = await request.post('/api/v1/rabbits', {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: 'Keyboard fixture animal', breed: 'Rex', sex: 'doe' },
  });
  expect(animal.status()).toBe(201);
  const { id } = await animal.json();
  let listingWrites = 0;
  await page.route(`**/api/v1/rabbits/${id}`, async route => {
    if (['PUT', 'PATCH', 'POST'].includes(route.request().method())) {
      ++listingWrites;
      return route.abort();
    }
    return route.continue();
  });
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/marketplace');
  const trigger = page.getByRole('button', { name: 'List an animal', exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'List Rabbit on For-Sale Marketplace' });
  const close = dialog.getByRole('button', { name: 'Close listing editor' });
  await expect(close).toBeFocused();
  const herd = dialog.getByLabel('Select Rabbit from Your Herd');
  await expect(herd).toBeEnabled();
  await herd.selectOption(id);
  const publish = dialog.getByRole('button', { name: 'Publish Sale Listing' });
  await expect(publish).toBeEnabled();
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(publish).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();

  const draft = dialog.getByPlaceholder(/Temperament, show potential/);
  await draft.fill('Keyboard-only fixture draft');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByText(/Unfinished listing restored/)).toBeVisible();
  await expect(draft).toHaveValue('Keyboard-only fixture draft');
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(listingWrites).toBe(0);
});
