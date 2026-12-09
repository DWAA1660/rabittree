import { expect, test, type APIRequestContext } from '@playwright/test';

async function register(request: APIRequestContext, key: string) {
  const email = `purchase-preview-${key}@example.test`;
  const password = 'fixture-only-password';
  const created = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Ledger fixture', rabbitryName: `Ledger Fixture ${key}`, seedDemo: false },
  });
  expect(created.status()).toBe(201);
  const { token } = await created.json();
  return { email, password, headers: { Authorization: `Bearer ${token}` } };
}

async function offer(request: APIRequestContext, headers: Record<string, string>, name: string, salePriceCents: number) {
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name, sex: 'doe' } });
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  const response = await request.post('/api/v1/transfers', {
    headers, data: { rabbitId, salePriceCents, markSold: false, recordSaleTransaction: false },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).transferToken as string;
}

test('confirm the buyer account ledger preview before storing an optional purchase expense', async ({ page, request }, info) => {
  const buyer = await register(request, `buyer-${info.project.name}`);
  const seller = await register(request, `seller-${info.project.name}`);
  const accountDate = () => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Pacific/Kiritimati', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
  };
  expect((await request.put('/api/v1/settings', { headers: buyer.headers, data: { currency: 'CAD', timeZone: 'Pacific/Kiritimati' } })).status()).toBe(200);
  const token = await offer(request, seller.headers, 'Paid fixture', 12456);
  const base = `/api/v1/public/transfers/${token}`;
  expect((await (await request.get(base)).json()).purchaseLedgerPreview).toBeNull();
  const response = await request.get(base, { headers: buyer.headers });
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('private, no-store');
  const { purchaseLedgerPreview } = await response.json();
  expect(purchaseLedgerPreview).toEqual({ amountCents: 12456, currency: 'CAD', date: accountDate() });

  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(buyer.email);
  await auth.getByLabel('Password', { exact: true }).fill(buyer.password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/transfer/${token}`);
  const region = page.getByRole('region', { name: 'Purchase expense preview' });
  await expect(region).toContainText('CAD 124.56');
  await expect(region).toContainText(purchaseLedgerPreview.date);
  await expect(region).toContainText('No payment or currency conversion is made.');
  const include = region.getByRole('checkbox', { name: 'Log purchase expense in Finances' });
  await include.uncheck();
  await expect(region).toContainText('No ledger entry will be created.');
  await include.check();

  expect((await request.put('/api/v1/settings', { headers: buyer.headers, data: { currency: 'EUR' } })).status()).toBe(200);
  const accept = page.getByRole('button', { name: 'Accept & Import Pedigree' });
  await accept.click();
  await expect(page.getByRole('alert').filter({ hasText: 'The purchase ledger preview changed' })).toBeVisible();
  await expect(region).toContainText('EUR 124.56');
  expect(await (await request.get('/api/v1/rabbits', { headers: buyer.headers })).json()).toHaveLength(0);
  expect(await (await request.get('/api/v1/finances/transactions', { headers: buyer.headers })).json()).toHaveLength(0);

  await accept.click();
  await expect(accept).toHaveCount(0);
  const entries = await request.get('/api/v1/finances/transactions', { headers: buyer.headers });
  expect(await entries.json()).toMatchObject([{ type: 'expense', amountCents: 12456, date: purchaseLedgerPreview.date }]);

  const optOut = await offer(request, seller.headers, 'Opt-out fixture', 950);
  const skipped = await request.post(`/api/v1/transfers/${optOut}/accept`, { headers: buyer.headers, data: { recordPurchaseExpense: false } });
  expect(skipped.status()).toBe(200);
  const free = await offer(request, seller.headers, 'Free fixture', 0);
  await page.goto(`/transfer/${free}`);
  await expect(region).toContainText('No ledger entry will be created because this transfer has no positive purchase price.');
  await expect(region.getByRole('checkbox')).toHaveCount(0);
  const freeAccepted = await request.post(`/api/v1/transfers/${free}/accept`, { headers: buyer.headers, data: { recordPurchaseExpense: true } });
  expect(freeAccepted.status()).toBe(200);
  expect(await (await request.get('/api/v1/finances/transactions', { headers: buyer.headers })).json()).toHaveLength(1);
});
