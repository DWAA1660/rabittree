import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('keeps independent transfer-status filters while reviewing and updating transfer history', async ({ page, request }, info) => {
  const runId = randomUUID();
  const email = `audit-transfer-filters-${info.project.name}-${runId}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Transfer QA', rabbitryName: `Transfer ${runId}`, seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const date = '2026-04-03T13:00:00.000Z';
  const transfer = (name: string, status: string) => ({
    id: name, rabbitName: name, rabbitPrefix: '', transferToken: name, status,
    sellerRabbitryName: 'Synthetic seller', recipientRabbitryName: 'Synthetic recipient',
    createdAt: date, ancestorsCount: 2, photosCount: 0,
  });
  const incoming = [
    transfer('Incoming pending', 'pending'),
    transfer('Incoming accepted', 'accepted'),
    transfer('Incoming revoked', 'cancelled'),
    transfer('Incoming declined', 'declined'),
  ];
  const sent = [transfer('Sent pending', 'pending'), transfer('Sent accepted', 'accepted')];
  let transferRefreshFails = false;
  await page.route('**/api/v1/transfers', (route) =>
    transferRefreshFails
      ? route.fulfill({ status: 503, json: { error: 'Transfer fixture unavailable' } })
      : route.fulfill({ json: { incoming, sent } }));
  await page.route('**/api/v1/transfers/*/decline', async (route) => {
    incoming[0].status = 'declined';
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/rabbits?transfers=1');
  const inbox = page.getByRole('region', { name: 'Incoming transfers' });
  const outbox = page.getByRole('region', { name: 'Sent transfers' });
  const incomingStatus = inbox.getByRole('combobox', { name: 'Filter incoming transfers by status' });
  const sentStatus = outbox.getByRole('combobox', { name: 'Filter sent transfers by status' });
  await incomingStatus.selectOption('pending');
  await sentStatus.selectOption('accepted');
  await expect(inbox.getByText('Incoming pending', { exact: true })).toBeVisible();
  await expect(inbox.getByText('Incoming accepted', { exact: true })).toHaveCount(0);
  await expect(outbox.getByText('Sent accepted', { exact: true })).toBeVisible();
  await expect(outbox.getByRole('button', { name: 'Copy Claim Link' })).toHaveCount(0);
  await expect(inbox.locator('time')).toHaveAttribute('datetime', date);
  await expect(inbox.getByRole('link', { name: 'Review & Accept' })).toBeVisible();
  await page.reload();
  await expect(incomingStatus).toHaveValue('pending');
  await expect(sentStatus).toHaveValue('accepted');
  page.once('dialog', (dialog) => dialog.accept());
  await inbox.getByRole('button', { name: 'Decline', exact: true }).click();
  await expect(inbox.getByText('No incoming transfers match this status.')).toBeVisible();
  await expect(incomingStatus).toHaveValue('pending');
  await expect(sentStatus).toHaveValue('accepted');
  await incomingStatus.selectOption('declined');
  await expect(inbox.getByText('Incoming pending', { exact: true })).toBeVisible();
  await expect(inbox.getByRole('button', { name: 'Decline', exact: true })).toHaveCount(0);
  await incomingStatus.selectOption('cancelled');
  await expect(inbox.getByText('Incoming revoked', { exact: true })).toBeVisible();
  await expect(inbox.locator('span').filter({ hasText: /^Revoked$/ })).toBeVisible();

  transferRefreshFails = true;
  await page.getByPlaceholder('Search name, tattoo, breed, variety, cage...').fill('fixture');
  await expect(page.getByRole('alert')).toContainText('Could not refresh pedigree transfers.');
  await expect(inbox.getByText('Incoming revoked', { exact: true })).toBeVisible();
  await expect(outbox.getByText('Sent accepted', { exact: true })).toBeVisible();

  transferRefreshFails = false;
  await page.getByRole('button', { name: 'Retry transfers' }).click();
  await expect(page.getByRole('button', { name: 'Retry transfers' })).toHaveCount(0);
  await expect(incomingStatus).toHaveValue('cancelled');
  await expect(sentStatus).toHaveValue('accepted');
});
