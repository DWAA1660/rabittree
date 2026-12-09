import { expect, test } from '@playwright/test';

test('review compares conflicted offline fields without overwriting the server record', async ({ page, request }, info) => {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `offline-conflict-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Conflict fixture', rabbitryName: 'Conflict fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token, user } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/rabbits', {
    headers, data: { name: 'Conflict fixture rabbit', notes: 'Newer server note' },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const operationId = '20b424b8-6c00-4151-b4e8-2f1812c8be56';
  const queueKey = `rabbittree_offline_queue_v2:${encodeURIComponent(user.id)}:${operationId}`;
  const operation = {
    id: operationId, path: `/rabbits/${id}`, method: 'PUT',
    body: JSON.stringify({ notes: 'My queued note' }), baseline: { notes: 'Note before going offline' },
    queuedAt: '2027-01-07T12:00:00.000Z', label: 'Update rabbit', attempted: true,
    conflict: true, failure: 'The change conflicts with a newer record.',
  };
  await page.addInitScript(({ token, queueKey, operation }) => {
    localStorage.setItem('rabbittree_token', token);
    localStorage.setItem(queueKey, JSON.stringify(operation));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { throw new Error('Fixture clipboard unavailable'); },
    } });
  }, { token, queueKey, operation });
  let attemptedWrites = 0;
  await page.route(`**/api/v1/rabbits/${id}`, (route) => {
    if (route.request().method() !== 'GET') attemptedWrites++;
    return route.continue();
  });
  await page.goto('/');
  const outbox = page.getByRole('region', { name: 'Save status and offline outbox' });
  const review = outbox.getByRole('button', { name: 'Review conflict' });
  await expect(outbox.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
  await review.click();
  let dialog = page.getByRole('dialog', { name: 'Review offline conflict' });
  await expect(dialog).toContainText('Conflict fixture rabbit');
  await expect(dialog).toContainText('notes · Changed on server');
  await expect(dialog).toContainText('Server: Newer server note');
  await expect(dialog).toContainText('Your edit: My queued note');
  await dialog.getByRole('button', { name: 'Copy pending values' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Copy this draft manually' })).toHaveValue(/My queued note/);
  await dialog.getByRole('link', { name: 'Open record to reapply' }).click();
  await expect(page).toHaveURL(new RegExp(`/rabbits/${id}$`));
  await expect(review).toBeVisible();
  expect(attemptedWrites).toBe(0);

  await review.click();
  dialog = page.getByRole('dialog', { name: 'Review offline conflict' });
  await dialog.getByRole('button', { name: 'Discard draft', exact: true }).click();
  await dialog.getByRole('button', { name: 'Keep draft' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Discard draft', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm discard' }).click();
  await expect(review).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), queueKey)).toBeNull();
  const final = await request.get(`/api/v1/rabbits/${id}`, { headers });
  expect((await final.json()).rabbit.notes).toBe('Newer server note');
  expect(attemptedWrites).toBe(0);
});
