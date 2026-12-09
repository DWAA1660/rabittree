import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  const email = `audit-gallery-${key}@example.test`;
  const password = 'fixture-only-password';
  const created = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Community fixture', rabbitryName: 'Community test rabbitry', seedDemo: false },
  });
  expect(created.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
}

test('announces listing and position, with keyboard and visible photo controls', async ({ page, request }, info) => {
  await login(page, request, info.project.name);
  const photo = (n: number) => `/uploads/audit-gallery-${n}.svg`;
  await page.route('**/uploads/audit-gallery-*.svg', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="green"/></svg>' }));
  const card = (id: string, photos: string[]) => ({
    id, userId: 'fixture-seller', name: 'Pebble', prefix: 'Audit', breed: 'Rex', species: 'rabbit', sex: 'doe',
    photos, photoUrl: photos[0], priceCents: 5000, currency: 'USD', rabbitryName: 'Photo fixture rabbitry',
    rabbitrySlug: 'photo-fixture', availableRoutesCount: 0, availableRoutes: [], effectiveRouteMeetMiles: 50,
  });
  await page.route(/\/api\/v1\/public\/marketplace(?:\?|$)/, (route) =>
    route.fulfill({ json: { listings: [card('multi', [photo(1), photo(2), photo(3)]), card('single', [photo(4)])], breeds: [] } }));
  await page.goto('/marketplace');
  const gallery = page.getByRole('group', { name: /Photos for Audit Pebble, Rex, .*listing 1/ });
  await expect(gallery).toBeVisible();
  const previous = gallery.getByRole('button', { name: /Previous photo for Audit Pebble.*listing 1/ });
  const next = gallery.getByRole('button', { name: /Next photo for Audit Pebble.*listing 1/ });
  const position = gallery.getByRole('status');
  const image = gallery.getByRole('img', { name: 'Listing photo of Audit Pebble' });
  await expect(position).toHaveText('Photo 1 of 3 for Audit Pebble, listing 1');
  await previous.focus();
  await page.keyboard.press('Enter');
  await expect(position).toHaveText('Photo 3 of 3 for Audit Pebble, listing 1');
  await expect(image).toHaveAttribute('src', /audit-gallery-3\.svg$/);
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(position).toHaveText('Photo 1 of 3 for Audit Pebble, listing 1');
  await next.click();
  await expect(position).toHaveText('Photo 2 of 3 for Audit Pebble, listing 1');
  await expect(image).toHaveAttribute('src', /audit-gallery-2\.svg$/);
  await expect(page.getByRole('button', { name: /Next photo/ })).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'Listing photo for Audit Pebble' })).toHaveAttribute('src', /audit-gallery-4\.svg$/);
});
