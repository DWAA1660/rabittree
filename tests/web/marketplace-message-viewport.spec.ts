import { expect, test, type APIRequestContext, type Locator } from '@playwright/test';

async function fixtureAccount(request: APIRequestContext, role: string) {
  const response = await request.post('/api/v1/auth/register', { data: {
    email: `message-viewport-${role}@example.test`, password: 'fixture-only-password',
    ownerName: 'Message viewport fixture', rabbitryName: 'Geometry ' + role, seedDemo: false,
  } });
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  return { token, headers: { Authorization: `Bearer ${token}` } };
}

async function within(locator: Locator, top: number, height: number) {
  await expect.poll(async () => {
    const rect = await locator.boundingBox();
    return !!rect && rect.y >= top - 1 && rect.y + rect.height <= top + height + 1;
  }).toBe(true);
}

test('Marketplace seller message header and inputs remain reachable at short heights', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This scenario explicitly exercises six CSS viewports.');
  const seller = await fixtureAccount(request, 'seller');
  const buyer = await fixtureAccount(request, 'buyer');
  const listing = await request.post('/api/v1/rabbits', { headers: seller.headers, data: {
    name: 'Geometry fixture rabbit', sex: 'doe', breed: 'Mini Rex', status: 'for_sale', isPublicForSale: true, priceCents: 2000,
  } });
  expect(listing.status()).toBe(201);
  let sends = 0;
  await page.route(/\/api\/v1\/community\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    sends += 1;
    return route.abort();
  });
  await page.addInitScript((fixtureToken) => {
    localStorage.setItem('rabbittree_token', fixtureToken);
    const visual = Object.assign(new EventTarget(), { offsetTop: 0, scale: 1, height: window.innerHeight });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: visual });
  }, buyer.token);
  await page.goto('/marketplace');
  const opener = page.getByRole('button', { name: /^Message Seller: Geometry fixture rabbit/ });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Message Geometry seller' });
  const heading = dialog.getByRole('heading', { name: 'Message Geometry seller' });
  const close = dialog.getByRole('button', { name: 'Close message' });
  const field = dialog.getByRole('textbox', { name: 'Your Message' });
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
  await expect(close).toBeFocused();

  for (const [width, height] of [[320, 640], [390, 844], [844, 390], [640, 320], [640, 250], [390, 250]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => Object.assign(window.visualViewport!, { height: window.innerHeight }));
    await close.focus();
    await dialog.evaluate((element) => { element.scrollTop = 0; });
    await within(heading, 0, height);
    await within(close, 0, height);
    await field.focus();
    await expect(field).toBeFocused();
    await within(field, 0, height);
    await cancel.scrollIntoViewIfNeeded();
    await within(cancel, 0, height);
    await within(heading, 0, height);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await field.fill('Synthetic draft, never sent');
  await page.evaluate(() => {
    Object.assign(window.visualViewport!, { height: 235, offsetTop: 19 });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  await expect(dialog).toHaveAttribute('data-visible-viewport', 'true');
  await within(heading, 19, 235);
  await within(field, 19, 235);
  await expect(field).toHaveValue('Synthetic draft, never sent');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  expect(sends).toBe(0);
});
