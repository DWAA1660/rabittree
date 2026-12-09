import { expect, test } from '@playwright/test';

test('transfer photo has a named modal, keyboard return, and a reachable landscape close', async ({ page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });
  const caption = 'Fixture caption ' + 'long-caption-'.repeat(160);
  const photo = {
    photoUrl: '/fixture-transfer-photo.svg',
    takenDate: '2026-11-12',
    ageLabel: '12 weeks',
    tag: 'growth',
    caption,
  };
  await page.route('**/fixture-transfer-photo.svg', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600"><rect width="480" height="600" fill="#325949"/></svg>',
  }));
  await page.route('**/api/v1/public/transfers/fixture-transfer-only', (route) => route.fulfill({ json: {
    transfer: {
      id: 'fixture-transfer', transferToken: 'fixture-transfer-only',
      rabbitName: 'Fixture rabbit', rabbitBreed: 'Fixture breed', rabbitSex: 'doe',
      sellerSlug: 'fixture-seller', sellerRabbitryName: 'Fixture rabbitry',
      sellerOwnerName: 'Fixture owner', status: 'pending', ancestorsCount: 0,
      createdAt: '2026-11-12T00:00:00.000Z',
    },
    tree: null, analysis: null, photos: [photo], isSeller: false, canAccept: false,
  } }));
  await page.goto('/transfer/fixture-transfer-only');
  const thumbnail = page.getByRole('button', { name: 'Preview photo 1, 2026-11-12' });
  const dialog = page.getByRole('dialog', { name: 'Photo preview' });
  const close = dialog.getByRole('button', { name: 'Close preview' });

  await thumbnail.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('region', { name: 'Photo and caption' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(thumbnail).toBeFocused();

  await page.keyboard.press('Space');
  await expect(dialog).toBeVisible();
  await close.click();
  await expect(thumbnail).toBeFocused();

  await page.setViewportSize({ width: 640, height: 260 });
  if (info.project.use.hasTouch) await thumbnail.tap();
  else await thumbnail.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Transfer photo: growth' })).toBeVisible();
  await expect(dialog.locator('figcaption')).toContainText(caption);
  const closeBounds = await close.boundingBox();
  expect(closeBounds).not.toBeNull();
  expect(closeBounds!.y).toBeGreaterThanOrEqual(0);
  expect(closeBounds!.y + closeBounds!.height).toBeLessThanOrEqual(260);
  expect(await dialog.getByRole('region').evaluate((region) => region.scrollHeight > region.clientHeight)).toBeTruthy();
  if (info.project.use.hasTouch) await close.tap();
  else await close.click();
  await expect(dialog).toBeHidden();
  await expect(thumbnail).toBeFocused();
});
