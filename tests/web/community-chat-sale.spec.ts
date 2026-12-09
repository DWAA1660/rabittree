import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function register(request: APIRequestContext, suffix: string) {
  const email = `audit-chat-sold-${suffix}@example.test`;
  const password = 'fixture-only-password';
  const res = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Fixture person', rabbitryName: 'Synthetic sale rabbitry', seedDemo: false },
  });
  expect(res.status()).toBe(201);
  const { token, user } = await res.json();
  return { email, password, id: user.id as string, headers: { Authorization: `Bearer ${token}` } };
}

test('previews a listing sale, preserves the card on failure, and removes it from Marketplace on success', async ({ page, request }, info) => {
  const seller = await register(request, `seller-${info.project.name}`);
  const buyer = await register(request, `buyer-${info.project.name}`);
  const created = await request.post('/api/v1/rabbits', { headers: seller.headers,
    data: { name: `Sale fixture ${info.project.name}`, breed: 'Rex', sex: 'doe', status: 'for_sale', isPublicForSale: true, priceCents: 4000 } });
  expect(created.status()).toBe(201);
  const listing = await created.json();
  const market = () => request.get('/api/v1/public/marketplace');
  const isListed = async () => {
    const response = await market();
    expect(response.status()).toBe(200);
    return (await response.json()).listings.some((item: { id: string }) => item.id === listing.id);
  };
  expect(await isListed()).toBe(true);

  let attempts = 0;
  await page.route(`**/api/v1/rabbits/${listing.id}`, (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    if (++attempts === 1) return route.fulfill({ status: 503, json: { error: 'Synthetic rejected write' } });
    return route.continue();
  });
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(seller.email);
  await form.getByLabel('Password', { exact: true }).fill(seller.password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/community?tab=messages&message=${buyer.id}&rabbit=${listing.id}`);
  const mark = page.getByRole('button', { name: 'Mark Sold', exact: true });
  await mark.click();
  const review = page.getByRole('group', { name: `Confirm sale of ${listing.name}` });
  await expect(review).toContainText('stop appearing in Marketplace');
  await review.getByRole('button', { name: 'Cancel' }).click();
  await expect(mark).toBeFocused();
  expect(attempts).toBe(0);

  await mark.click();
  await review.getByRole('button', { name: 'Confirm sold' }).click();
  await expect(review.getByRole('alert')).toContainText('Could not confirm');
  await expect(mark).toBeVisible();
  expect(await isListed()).toBe(true);
  await review.getByRole('button', { name: 'Confirm sold' }).click();
  await expect(mark).toHaveCount(0);
  await expect(page.getByText('Sold', { exact: true })).toBeVisible();
  expect(attempts).toBe(2);
  expect(await isListed()).toBe(false);
});
