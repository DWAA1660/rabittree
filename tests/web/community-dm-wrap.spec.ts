import { expect, test } from '@playwright/test';

test('a long direct message link wraps in the bubble while preserving explicit newlines', async ({ page, request }, info) => {
  const email = `dm-wrap-${info.project.name}@example.test`;
  const password = 'synthetic-test-password';
  const result = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'DM fixture', rabbitryName: 'Fixture Rabbitry', seedDemo: false },
  });
  expect(result.status()).toBe(201);
  const url = 'https://example.test/rabbit/' + 'SyntheticToken'.repeat(18);
  const last = 'Keep this on its own line';
  await page.route('**/api/v1/community/messages/dm-wrap-fixture', route => route.fulfill({ json: {
    partner: { userId: 'dm-wrap-fixture', slug: 'synthetic-breeder', rabbitryName: 'Synthetic partner', ownerName: 'Fixture owner', location: '' },
    messages: [{ id: 'long-link', senderUserId: 'dm-wrap-fixture', body: `${url}\n${last}`, createdAt: '2026-12-09T00:00:00Z', rabbitSummary: null }],
  } }));
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  await page.goto('/community?tab=messages&message=dm-wrap-fixture');
  const body = page.getByText(url + ' ' + last, { exact: true });
  await expect(body).toBeVisible();
  const measured = await body.evaluate((element, urlLength) => {
    const node = element.firstChild!;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, urlLength);
    const linkLines = Array.from(range.getClientRects());
    range.setStart(node, urlLength + 1);
    range.setEnd(node, node.textContent!.length);
    const lastLine = Array.from(range.getClientRects())[0];
    const bounds = element.getBoundingClientRect();
    return {
      contained: [...linkLines, lastLine].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1),
      newLine: lastLine.top > linkLines[linkLines.length - 1].top,
      lines: linkLines.length,
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    };
  }, url.length);
  expect(measured.contained).toBe(true);
  expect(measured.newLine).toBe(true);
  expect(measured.lines).toBeGreaterThan(1);
  expect(measured.scrollWidth).toBe(measured.width);
  const send = page.getByRole('button', { name: 'Send', exact: true });
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeInViewport();
});
