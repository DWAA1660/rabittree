import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const viewports = [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]];

test('report breeder filters wrap at enlarged text and still filter through the keyboard', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'The explicit matrix has desktop and phone profiles.');
  const id = randomUUID();
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: 'breeder-filter-' + id + '@example.test', password: 'fixture-only-password',
    ownerName: 'Report fixture', rabbitryName: 'Report fixture ' + id, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: 'Bearer ' + token };
  const create = async (path: string, data: object) => {
    const response = await request.post('/api/v1' + path, { headers, data });
    expect(response.status()).toBe(201);
    return response.json();
  };
  const dam = await create('/rabbits', { name: 'Fixture Doe', sex: 'doe' });
  const sire = await create('/rabbits', { name: 'Fixture Buck', sex: 'buck' });
  await create('/litters', { code: 'REPORT-FILTER', damId: dam.id, sireId: sire.id, bredDate: '2026-04-01' });
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/reports');
  const all = page.getByRole('button', { name: /^All Breeders$/i });
  const does = page.getByRole('button', { name: /^Does$/i });
  const bucks = page.getByRole('button', { name: /^Bucks$/i });
  const doe = page.getByRole('link', { name: 'Fixture Doe', exact: true });
  const buck = page.getByRole('link', { name: 'Fixture Buck', exact: true });
  await expect(doe).toBeVisible();
  await expect(buck).toBeVisible();
  const measure = () => all.evaluate((first) => {
    const strip = first.parentElement!;
    const card = strip.parentElement!.getBoundingClientRect();
    const bar = strip.getBoundingClientRect();
    const controls = [...strip.querySelectorAll('button')];
    const bounded = controls.every(control => {
      const box = control.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(control);
      return box.left >= bar.left - 1 && box.right <= Math.min(bar.right, card.right, innerWidth) + 1 &&
        [...text.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1);
    });
    const main = first.closest('main')!;
    return {
      bounded, client: main.clientWidth, scroll: main.scrollWidth, bar: [bar.left,bar.right], card: [card.left,card.right],
      controls: controls.map(control => { const b=control.getBoundingClientRect(); return [control.textContent,b.left,b.right]; }),
      overflow: [...main.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > main.getBoundingClientRect().right + 1 && !el.closest('.overflow-x-auto')).slice(0,20).map(el => [el.tagName,el.className.toString(),el.getBoundingClientRect().right])
    };
  });
  const checkFits = async (context: string) => {
    const result = await measure();
    expect(result.bounded && result.scroll <= result.client + 1, context + ': ' + JSON.stringify(result)).toBe(true);
  };
  for (const scale of [100, 200]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, scale);
    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height });
      await checkFits(width + '×' + height + ' with ' + scale + '% text');
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  // A wider fallback font and user-set spacing must not turn the heading
  // beside the filter into a minimum-width constraint for the workspace.
  const group = page.getByRole('group', { name: 'Filter breeder leaderboard' });
  await group.evaluate(strip => {
    strip.parentElement!.style.fontFamily = 'monospace';
    strip.parentElement!.style.letterSpacing = '.12em';
  });
  await checkFits('320px with 200% text and wider letter spacing');
  await expect(page.getByRole('group', { name: 'Filter breeder leaderboard' })).toBeVisible();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await all.focus();
  await page.keyboard.press('Tab');
  await expect(does).toBeFocused();
  await page.keyboard.press('Space');
  await expect(does).toHaveAttribute('aria-pressed', 'true');
  await expect(doe).toBeVisible();
  await expect(buck).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(bucks).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(bucks).toHaveAttribute('aria-pressed', 'true');
  await expect(does).toHaveAttribute('aria-pressed', 'false');
  await expect(buck).toBeVisible();
  await expect(doe).toHaveCount(0);
});
