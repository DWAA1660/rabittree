import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('the cage removal preview wraps the code and occupants and restores focus on Escape', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'One Chromium case exercises the full viewport matrix.');
  const fixture = await request.post('/api/v1/auth/register', { data: {
    email: `preview-${randomUUID()}@example.test`, password: 'fixture-only-password',
    ownerName: 'Cage fixture', rabbitryName: 'Cage fixture', seedDemo: false,
  } });
  expect(fixture.status()).toBe(201);
  const { token } = await fixture.json();
  const headers = { Authorization: 'Bearer ' + token };
  const code = 'A-' + 'Z'.repeat(38);
  const name = 'Occupant' + 'M'.repeat(60);
  const tattoo = 'Tat' + 'T'.repeat(26);
  expect((await request.post('/api/v1/barn/cages', { headers, data: { code, section: 'Audit barn' } })).status()).toBe(201);
  expect((await request.post('/api/v1/rabbits', { headers, data: {
    name, tattoo, cage: code, sex: 'doe', breed: 'Holland Lop',
  } })).status()).toBe(201);

  const writes: string[] = [];
  page.on('request', event => {
    if (event.url().includes('/api/') && !['GET', 'OPTIONS', 'HEAD'].includes(event.method())) writes.push(event.method());
  });
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/barn');
  const open = page.getByRole('button', { name: 'Review deletion for cage ' + code, exact: true });
  const dialog = page.getByRole('dialog');
  await expect(open).toBeVisible();
  for (const scale of [100, 200]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, scale);
    for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await open.click();
      const title = dialog.getByRole('heading', { name: 'Remove cage ' + code + ' from the map?', exact: true });
      const occupant = dialog.getByText(name + ' · #' + tattoo, { exact: false });
      await expect(occupant).toBeVisible();
      await expect(dialog.getByText(/recorded cage codes stay unchanged/)).toBeVisible();
      const bounds = await dialog.evaluate(element => {
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right, horizontalOverhang: element.scrollWidth - element.clientWidth };
      });
      const size = `${width}×${height} at ${scale}%`;
      expect(bounds.horizontalOverhang, size).toBeLessThanOrEqual(1);
      for (const locator of [title, occupant]) {
        const lines = await locator.evaluate(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return [...range.getClientRects()].map(line => ({ left: line.left, right: line.right }));
        });
        expect(lines.length, size).toBeGreaterThan(0);
        for (const line of lines) {
          expect(line.left, size).toBeGreaterThanOrEqual(bounds.left - 1);
          expect(line.right, size).toBeLessThanOrEqual(bounds.right + 1);
        }
      }
      const keep = dialog.getByRole('button', { name: 'Keep cage' });
      await keep.focus();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Permanently remove cage' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(open).toBeFocused();
    }
  }
  expect(writes).toEqual([]);
});
