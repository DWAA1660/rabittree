import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  const email = `audit-post-actions-${key}@example.test`;
  const password = 'fixture-only-password';
  const created = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Community fixture', rabbitryName: 'Community test rabbitry', seedDemo: false },
  });
  expect(created.status()).toBe(201);
  const body = await created.json();
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  return body.user.id as string;
}

function fixturePost(userId: string, body = 'Original text') {
  return { id: 'actions-post', userId, postType: 'update', title: 'Post actions fixture', body, breedTag: '',
    authorRabbitryName: 'Fixture breeder', authorOwnerName: 'Fixture owner', authorSlug: 'fixture-breeder',
    createdAt: '2026-09-01T00:00:00Z', comments: [], likesCount: 0, commentsCount: 0, likedByMe: false };
}

test('keeps the original post and draft on rejected edit and requires explicit discard', async ({ page, request }, info) => {
  const userId = await login(page, request, `edit-${info.project.name}`);
  let saved = 'Original text';
  let fail = true;
  await page.route(/\/api\/v1\/community\/posts\?/, (route) => route.fulfill({ json: [fixturePost(userId, saved)] }));
  await page.route('**/api/v1/community/posts/actions-post', (route) => {
    if (fail) return route.fulfill({ status: 400, json: { error: 'Fixture rejected edit' } });
    saved = route.request().postDataJSON().body;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/community');
  const card = page.getByRole('article').filter({ hasText: 'Post actions fixture' });
  await card.getByRole('button', { name: 'Edit post' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit Post' });
  const body = dialog.getByRole('textbox', { name: 'Post text' });
  await body.fill('Edited draft');
  await dialog.getByRole('button', { name: 'Save Post' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Your changes were kept.');
  await expect(body).toHaveValue('Edited draft');
  await expect(card.getByText('Original text', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog.getByText('Discard unsaved changes to this post?')).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(body).toHaveValue('Edited draft');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText('Original text', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Edit post' }).click();
  await body.fill('Confirmed edit');
  fail = false;
  await dialog.getByRole('button', { name: 'Save Post' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText('Confirmed edit', { exact: true })).toBeVisible();
});

test('announces reaction state and avoids overlapping toggles', async ({ page, request }, info) => {
  await login(page, request, `reaction-${info.project.name}`);
  let count = 0;
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/v1\/community\/posts\?/, (route) => route.fulfill({ json: [fixturePost('author')] }));
  await page.route('**/api/v1/community/posts/actions-post/like', async (route) => {
    if (++count === 1) {
      await waiting;
      return route.fulfill({ status: 400, json: { error: 'Fixture rejected reaction' } });
    }
    return route.fulfill({ json: { liked: true, likesCount: 1 } });
  });
  await page.goto('/community');
  const card = page.getByRole('article').filter({ hasText: 'Post actions fixture' });
  const like = card.getByRole('button', { name: /Like post/ });
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  try {
    await like.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(like).toHaveAttribute('aria-disabled', 'true');
  } finally {
    release();
  }
  await expect(card.getByRole('alert')).toContainText('Could not confirm the reaction');
  await expect(like).toHaveAttribute('aria-disabled', 'false');
  expect(count).toBe(1);
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toHaveAccessibleName('Like post, 1 like');
  expect(count).toBe(2);
});
