import { expect, test } from '@playwright/test';

test('an unknown address is preserved and support can copy only the public path', async ({ page }) => {
  await page.goto('/retired-dashboard?reset_token=fixture-only#private-details');
  const title = page.getByRole('heading', { level: 1, name: 'Page not found' });
  await expect(title).toBeFocused();
  await expect(page).toHaveURL(/retired-dashboard\?reset_token=fixture-only#private-details$/);
  await page.getByText('Page path for support', { exact: true }).click();
  await expect(page.locator('code')).toHaveText('/retired-dashboard');
  await expect(page.getByText('fixture-only', { exact: false })).toHaveCount(0);
  await page.getByRole('link', { name: 'Help Center' }).click();
  await expect(page).toHaveURL(/\/help$/);
});

test('malformed private share links never put tokens in the support path', async ({ page }) => {
  await page.goto('/transfer/fixture-private-key/extra');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByText('Page path for support', { exact: true }).click();
  await expect(page.locator('code')).toHaveText('/transfer/[redacted]/[redacted]');
});
