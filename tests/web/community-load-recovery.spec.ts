import { randomUUID } from 'node:crypto';
import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  // Isolate registrations by test execution: all workers share the fixture database.
  const runId = randomUUID();
  const email = `audit-community-${key}-${runId.slice(0, 12)}@example.test`;
  const rabbitryName = `CR ${runId}`;
  const password = 'fixture-only-password';
  const created = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Community fixture', rabbitryName, seedDemo: false },
  });
  expect(created.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
}

test('keeps prior feed results on a failed filter and can retry the active filter', async ({ page, request }, info) => {
  await login(page, request, `feed-${info.project.name}`);
  let followingFails = true;
  await page.route(/\/api\/v1\/community\/posts\?/, async (route) => {
    const following = new URL(route.request().url()).searchParams.get('tab') === 'following';
    if (following && followingFails) return route.fulfill({ status: 503, json: { error: 'Fixture unavailable' } });
    return route.fulfill({ json: following ? [] : [{
      id: 'fixture-post', userId: 'other', postType: 'update', title: 'Earlier fixture post', body: 'Fixture text',
      authorRabbitryName: 'Fixture breeder', authorOwnerName: 'Fixture owner', authorSlug: 'fixture-breeder',
      createdAt: '2026-09-01T00:00:00Z', comments: [], likesCount: 0, commentsCount: 0,
    }] });
  });
  await page.goto('/community');
  await expect(page.getByText('Earlier fixture post')).toBeVisible();
  await page.getByRole('button', { name: 'Following', exact: true }).click();
  const alert = page.getByRole('alert').filter({ hasText: 'Could not load community posts (following)' });
  await expect(alert).toContainText('Showing previous results.');
  await expect(page.getByText('Earlier fixture post')).toBeVisible();
  await expect(page.getByText(/No posts in this feed/)).toHaveCount(0);
  followingFails = false;
  await alert.getByRole('button', { name: 'Retry feed' }).click();
  await expect(page.getByText(/No posts in this feed/)).toBeVisible();
  await expect(page.getByText('Earlier fixture post')).toHaveCount(0);
});

test('keeps inbox errors independent of real empty results and retries only the selected mailbox', async ({ page, request }, info) => {
  await login(page, request, `inbox-${info.project.name}`);
  let unavailable = true;
  let inquiryRequests = 0;
  await page.route('**/api/v1/community/messages/threads', (route) =>
    route.fulfill(unavailable ? { status: 503, json: { error: 'Fixture unavailable' } } : { json: [] }));
  await page.route('**/api/v1/community/inquiries', (route) => {
    inquiryRequests++;
    return route.fulfill({ json: [] });
  });
  await page.goto('/community?tab=messages');
  const retry = page.getByRole('button', { name: 'Retry direct messages' });
  await expect(retry).toBeVisible();
  await expect(page.getByText(/No direct messages yet/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Profile inquiries' }).click();
  await expect(page.getByText(/No public inquiries yet/)).toBeVisible();
  await page.getByRole('button', { name: 'Direct messages' }).click();
  unavailable = false;
  const before = inquiryRequests;
  await retry.click();
  await expect(page.getByText(/No direct messages yet/)).toBeVisible();
  expect(inquiryRequests).toBe(before);
});

test('ignores a delayed directory response and keeps prior cards on failure', async ({ page, request }, info) => {
  await login(page, request, `directory-${info.project.name}`);
  let releaseOld!: () => void;
  const old = new Promise<void>((resolve) => { releaseOld = resolve; });
  let failed = true;
  const directoryCard = (name: string) => ({
    userId: name, rabbitryName: name, slug: 'audit-fixture', ownerName: 'Audit owner', location: '',
    breeds: [], followersCount: 0, postsCount: 0, forSaleCount: 0, isMe: true,
  });
  await page.route(/\/api\/v1\/community\/directory(?:\?|$)/, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    if (q === 'old') {
      await old;
      return route.fulfill({ json: [directoryCard('Stale directory fixture')] });
    }
    if (q === 'latest' && failed) return route.fulfill({ status: 503, json: { error: 'Fixture unavailable' } });
    return route.fulfill({ json: q === 'latest' ? [] : [directoryCard('Earlier directory fixture')] });
  });
  await page.goto('/community?tab=directory');
  await expect(page.getByRole('link', { name: 'Earlier directory fixture', exact: true })).toBeVisible();
  const search = page.getByPlaceholder(/Search rabbitry\/caviary/);
  await search.fill('old');
  const oldRequest = page.waitForRequest((req) => new URL(req.url()).searchParams.get('q') === 'old');
  await search.press('Enter');
  await oldRequest;
  await search.fill('latest');
  await search.press('Enter');
  const alert = page.getByRole('alert').filter({ hasText: 'Could not load breeder directory for “latest”' });
  try {
    await expect(alert).toContainText('Showing previous results.');
  } finally {
    releaseOld();
  }
  await expect(alert).toBeVisible();
  await expect(page.getByRole('link', { name: 'Earlier directory fixture', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Stale directory fixture', exact: true })).toHaveCount(0);
  failed = false;
  await alert.getByRole('button', { name: 'Retry directory' }).click();
  await expect(page.getByText('No breeders match this search.')).toBeVisible();
});
