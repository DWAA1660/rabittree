import { expect, test } from '@playwright/test';

test('pedigree transfer metadata, statuses and actions reflow with enlarged text', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'One browser context measures all six layouts.');
  const fixture = await request.post('/api/v1/auth/register', { data: {
    email: `transfer-history-layout-${info.retry}@example.test`, password: 'fixture-only-password',
    ownerName: 'Transfer layout fixture', rabbitryName: 'Example Barn', seedDemo: false,
  } });
  expect(fixture.status()).toBe(201);
  const { token } = await fixture.json();
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  const date = '2026-04-03T13:00:00.000Z';
  const seller = 'BlueMountainHeritageAndShowRabbitry'.repeat(2);
  const buyer = 'LongBuyerContactEmailForHandoffRecords2026@example.test';
  const transfer = (direction: 'Incoming' | 'Sent', long: boolean) => ({
    id: direction + (long ? '-long' : '-short'),
    rabbitName: direction + (long ? ' long record' : ' short record'),
    rabbitPrefix: '', transferToken: direction + (long ? '-long' : '-short'), status: 'pending',
    sellerRabbitryName: long ? seller : 'Seller Farm',
    recipientRabbitryName: long ? null : 'Buyer Farm',
    buyerEmail: long ? buyer : 'buyer@example.test',
    createdAt: date, ancestorsCount: 2, photosCount: 1,
  });
  await page.route('**/api/v1/transfers', (route) => route.fulfill({ json: {
    incoming: [transfer('Incoming', true), transfer('Incoming', false)],
    sent: [transfer('Sent', true), transfer('Sent', false)],
  } }));
  let mutationAttempts = 0;
  await page.route('**/api/v1/transfers/**', (route) => {
    mutationAttempts += 1;
    return route.abort();
  });
  await page.goto('/rabbits?transfers=1');
  const inbox = page.getByRole('region', { name: 'Incoming transfers' });
  const sent = page.getByRole('region', { name: 'Sent transfers' });
  await expect(inbox.getByRole('button', { name: 'Decline' })).toHaveCount(2);
  await expect(sent.getByRole('button', { name: 'Revoke' })).toHaveCount(2);

  for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const zoom of [100, 200]) {
      await page.evaluate((z) => { document.documentElement.style.fontSize = z + '%'; }, zoom);
      for (const [direction, section] of [['Incoming', inbox], ['Sent', sent]] as const) {
        for (const sample of ['long', 'short']) {
          const card = section.getByText(`${direction} ${sample} record`, { exact: true }).locator('xpath=../../..');
          const geometry = await card.evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            const content = Array.from(element.querySelectorAll('button, a, span'));
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const rects: DOMRect[] = [];
            while (walker.nextNode()) {
              if (!walker.currentNode.textContent?.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(walker.currentNode);
              rects.push(...range.getClientRects());
            }
            rects.push(...content.map((child) => child.getBoundingClientRect()));
            return {
              card: [bounds.left, bounds.right],
              content: [Math.min(...rects.map((rect) => rect.left)), Math.max(...rects.map((rect) => rect.right))],
            };
          });
          expect(geometry.content[0], `${direction} ${sample} at ${width} /${zoom}% left`).toBeGreaterThanOrEqual(geometry.card[0] - 1);
          expect(geometry.content[1], `${direction} ${sample} at ${width} /${zoom}% right`).toBeLessThanOrEqual(geometry.card[1] + 1);
        }
      }
    }
  }
  await inbox.getByRole('link', { name: 'Review & Accept' }).first().focus();
  await page.keyboard.press('Tab');
  await expect(inbox.getByRole('button', { name: 'Decline' }).first()).toBeFocused();
  expect(mutationAttempts).toBe(0);
});

