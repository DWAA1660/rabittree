import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function login(page: Page, request: APIRequestContext, key: string) {
  const email = `finance-form-${key}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Finance breeder', rabbitryName: 'Test Finances', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(email);
  await auth.getByLabel('Password', { exact: true }).fill(password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  return { Authorization: `Bearer ${token}` };
}

const fixtureEntry = {
  type: 'expense', category: 'feed', amountCents: 799, date: '2027-05-05', description: 'Fixture Feed',
};

test('a failed finance panel does not hide other panels and retries only its own request', async ({ page, request }, info) => {
  const headers = await login(page, request, `panel-${info.project.name}`);
  expect((await request.post('/api/v1/finances/transactions', { headers, data: fixtureEntry })).status()).toBe(201);
  let contactAttempts = 0;
  let ledgerAttempts = 0;
  await page.route('**/api/v1/finances/transactions', async (route) => {
    if (route.request().method() === 'GET') ledgerAttempts++;
    await route.continue();
  });
  await page.route('**/api/v1/contacts', async (route) => {
    if (route.request().method() === 'GET' && ++contactAttempts === 1) {
      await route.fulfill({ status: 503, json: { error: 'Fixture contacts unavailable' } });
    } else await route.continue();
  });
  await page.goto('/finances');
  await expect(page.getByText('Fixture Feed', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load contacts for linking' })).toBeVisible();
  await page.getByRole('button', { name: 'Charts & Breeder ROI' }).click();
  await expect(page.getByRole('heading', { name: 'Monthly Cash Flow' })).toBeVisible();
  await page.getByRole('button', { name: /Contacts & Waitlist/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load contacts.' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry contacts', exact: true }).click();
  await expect(page.getByText('No contacts yet.')).toBeVisible();
  expect(contactAttempts).toBe(2);
  expect(ledgerAttempts).toBe(1);
});

test('failed ledger updates retain the draft and rapid repeat submits send one write', async ({ page, request }, info) => {
  const headers = await login(page, request, `ledger-${info.project.name}`);
  const added = await request.post('/api/v1/finances/transactions', { headers, data: fixtureEntry });
  expect(added.status()).toBe(201);
  const { id } = await added.json();
  let writes = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api/v1/finances/transactions/${id}`, async (route) => {
    if (route.request().method() === 'PUT' && ++writes === 1) {
      await gate;
      await route.fulfill({ status: 422, json: { error: 'Fixture ledger rejection' } });
    } else await route.continue();
  });
  await page.goto('/finances');
  await page.getByRole('button', { name: 'Edit transaction' }).click();
  const form = page.getByRole('form', { name: 'Ledger entry' });
  const desc = form.getByPlaceholder(/Description/);
  await desc.fill('Updated Fixture Feed');
  try {
    await form.evaluate((element: HTMLFormElement) => {
      element.requestSubmit();
      element.requestSubmit();
    });
    await expect(form.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await expect.poll(() => writes).toBe(1);
  } finally {
    release();
  }
  await expect(form.getByRole('alert')).toContainText('Fixture ledger rejection');
  await expect(desc).toHaveValue('Updated Fixture Feed');
  await expect(form.getByLabel(/Amount/)).toHaveValue('7.99');
  await form.getByRole('button', { name: 'Update Entry' }).click();
  await expect(page.getByText('Updated Fixture Feed', { exact: true })).toBeVisible();
  expect(writes).toBe(2);
});

test('contact creation can be retried with its intact draft after rejection', async ({ page, request }, info) => {
  await login(page, request, `contact-${info.project.name}`);
  let failed = false;
  await page.route('**/api/v1/contacts', async (route) => {
    if (route.request().method() === 'POST' && !failed) {
      failed = true;
      await route.fulfill({ status: 422, json: { error: 'Fixture contact rejection' } });
    } else await route.continue();
  });
  await page.goto('/finances');
  await page.getByRole('button', { name: /Contacts & Waitlist/ }).click();
  const form = page.getByRole('form', { name: 'Contact details' });
  const name = form.getByPlaceholder('Contact Name *');
  const email = form.getByPlaceholder('Email', { exact: true });
  const save = form.getByRole('button', { name: 'Save Contact' });
  await name.fill('Fixture Contact');
  await email.fill('contact@example.test');
  await save.press('Enter');
  await expect(form.getByRole('alert')).toContainText('Fixture contact rejection');
  await expect(name).toHaveValue('Fixture Contact');
  await expect(email).toHaveValue('contact@example.test');
  await expect(save).toBeEnabled();
  await save.press('Enter');
  await expect(page.getByText('Fixture Contact', { exact: true })).toBeVisible();
});
