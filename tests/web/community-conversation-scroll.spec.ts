import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  const email = `audit-chat-scroll-${key}@example.test`;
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

test('keeps an older message anchored when refresh adds a message below', async ({ page, request }, info) => {
  await login(page, request, info.project.name);
  const partner = { userId: 'scroll-fixture', rabbitryName: 'Scroll fixture', ownerName: 'Synthetic owner', location: '', slug: 'scroll-fixture' };
  const row = (i: number) => ({
    id: `message-${i}`, senderUserId: partner.userId, recipientUserId: 'fixture-current-user',
    body: `Fixture message ${i}`, createdAt: '2026-09-01T12:00:00Z',
  });
  let latest = 40;
  await page.route('**/api/v1/community/messages/scroll-fixture', (route) =>
    route.fulfill({ json: { partner, messages: Array.from({ length: latest }, (_, i) => row(i + 1)) } }));
  await page.goto('/community?tab=messages&message=scroll-fixture');
  const viewport = page.getByRole('region', { name: 'Messages with Scroll fixture' });
  await expect(viewport.getByText('Fixture message 40', { exact: true })).toBeVisible();
  await expect.poll(() => viewport.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(25);
  const jump = page.getByRole('button', { name: 'Jump to latest' });
  await viewport.evaluate((node) => {
    const item = node.querySelector<HTMLElement>('[data-conversation-message-id="message-8"]')!;
    node.scrollTop += item.getBoundingClientRect().top - node.getBoundingClientRect().top - 4;
  });
  const offset = () => viewport.evaluate((node) => Math.round(
    node.querySelector<HTMLElement>('[data-conversation-message-id="message-8"]')!.getBoundingClientRect().top - node.getBoundingClientRect().top,
  ));
  await expect.poll(offset).toBe(4);
  await expect(jump).toHaveCount(0);

  latest = 41;
  await expect(jump).toBeVisible({ timeout: 15000 });
  await expect(viewport.getByText('Fixture message 41', { exact: true })).toHaveCount(1);
  await expect.poll(offset).toBe(4);
  await jump.click();
  await expect.poll(() => viewport.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(25);
  await expect(jump).toHaveCount(0);
  await expect(viewport).toBeFocused();

  latest = 42;
  await expect(viewport.getByText('Fixture message 42', { exact: true })).toHaveCount(1, { timeout: 15000 });
  await expect(jump).toHaveCount(0);
  await expect.poll(() => viewport.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(25);
});
