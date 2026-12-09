import { expect, test } from '@playwright/test';

test('Quick navigation captions fit without hiding keyboard and touch targets', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Both browser profiles exercise explicit viewports.');
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `dock-captions-${info.project.name}-${info.retry}@example.test`, password: 'fixture-only-password',
    ownerName: 'Fixture owner', rabbitryName: 'Caption fixture', seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const nav = page.locator('nav[aria-label="Quick navigation"]');
  await expect(nav.getByRole('link', {name: 'Overview', exact: true})).toHaveAttribute('aria-current', 'page');
  const sizes = [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const scale of [100, 200]) {
      await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, scale);
      if (width >= 1024) {
        await expect(nav).toBeHidden();
        continue;
      }
      const data = await nav.evaluate(root => {
        const navBounds = root.getBoundingClientRect();
        const cleared = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBlockEnd) >= navBounds.height;
        return Array.from(root.children).map(action => {
          const rect = action.getBoundingClientRect();
          const walker = document.createTreeWalker(action, NodeFilter.SHOW_TEXT);
          const fragments: DOMRect[] = [];
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!node.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            fragments.push(...Array.from(range.getClientRects()));
          }
          const hits = action.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          return { label: action.textContent, left: Math.round(rect.left), right: Math.round(rect.right),
            textLeft: Math.round(Math.min(...fragments.map(r => r.left))),
            textRight: Math.round(Math.max(...fragments.map(r => r.right))),
            fits: !!fragments.length && fragments.every(r => r.left >= rect.left - 1 && r.right <= rect.right + 1 &&
              r.top >= rect.top - 1 && r.bottom <= rect.bottom + 1),
            fixed: navBounds.bottom <= innerHeight + 1, height: rect.height, cleared, hits };
        });
      });
      expect(data, `${width}×${height} at ${scale}%: ${JSON.stringify(data)}`).toHaveLength(5);
      expect(data.every(action => action.fits && action.fixed && action.height >= 44 && action.cleared && action.hits),
        `${width}×${height} at ${scale}%: ${JSON.stringify(data)}`).toBe(true);
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  const overview = nav.getByRole('link', { name: 'Overview', exact: true });
  const herd = nav.getByRole('link', { name: 'Herd', exact: true });
  await overview.focus();
  await page.keyboard.press('Tab');
  await expect(herd).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(herd).toHaveAttribute('aria-current', 'page');
  await expect(overview).not.toHaveAttribute('aria-current', 'page');
  const more = nav.getByRole('button', { name: 'More', exact: true });
  if (info.project.use.hasTouch) await more.tap();
  else await more.click();
  await expect(page.getByRole('navigation', { name: 'All tools', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
});
