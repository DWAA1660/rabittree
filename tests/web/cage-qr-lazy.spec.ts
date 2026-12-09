import { expect, test } from '@playwright/test';
import jsQR from 'jsqr';

test('a large herd encodes only the active preview, then prints every selected QR', async ({ page, request }, info) => {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `cage-lazy-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Cage fixture', rabbitryName: 'Cage fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const animal = await request.post('/api/v1/rabbits', {
    headers: { Authorization: `Bearer ${token}` }, data: { name: 'Fixture rabbit', tattoo: 'FIXTURE' },
  });
  expect(animal.status()).toBe(201);
  const sample = await animal.json();
  const herd = Array.from({ length: 80 }, (_, index) => ({
    ...sample, id: `fixture-qr-${index + 1}`, name: `Fixture rabbit ${index + 1}`, tattoo: `FIXTURE-${index + 1}`,
  }));
  await page.route('**/api/v1/rabbits', (route) => route.fulfill({ json: herd }));
  await page.addInitScript((fixtureToken) => {
    localStorage.setItem('rabbittree_token', fixtureToken);
    const fixture = Object.assign(window, { qrEncodes: 0, qrPrinted: 0, qrPrintCalls: 0 });
    window.print = () => {
      fixture.qrPrintCalls++;
      fixture.qrPrinted = document.querySelectorAll('[data-print-sheet] img[src^="data:image/png"]').length;
    };
    const original = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (this.width === 140 && this.height === 140) fixture.qrEncodes++;
      return original.apply(this, args);
    };
  }, token);

  await page.goto('/cage-cards');
  await expect(page.getByRole('button', { name: 'Select entire herd (80)' })).toBeEnabled();
  const count = () => page.evaluate(() => (window as unknown as { qrEncodes: number }).qrEncodes);
  await expect.poll(count).toBe(4);
  await expect(page.getByRole('img', { name: /^QR Fixture rabbit / })).toHaveCount(4);
  await page.getByRole('button', { name: 'Next sheet' }).click();
  await expect.poll(count).toBe(8);
  await page.getByRole('button', { name: 'Previous sheet' }).click();
  await expect(page.getByRole('img', { name: 'QR Fixture rabbit 1', exact: true })).toBeVisible();
  expect(await count()).toBe(8);

  await page.getByRole('button', { name: 'Print 80 Cage Cards', exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const fixture = window as unknown as { qrPrintCalls: number; qrPrinted: number };
    return [fixture.qrPrintCalls, fixture.qrPrinted];
  })).toEqual([1, 80]);
  expect(await count()).toBe(80);
  for (const index of [1, 40, 80]) {
    const data = await page.locator(`[data-print-sheet] img[alt="QR Fixture rabbit ${index}"]`).evaluate(async (element) => {
      const image = element as HTMLImageElement;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return [canvas.width, canvas.height, Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data)] as const;
    });
    const decoded = jsQR(Uint8ClampedArray.from(data[2]), data[0], data[1]);
    expect(decoded?.data).toMatch(new RegExp(`/rabbits/fixture-qr-${index}$`));
  }
});
