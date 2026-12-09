import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  const email = `audit-comment-${key}@example.test`;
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

test('retains comment text and focus on failure and prevents duplicate submissions', async ({ page, request }, info) => {
  await login(page, request, info.project.name);
  await page.route(/\/api\/v1\/community\/posts\?/, (route) => route.fulfill({ json: [{
    id: 'comment-post', userId: 'other', postType: 'update', title: 'Comment fixture post', body: 'Fixture post',
    authorRabbitryName: 'Fixture breeder', authorOwnerName: 'Fixture owner', authorSlug: 'fixture-breeder',
    createdAt: '2026-09-01T00:00:00Z', comments: [], likesCount: 0, commentsCount: 0,
  }] }));
  let submissions = 0;
  let releaseFirst!: () => void;
  const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
  await page.route('**/api/v1/community/posts/comment-post/comments', async (route) => {
    if (++submissions === 1) {
      await first;
      return route.fulfill({ status: 400, json: { error: 'Fixture rejects first attempt' } });
    }
    return route.fulfill({ status: 201, json: { id: 'comment-1', body: 'Keep this draft', authorRabbitryName: 'Fixture author',
      authorSlug: 'fixture-author', createdAt: '2026-09-01T00:00:00Z' } });
  });
  await page.goto('/community');
  const post = page.getByRole('article').filter({ hasText: 'Comment fixture post' });
  const input = post.getByRole('textbox', { name: 'Write a comment' });
  await input.fill('Keep this draft');
  try {
    await input.evaluate((element) => {
      const form = element.closest('form')!;
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(post.getByRole('status')).toHaveText('Posting comment…');
    await expect(post.getByRole('button', { name: 'Posting…' })).toBeDisabled();
  } finally {
    releaseFirst();
  }
  await expect(post.getByRole('alert')).toContainText('Your text was kept.');
  expect(submissions).toBe(1);
  await expect(input).toHaveValue('Keep this draft');
  await expect(input).toBeFocused();
  await post.getByRole('button', { name: 'Reply' }).click();
  await expect(post.getByText('Keep this draft', { exact: true })).toBeVisible();
  await expect(input).toHaveValue('');
  await expect(post.getByRole('alert')).toHaveCount(0);
  expect(submissions).toBe(2);
});
