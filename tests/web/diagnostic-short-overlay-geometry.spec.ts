import { expect, test, type APIRequestContext, type Page, type Locator } from '@playwright/test';

async function register(request: APIRequestContext, who: string) {
  const created = await request.post('/api/v1/auth/register', { data: {
    email: `overlay-geometry-${who}@example.test`, password: 'synthetic-password-only',
    ownerName: 'Geometry fixture', rabbitryName: 'Geometry fixture ' + who, seedDemo: false,
  } });
  expect(created.status()).toBe(201);
  const { token, user } = await created.json();
  return { token, user, headers: { Authorization: `Bearer ${token}` } };
}

async function signIn(page: Page, token: string) {
  await page.addInitScript((fixture) => localStorage.setItem('rabbittree_token', fixture), token);
}

async function measure(page: Page, name: string, caption: Locator, field: Locator, action: Locator) {
  const result = [];
  for (const [w, h] of [[390, 844], [320, 640], [844, 390], [640, 320], [640, 250], [390, 250]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(40);
    await caption.evaluate((element) => {
      for (let n: HTMLElement | null = element as HTMLElement; n && n !== document.documentElement; n = n.parentElement) n.scrollTop = 0;
    });
    const initial = await caption.boundingBox();
    await caption.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const headingBest = await caption.boundingBox();
    await field.focus();
    const focused = await field.boundingBox();
    await action.evaluate((element) => element.scrollIntoView({ block: 'end' }));
    const actionBest = await action.boundingBox();
    const state = await caption.evaluate((element) => {
      const chain = [];
      for (let n: HTMLElement | null = element as HTMLElement; n; n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) {
          chain.push({ top: n.scrollTop, range: n.scrollHeight - n.clientHeight });
        }
      }
      return chain;
    });
    function y(box: Awaited<ReturnType<Locator['boundingBox']>>) {
      return box ? [Math.round(box.y), Math.round(box.y + box.height)] : null;
    }
    result.push({ viewport: [w, h], headingInitial: y(initial), headingAfterScroll: y(headingBest), focused: y(focused), scrollToAction: y(actionBest), scrollers: state });
  }
  console.log('OVERLAY-GEOMETRY ' + JSON.stringify({ name, result }));
}

test('diagnostic: Marketplace message overlay actually renders at short heights', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop');
  const seller = await register(request, 'seller');
  const buyer = await register(request, 'buyer');
  await signIn(page, buyer.token);
  await page.route(/\/api\/v1\/public\/marketplace(?:\?|$)/, (route) => route.fulfill({ json: { breeds: [], listings: [{
    id: 'fixture-listing', userId: seller.user.id, name: 'Fixture rabbit', species: 'rabbit',
    status: 'for_sale', breed: 'Mini Rex', variety: 'Black', sex: 'doe', priceCents: 2000, currency: 'USD',
    rabbitrySlug: 'fixture-seller', rabbitryName: 'Geometry fixture seller', rabbitryLocation: 'Fixture town',
    listedAt: '2026-12-01', availableRoutesCount: 2,
  }] } }));
  await page.goto('/marketplace');
  await page.getByRole('button', { name: /^Message Seller:/ }).click();
  const caption = page.getByRole('heading', { name: 'Message Geometry fixture seller' });
  await expect(caption).toBeVisible();
  const field = page.getByPlaceholder('Write a message to Geometry fixture seller...');
  await measure(page, 'marketplace-message', caption, field, page.getByRole('button', { name: 'Cancel', exact: true }));
});

test('diagnostic: Sell and Transfer overlay actually renders at short heights', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop');
  const seller = await register(request, 'transfer-seller');
  await signIn(page, seller.token);
  const animal = await request.post('/api/v1/rabbits', { headers: seller.headers, data: { name: 'Geometry fixture rabbit', sex: 'doe' } });
  expect(animal.status()).toBe(201);
  const { id } = await animal.json();
  await page.goto(`/rabbits/${id}`);
  await page.getByRole('button', { name: 'Sell & Transfer Pedigree', exact: true }).click();
  const caption = page.getByRole('heading', { name: 'Sell & transfer pedigree', exact: true });
  await expect(caption).toBeVisible();
  await measure(page, 'sell-transfer', caption, page.getByPlaceholder('Show carrier, feed transition notes...'), page.getByRole('button', { name: 'Cancel', exact: true }));
});
