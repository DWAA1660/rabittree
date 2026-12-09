import { expect, test } from '@playwright/test';

test('notification failure keeps the last successful history and filters without changing the badge', async ({ page, request, context }, info) => {
  const email = `audit-notifications-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registered = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Notification fixture', rabbitryName: 'Notification fixture', seedDemo: false,
  } });
  expect(registered.status()).toBe(201);
  const items = [
    { id: 'm1', kind: 'message', title: 'Synthetic message', unread: true },
    { id: 'i1', kind: 'inquiry', title: 'Synthetic inquiry', unread: false },
    { id: 't1', kind: 'transfer', title: 'Synthetic transfer', unread: true },
    { id: 'r1', kind: 'reservation', title: 'Synthetic route event', unread: true },
  ].map((item) => ({ ...item, subtitle: 'Audit fixture', body: 'No live records.', actionUrl: '/messages', createdAt: '2026-01-01T00:00:00.000Z' }));
  let releaseInitial!: () => void;
  const initial = new Promise<void>((resolve) => { releaseInitial = resolve; });
  let response: 'blocked' | 'fail' | 'full' | 'empty' = 'blocked';
  await page.route('**/api/v1/notifications', async (route) => {
    const current = response;
    if (current === 'blocked') await initial;
    if (current === 'blocked' || current === 'fail') {
      await route.fulfill({ status: 503, json: { error: 'Synthetic upstream failure.' } });
      return;
    }
    const empty = current === 'empty';
    await route.fulfill({ json: {
      items: empty ? [] : items, unreadCount: empty ? 0 : 3, dmUnreadCount: empty ? 0 : 1,
      inquiryUnreadCount: 0, transferPendingCount: empty ? 0 : 1,
      reservationPendingCount: empty ? 0 : 1, readThrough: '2026-01-02T00:00:00.000Z',
    } });
  });

  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  await expect(page.getByText('Loading notifications…')).toBeVisible();
  await expect(page.getByText(/all caught up/i)).toHaveCount(0);
  response = 'fail';
  releaseInitial();
  await expect(page.getByText('Could not refresh notifications.')).toBeVisible();

  response = 'full';
  await page.getByRole('button', { name: 'Retry notifications' }).click();
  const badge = page.getByRole('button', { name: 'Notifications, 3 new' });
  await expect(badge).toBeVisible();
  const type = page.getByLabel('Type', { exact: true });
  await type.selectOption('inquiry');
  await expect(page.getByText('Synthetic inquiry')).toBeVisible();
  await expect(page.getByText('Synthetic message')).toHaveCount(0);
  await page.getByLabel('Unread only').check();
  await expect(page.getByText('No loaded notifications match these filters.')).toBeVisible();
  await expect(badge).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).press('Enter');
  await expect(page.getByText('Synthetic message')).toBeVisible();
  await expect(page.getByText('Synthetic transfer')).toBeVisible();
  await expect(page.getByText('Synthetic route event')).toBeVisible();

  response = 'fail';
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('rabbittree:notifications-refresh')));
  await expect(page.getByText(/Last updated at/)).toBeVisible();
  await expect(badge).toBeVisible();
  await expect(page.getByText('Synthetic inquiry')).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/you’re offline/i)).toBeVisible();
  await expect(badge).toBeVisible();
  response = 'empty';
  await context.setOffline(false);
  await expect(page.getByText(/all caught up/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
});
