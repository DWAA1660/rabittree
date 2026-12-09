import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const sizes = [[320, 250], [320, 568], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]];

test('choosing a backup exposes a readable preview and Close returns to the picker', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Explicit matrix, plus mobile chooser smoke.');
  const id = randomUUID();
  const registered = await request.post('/api/v1/auth/register', { data: {
    email: 'backup-reflow-' + id + '@example.test', password: 'fixture-only-password',
    ownerName: 'Backup layout fixture', rabbitryName: 'Backup reflow ' + id, seedDemo: false,
  } });
  expect(registered.status()).toBe(201);
  const { token } = await registered.json();
  const headers = { Authorization: 'Bearer ' + token };
  const seed = await request.post('/api/v1/rabbits', { headers, data: {
    name: 'Fixture rabbit and clinic reference', tattoo: 'FIXTURE-ONLY',
  } });
  expect(seed.status()).toBe(201);
  const exported = await request.get('/api/v1/export/json', { headers });
  expect(exported.ok()).toBe(true);
  const filename = 'NorthwestHeritageFixture_'.repeat(7) + '.json';
  const bytes = await exported.body();
  let restorePosts = 0;
  page.on('request', outgoing => {
    if (outgoing.method() === 'POST' && new URL(outgoing.url()).pathname === '/api/v1/import/json') restorePosts++;
  });
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Workspace Settings' })).toBeVisible();
  const trigger = page.getByText('Preview a Backup', { exact: true });
  const picker = page.getByLabel('Choose a JSON backup to preview');
  const preview = page.getByRole('region', { name: 'Backup restore preview' });
  const heading = preview.getByRole('heading', { name: 'Review backup' });
  const file = preview.getByRole('heading', { name: 'Preview: ' + filename });
  const close = preview.getByRole('button', { name: 'Close preview' });
  const confirm = preview.getByRole('button', { name: 'Confirm restore' });

  for (const scale of [100, 200]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, scale);
    for (const [width, height] of sizes.filter(([w]) => info.project.name === 'desktop' || w <= 390)) {
      await page.setViewportSize({ width, height });
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        info.project.name === 'small-phone' ? trigger.tap() : trigger.click(),
      ]);
      await chooser.setFiles({ name: filename, mimeType: 'application/json', buffer: bytes });
      await expect(heading).toBeFocused();
      const visibleStart = await heading.evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const text = range.getClientRects()[0];
        const header = document.querySelector('.workspace-header')!.getBoundingClientRect();
        return text.top >= header.bottom - 1 && text.bottom <= innerHeight;
      });
      expect(visibleStart, width + '×' + height + ' at ' + scale + '%').toBe(true);

      const card = await preview.boundingBox();
      const right = Math.min(card!.x + card!.width, width);
      for (const locator of [file, confirm, close]) {
        const bounds = await locator.boundingBox();
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(right + 1);
        const lines = await locator.evaluate(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return [...range.getClientRects()].map(rect => rect.right);
        });
        for (const line of lines) expect(line).toBeLessThanOrEqual(right + 1);
      }
      await page.keyboard.press('Tab');
      await expect(preview.getByRole('radio', { name: /^Add records and keep current settings/ })).toBeFocused();
      await close.click();
      await expect(preview).toHaveCount(0);
      await expect(picker).toBeFocused();
    }
  }
  expect(restorePosts).toBe(0);
  expect(await (await request.get('/api/v1/rabbits', { headers })).json()).toHaveLength(1);
});
