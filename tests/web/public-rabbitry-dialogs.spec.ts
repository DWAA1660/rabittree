import { expect, test } from '@playwright/test';

test('public profile dialogs contain keyboard focus and restore their triggers without sending', async ({ page }, info) => {
  let enquiries = 0;
  const id = 'rt-ui-dialogs';
  const rabbitry = { userId: 'fixture-breeder', name: 'Keyboard fixture', slug: 'keyboard-fixture', rabbitreeNumber: id,
    prefix: '', arbaNumber: '', ownerName: 'Fixture owner', location: 'Fixture Town', email: '', phone: '',
    bio: '', weightUnit: 'lb', currency: 'USD', followersCount: 0, breeds: [] };
  await page.route(/\/api\/v1\/public\/(?:rabbitry\/keyboard-fixture|rabbitree-number\/rt-ui-dialogs)(?:\/inquire)?$/, route => {
    if (route.request().method() === 'POST') {
      enquiries += 1;
      return route.abort();
    }
    return route.fulfill({ json: { rabbitry, availableRabbits: [], posts: [] } });
  });
  await page.goto(info.project.name === 'tablet' ? '/rt/' + id : '/r/keyboard-fixture');
  await expect(page.getByRole('heading', { level: 1, name: rabbitry.name })).toBeVisible();
  const opener = page.getByRole('button', { name: 'Message Rabbitry' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Message Keyboard fixture' });
  const close = dialog.getByRole('button', { name: 'Close message' });
  const field = dialog.getByRole('textbox', { name: 'Your name', exact: true });
  await expect(field).toBeFocused();
  expect(await field.evaluate((element: HTMLInputElement) =>
    Array.from(element.labels ?? [], label => label.textContent?.trim()))).toContain('Your Name *');
  for (const label of ['Email', 'Phone', 'Message']) await expect(dialog.getByRole('textbox', { name: label })).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();

  const waitlist = page.getByRole('button', { name: 'Send Waitlist Inquiry' });
  await waitlist.click();
  await expect(dialog.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(/waitlist/);
  await close.click();
  await expect(waitlist).toBeFocused();

  const qr = page.getByRole('button', { name: 'QR Code', exact: true });
  await qr.focus();
  await page.keyboard.press('Enter');
  const qrDialog = page.getByRole('dialog', { name: 'Keyboard fixture — RabbitTree QR' });
  const qrClose = qrDialog.getByRole('button', { name: 'Close QR code' });
  await expect(qrClose).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(qrDialog.getByRole('link', { name: 'Open', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(qrClose).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(qrDialog).toHaveCount(0);
  await expect(qr).toBeFocused();
  expect(enquiries).toBe(0);
});

test('keeps both profile dialogs scrollable and controls reachable in a short viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 270 });
  await page.route('**/api/v1/public/rabbitry/keyboard-fixture', route => route.fulfill({
    json: { rabbitry: { userId: 'fixture-breeder', name: 'Keyboard fixture', slug: 'keyboard-fixture',
      ownerName: 'Fixture owner', location: 'Fixture Town', weightUnit: 'lb', currency: 'USD' }, availableRabbits: [] },
  }));
  await page.goto('/r/keyboard-fixture');
  const checkFits = (dialog: import('@playwright/test').Locator) => dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth &&
      element.scrollWidth <= element.clientWidth && element.scrollHeight > element.clientHeight;
  });
  await page.getByRole('button', { name: 'Message Rabbitry' }).click();
  const message = page.getByRole('dialog', { name: 'Message Keyboard fixture' });
  await expect.poll(() => checkFits(message)).toBe(true);
  await message.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(message).toHaveCount(0);
  await page.getByRole('button', { name: 'QR Code', exact: true }).click();
  const qr = page.getByRole('dialog', { name: 'Keyboard fixture — RabbitTree QR' });
  await expect.poll(() => checkFits(qr)).toBe(true);
  const save = qr.getByRole('button', { name: 'Save QR PNG' });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(qr).toHaveCount(0);
});
