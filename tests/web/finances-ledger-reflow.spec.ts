import { expect, test, type Locator } from '@playwright/test';

const longName = 'RidgelineContinentalChampionshipRabbitryCollective'.repeat(2).slice(0, 95);
const description = 'LIVESTOCK-SUPPLY-INVOICE-' + longName;

async function expectFullTextWithin(locator: Locator, boundary: Locator) {
  const box = await boundary.boundingBox();
  expect(box).not.toBeNull();
  const lines = await locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return Array.from(range.getClientRects(), ({ left, right }) => ({ left, right }));
  });
  expect(lines.length).toBeGreaterThan(0);
  for (const { left, right } of lines) {
    expect(left).toBeGreaterThanOrEqual(box!.x - 1);
    expect(right).toBeLessThanOrEqual(box!.x + box!.width + 1);
  }
}

test('ledger text, exact totals and row actions remain usable across narrow and wide views', async ({ page, request }, info) => {
  const email = `ledger-reflow-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Finance breeder', rabbitryName: 'Finance layout fixture', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const rabbit = await request.post('/api/v1/rabbits', {
    headers, data: { name: longName, breed: 'Rex', sex: 'doe' },
  });
  expect(rabbit.status()).toBe(201);
  const contact = await request.post('/api/v1/contacts', {
    headers, data: { name: longName, contactType: 'buyer' },
  });
  expect(contact.status()).toBe(201);
  const income = await request.post('/api/v1/finances/transactions', {
    headers, data: { type: 'income', category: 'Other Income', amountCents: 12345678, date: '2027-04-01',
      description, rabbitId: (await rabbit.json()).id, contactId: (await contact.json()).id },
  });
  expect(income.status()).toBe(201);
  const expense = await request.post('/api/v1/finances/transactions', {
    headers, data: { type: 'expense', category: 'Feed & Pellets', amountCents: 112345689, date: '2027-04-05',
      description: 'Layout expense' },
  });
  expect(expense.status()).toBe(201);

  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(email);
  await auth.getByLabel('Password', { exact: true }).fill(password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/finances');
  const row = page.locator(`[id="expense-${(await income.json()).id}"]`);
  await expect(row.getByText(description, { exact: true })).toBeVisible();

  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expectFullTextWithin(row.getByText(description, { exact: true }), row);
    await expectFullTextWithin(row.getByText(`• 🐇 ${longName}`, { exact: true }), row);
    await expectFullTextWithin(row.getByText(`• 👤 ${longName}`, { exact: true }), row);
    for (const [label, value] of [['Total Income', '$123,456.78'], ['Total Expenses', '$1,123,456.89'], ['Net Profit', '-$1,000,000.11']]) {
      const card = page.getByText(label, { exact: true }).locator('..');
      const amount = card.getByText(value, { exact: true });
      await expect(amount).toBeVisible();
      await expectFullTextWithin(amount, amount);
      expect(await amount.evaluate((element) => getComputedStyle(element).textOverflow)).not.toBe('ellipsis');
    }
    for (const name of ['Edit transaction', 'Delete transaction']) {
      const bounds = await row.getByRole('button', { name }).boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await row.getByRole('button', { name: 'Edit transaction' }).click();
  const form = page.getByRole('form', { name: 'Ledger entry' });
  await expect(form.getByPlaceholder(/Description/)).toHaveValue(description);
  await expect(form.getByLabel('Amount (USD)', { exact: true })).toHaveValue('123456.78');
});