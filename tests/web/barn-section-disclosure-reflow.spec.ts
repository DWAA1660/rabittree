import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('a long searched section label wraps without losing its count or disclosure', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'One Chromium case exercises the full viewport matrix.');
  const fixture = await request.post('/api/v1/auth/register', { data: {
    email: `section-${randomUUID()}@example.test`, password: 'fixture-only-password',
    ownerName: 'Section fixture', rabbitryName: 'Section fixture', seedDemo: false,
  } });
  expect(fixture.status()).toBe(201);
  const { token } = await fixture.json();
  const section = 'NorthWing' + 'R'.repeat(42);
  const cage = await request.post('/api/v1/barn/cages', {
    headers: { Authorization: 'Bearer ' + token }, data: { code: 'A-42', section },
  });
  expect(cage.status()).toBe(201);
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/barn');
  await page.getByRole('searchbox', { name: 'Search cages' }).fill('NorthWing');
  const disclosure = page.getByRole('button', { name: section + ' (1)', exact: true });
  const cageAction = page.getByRole('button', { name: 'Review deletion for cage A-42' });
  await expect(cageAction).toBeVisible();

  for (const scale of [100, 200]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, scale);
    for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      const bounds = await disclosure.evaluate(button => {
        const boundary = button.closest('section')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        const lines = [...range.getClientRects()].map(line => ({ left: line.left, right: line.right }));
        return { left: Math.max(boundary.left, 0), right: Math.min(boundary.right, innerWidth), lines };
      });
      const size = `${width}×${height} at ${scale}%`;
      expect(bounds.lines.length, size).toBeGreaterThanOrEqual(2);
      for (const line of bounds.lines) {
        expect(line.left, size).toBeGreaterThanOrEqual(bounds.left - 1);
        expect(line.right, size).toBeLessThanOrEqual(bounds.right + 1);
      }
      await disclosure.focus();
      await page.keyboard.press('Enter');
      await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
      await expect(cageAction).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
      await expect(cageAction).toBeVisible();
    }
  }
});
