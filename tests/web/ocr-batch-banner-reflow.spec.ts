import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('batch pedigree confirmation keeps the full imported name and profile action visible', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name),
    'Desktop covers the full matrix; mobile Chromium repeats the two smallest portraits.');
  const id = randomUUID();
  const registration = await request.post('/api/v1/auth/register', {
    data: { email: `ocr-batch-${id}@example.test`, password: 'fixture-only-password',
      ownerName: 'OCR fixture owner', rabbitryName: `OCR batch ${id}`, seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  await page.addInitScript(token => localStorage.setItem('rabbittree_token', token), (await registration.json()).token);
  await page.goto('/ocr-import');
  await expect(page.getByRole('heading', { name: /Upload Any Pedigree/ })).toBeVisible();
  await page.getByRole('checkbox', { name: /Batch mode/ }).check();
  await page.locator('input[type=file][accept*="application/pdf"]').setInputFiles({
    name: 'fixture.txt', mimeType: 'text/plain',
    buffer: Buffer.from('Name: Fixture Rabbit\nBreed: Holland Lop\nEar Tattoo: BANNER-1'),
  });
  const longName = 'LongTattooFreePedigreeAnimalWithCustomName'.repeat(2);
  await page.getByRole('textbox', { name: /Rabbit Name/ }).fill(longName);
  const response = page.waitForResponse(result =>
    new URL(result.url()).pathname === '/api/v1/pedigrees/import' && result.request().method() === 'POST');
  await page.getByRole('button', { name: 'Import 1 Rabbit Into Barn' }).click();
  const saved = await response;
  expect(saved.ok()).toBe(true);
  const rabbit = await saved.json();
  expect(rabbit.name).toBe(longName);

  const name = page.getByText(longName, { exact: true });
  const openProfile = page.getByRole('button', { name: /View Profile/ });
  await expect(name).toBeVisible();
  const sizes = [[320, 568], [390, 844], [568, 320], [640, 360], [768, 1024], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes.filter(([w]) => info.project.name === 'desktop' || w < 400)) {
    await page.setViewportSize({ width, height });
    await openProfile.evaluate(button => button.scrollIntoView({ block: 'center' }));
    const bounds = await name.evaluate(element => {
      const banner = element.parentElement!.parentElement!.parentElement!;
      const card = banner.getBoundingClientRect();
      const action = banner.querySelector('button')!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      return { cardLeft: card.left, cardRight: card.right, actionLeft: action.left, actionRight: action.right,
        lines: Array.from(range.getClientRects(), line => ({ left: line.left, right: line.right })) };
    });
    expect(bounds.lines.length).toBeGreaterThan(0);
    for (const line of bounds.lines) {
      expect(line.left).toBeGreaterThanOrEqual(bounds.cardLeft);
      expect(line.right, `name at ${width}×${height}`).toBeLessThanOrEqual(Math.min(width, bounds.cardRight) + 1);
    }
    expect(bounds.actionLeft).toBeGreaterThanOrEqual(bounds.cardLeft);
    expect(bounds.actionRight).toBeLessThanOrEqual(Math.min(width, bounds.cardRight) + 1);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await openProfile.click();
  await expect(page).toHaveURL(new RegExp(`/rabbits/${rabbit.id}$`));
});
