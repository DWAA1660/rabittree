import { expect, test } from '@playwright/test';

const scenarios = [
  { width: 320, height: 640 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 768, height: 1024 },
  { width: 1024, height: 768 }, { width: 1440, height: 900 },
];

test('Community composer and replies keep their text and actions inside the card', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test runs its own viewport matrix.');
  const email = 'audit-community-responsive@example.test';
  const password = 'fixture-only-password';
  const rabbitryName = 'Willow'.repeat(12);
  const created = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Fixture owner', rabbitryName, seedDemo: false },
  });
  expect(created.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  const body = 'UninterruptedReply'.repeat(15);
  await page.route(/\/api\/v1\/community\/posts\?/, (route) => route.fulfill({ json: [{
    id: 'layout-post', userId: 'other', postType: 'update', title: 'Layout fixture post', body: 'Fixture post',
    authorRabbitryName: 'Fixture breeder', authorOwnerName: 'Fixture owner', authorSlug: 'fixture-breeder',
    createdAt: '2026-09-01T00:00:00Z', comments: [{
      id: 'fixture-reply', body, authorRabbitryName: 'Fixture author', authorSlug: 'fixture-author', createdAt: '2026-09-01T00:00:00Z',
    }], likesCount: 0, commentsCount: 1,
  }] }));
  await page.goto('/community');
  const composer = page.locator('form').filter({ has: page.getByRole('button', { name: 'Publish Post' }) });
  const author = composer.getByText(rabbitryName, { exact: true });
  const post = page.getByRole('article').filter({ hasText: 'Layout fixture post' });
  const reply = post.getByText(body, { exact: true });
  const button = post.getByRole('button', { name: 'Reply' });
  await expect(author).toBeVisible();
  await expect(reply).toBeVisible();
  for (const size of scenarios) {
    await page.setViewportSize(size);
    for (const text of ['100%', '200%']) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, text);
      const included = (el: HTMLElement) => {
        const card = el.closest('article, form')!;
        const cardBounds = card.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const rect = range.getBoundingClientRect();
        return [Math.round(cardBounds.left - rect.left), Math.round(rect.right - cardBounds.right)];
      };
      expect.soft((await author.evaluate(included))[1], `composer author ${size.width} at ${text}`).toBeLessThanOrEqual(1);
      expect.soft((await reply.evaluate(included))[1], `reply body ${size.width} at ${text}`).toBeLessThanOrEqual(1);
      const box = await button.evaluate((el) => {
        const card = el.closest('article')!.getBoundingClientRect();
        return Math.round(el.getBoundingClientRect().right - card.right);
      });
      expect.soft(box, `Reply button ${size.width} at ${text}`).toBeLessThanOrEqual(1);
    }
  }
});
