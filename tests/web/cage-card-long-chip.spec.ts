import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('long cage-card selection label wraps inside its chip and still prints with another selection', async ({ page, request }, info) => {
  const runId = randomUUID();
  const email = `long-cage-chip-${info.project.name}-${runId}@example.test`;
  const password = 'fixture-only-password';
  const long = 'LongAnimalNameWithoutWordBreaks'.repeat(2);
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Chip fixture', rabbitryName: `Chip fixture ${runId}`, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await registration.json()).token };
  for (const name of [long, 'Short animal']) {
    const added = await request.post('/api/v1/rabbits', { headers, data: { name, sex: 'buck' } });
    expect(added.status()).toBe(201);
  }
  await page.addInitScript(() => {
    window.print = () => {
      const count = document.querySelectorAll('[data-print-sheet] img[src^="data:image/png"]').length;
      document.documentElement.setAttribute('data-fixture-printed-qr-count', String(count));
    };
  });
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/cage-cards');
  const selection = page.getByRole('region', { name: 'Select cage cards' });
  const chip = selection.getByRole('button', { name: long, exact: true });
  await expect(chip).toBeVisible();
  const fit = await chip.evaluate((button) => {
    const panel = button.closest('section')!.getBoundingClientRect();
    const buttonBounds = button.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(button);
    const labelBounds = text.getBoundingClientRect();
    return buttonBounds.left >= panel.left && buttonBounds.right <= Math.min(innerWidth, panel.right) &&
      labelBounds.left >= buttonBounds.left && labelBounds.right <= buttonBounds.right;
  });
  expect(fit).toBe(true);

  await selection.getByRole('button', { name: 'Deselect all' }).click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await selection.getByRole('button', { name: 'Short animal', exact: true }).click();
  await expect(page.locator('[data-print-sheet] .cage-card-grid > div')).toHaveCount(2);
  await page.getByRole('button', { name: 'Print 2 Cage Cards', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-fixture-printed-qr-count', '2');
});
