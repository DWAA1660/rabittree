import { expect, test, type Page } from '@playwright/test';

async function checkAuthFocus(page: Page) {
  let resetRequests = 0;
  await page.route('**/api/v1/auth/password-reset/request', (route) => {
    resetRequests += 1;
    return route.fulfill({ status: 500, body: 'Unexpected request in focus fixture' });
  });
  await page.goto('/auth?mode=login');
  const loginHeading = page.getByRole('heading', { name: 'Welcome back' });
  const forgotHeading = page.getByRole('heading', { name: 'Forgot your password?' });
  const forgot = page.getByRole('button', { name: 'Forgot password?' });
  const signInMode = page.getByRole('button', { name: 'Sign In', exact: true, pressed: true });
  const email = page.getByRole('textbox', { name: 'Email Address' });
  await expect(loginHeading).toBeVisible();
  await expect(loginHeading).not.toBeFocused();

  await signInMode.focus();
  await page.keyboard.press('Enter');
  await expect(signInMode).toBeFocused();

  await forgot.focus();
  await page.keyboard.press('Enter');
  await expect(forgotHeading).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(email).toBeFocused();

  await page.getByRole('button', { name: 'Back to sign in' }).focus();
  await page.keyboard.press('Space');
  await expect(loginHeading).toBeFocused();
  await expect(page).toHaveURL(/mode=login/);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Create Account' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(signInMode).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(email).toBeFocused();
  expect(resetRequests).toBe(0);
}

test('auth mode change moves keyboard focus to the new form heading', async ({ page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });
  await checkAuthFocus(page);
});

for (const [width, height] of [[640, 320], [1024, 768]]) {
  test(`auth focus remains reachable at ${width} by ${height}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Extra viewport coverage runs once.');
    await page.setViewportSize({ width, height });
    await checkAuthFocus(page);
  });
}
