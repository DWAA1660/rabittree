import { expect, test } from '@playwright/test';

const firstLink = 'A'.repeat(43);
const latestLink = 'B'.repeat(43);
const testPassword = 'synthetic-test-password';

test('password recovery stays generic and links back to sign-in', async ({ page }) => {
  let requestedEmail: unknown;
  await page.route('**/api/v1/auth/password-reset/request', async (route) => {
    requestedEmail = route.request().postDataJSON().email;
    await route.fulfill({ status: 202, json: { ok: true } });
  });
  await page.goto('/auth?mode=login');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email Address').fill('qa@example.invalid');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toContainText('If an account uses that address');
  expect(requestedEmail).toBe('qa@example.invalid');
});

test('a fresh recovery link replaces an old link in the same tab', async ({ page }) => {
  const attempts: unknown[] = [];
  await page.route('**/api/v1/auth/password-reset/complete', async (route) => {
    const data = route.request().postDataJSON();
    attempts.push(data.token);
    if (data.token === latestLink) {
      await route.fulfill({ status: 200, json: { ok: true } });
    } else {
      await route.fulfill({ status: 400, json: { error: 'This reset link has expired or was already used. Request a new one.' } });
    }
  });

  await page.goto('/auth?mode=reset#token=' + firstLink);
  await expect(page).toHaveURL(/mode=reset$/);
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByLabel('Confirm Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByRole('alert')).toContainText('has expired');
  await expect(page.getByRole('button', { name: 'Request a new link' })).toBeVisible();

  await page.evaluate(token => { window.location.hash = 'token=' + token; }, latestLink);
  await expect(page).toHaveURL(/mode=reset$/);
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByLabel('Confirm Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByRole('status')).toContainText('Your password has been updated');
  await expect(page).toHaveURL(/mode=login$/);
  expect(attempts).toEqual([firstLink, latestLink]);
});
