import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('a long custom breed keeps the preview action readable and usable', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name),
    'The explicit matrix covers all widths in desktop Chromium and checks the two phone portraits in its mobile context.');

  const id = randomUUID();
  const registration = await request.post('/api/v1/auth/register', {
    data: { email: `ocr-breed-${id}@example.test`, password: 'fixture-only-password',
      ownerName: 'OCR fixture owner', rabbitryName: `OCR breed ${id}`, seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  await page.addInitScript(token => localStorage.setItem('rabbittree_token', token), (await registration.json()).token);
  await page.goto('/ocr-import');
  await expect(page.getByRole('heading', { name: /Upload Any Pedigree/ })).toBeVisible();
  await page.locator('input[type=file][accept*="application/pdf"]').setInputFiles({
    name: 'fixture.txt', mimeType: 'text/plain',
    buffer: Buffer.from('Name: Fixture Rabbit\nBreed: Holland Lop\nEar Tattoo: REFLOW-1'),
  });

  const heading = page.getByRole('heading', { name: /Live Preview Before Importing/ });
  await expect(heading).toBeVisible();
  const breed = page.locator('input[list="ocr-arba-breeds"]');
  await page.getByRole('button', { name: 'All Slots' }).click();
  const sire = page.getByRole('button', { name: /^Sire \(Father\)/ });
  await sire.click();
  await page.getByRole('textbox', { name: /Rabbit Name/ }).fill('Fixture Sire');
  await breed.fill('');
  await page.getByRole('button', { name: 'Back to Subject' }).click();

  const longBreed = 'LongCustomCrossBreedWithoutSeparators'.repeat(2);
  await breed.fill(longBreed);
  const action = page.getByRole('button', { name: `Fill “${longBreed}” to Empty Breeds`, exact: true });
  const sizes = [[320, 568], [390, 844], [568, 320], [640, 360], [768, 1024], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes.filter(([w]) => info.project.name === 'desktop' || w < 400)) {
    await page.setViewportSize({ width, height });
    await action.evaluate(button => button.scrollIntoView({ block: 'center' }));
    const bounds = await action.evaluate(button => {
      const action = button.getBoundingClientRect();
      const header = button.parentElement!.parentElement!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button);
      return {
        left: action.left, right: action.right, headerLeft: header.left, headerRight: header.right,
        lines: Array.from(range.getClientRects(), line => ({ left: line.left, right: line.right })),
      };
    });
    expect(bounds.left).toBeGreaterThanOrEqual(bounds.headerLeft - 1);
    expect(bounds.right, `button at ${width}×${height}`).toBeLessThanOrEqual(Math.min(width, bounds.headerRight) + 1);
    expect(bounds.lines.length).toBeGreaterThan(0);
    for (const line of bounds.lines) {
      expect(line.left).toBeGreaterThanOrEqual(bounds.left - 1);
      expect(line.right).toBeLessThanOrEqual(bounds.right + 1);
    }
    await expect.poll(async () => action.evaluate(button => { const box = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); }), { message: `button hit at ${width}×${height}` }).toBe(true);
  }

  await page.setViewportSize({ width: 320, height: 568 });
  await action.click();
  await sire.click();
  await expect(breed).toHaveValue(longBreed);
});
