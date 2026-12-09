import { expect, test } from '@playwright/test';

test('one failed cage QR does not hide other cards, requires explicit print review, and can retry', async ({ page, request }, info) => {
  await page.addInitScript(() => {
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    let fail = true;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (fail && this.width === 140 && this.height === 140) {
        fail = false;
        throw new Error('Synthetic cage QR encoding failure');
      }
      return toDataURL.apply(this, args);
    };
  });
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `cage-qr-recovery-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'QR fixture', rabbitryName: 'QR fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  for (const [name, tattoo] of [['Bluebell', 'QR-FIXTURE-A'], ['Dottie', 'QR-FIXTURE-B']]) {
    const response = await request.post('/api/v1/rabbits', {
      headers: { Authorization: `Bearer ${token}` }, data: { name, tattoo },
    });
    expect(response.status()).toBe(201);
  }
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto('/cage-cards');
  await page.getByRole('button', { name: 'Select entire herd (2)' }).click();
  await expect(page.getByRole('img', { name: /^QR / })).toHaveCount(1);
  const retry = page.getByRole('button', { name: /^Retry QR for / });
  await expect(retry).toHaveCount(1);
  const failed = (await retry.innerText()).replace('Retry QR for ', '').trim();
  await expect(page.getByText(`QR unavailable for ${failed}`)).toBeVisible();
  const print = page.getByRole('button', { name: 'Print 2 Cage Cards', exact: true });
  await print.click();
  const review = page.getByRole('dialog', { name: 'Print without some QR codes?' });
  await expect(review).toContainText(failed);
  await expect(review.getByRole('button', { name: 'Print anyway without missing QR codes' })).toBeEnabled();
  await review.getByRole('button', { name: 'Cancel' }).click();
  await expect(review).not.toBeVisible();
  await expect(print).toBeFocused();
  await retry.click();
  await expect(page.getByRole('img', { name: /^QR / })).toHaveCount(2);
  await expect(retry).toHaveCount(0);
  await expect(print).toBeEnabled();
});
