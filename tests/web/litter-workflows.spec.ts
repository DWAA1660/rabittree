import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function openFixtureLitter(page: Page, request: APIRequestContext, name: string) {
  const email = `litter-${name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Litter Breeder', rabbitryName: 'Test Litter Rabbitry', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const litterRes = await request.post('/api/v1/litters', { headers, data: { bredDate: '2027-07-01', code: 'TEST-LITTER' } });
  expect(litterRes.status()).toBe(201);
  const { litter: { id } } = await litterRes.json();
  const kindled = await request.put(`/api/v1/litters/${id}`, {
    headers, data: { kindleDate: '2027-08-01', bornAlive: 3, autoGenerateKits: true },
  });
  expect(kindled.status()).toBe(200);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/litters/${id}`);
  await expect(page.getByRole('heading', { name: 'Litter TEST-LITTER', exact: true })).toBeVisible();
  return { headers, id };
}

test('promotes several kits without leaving the list or resetting its filter', async ({ page, request }, info) => {
  const { headers, id } = await openFixtureLitter(page, request, `kit-${info.project.name}`);
  const filter = page.getByRole('combobox', { name: 'Filter kits' });
  await filter.selectOption('unpromoted');
  const promote = page.getByRole('button', { name: 'Promote', exact: true });
  await promote.first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('weight history carry over');
  await dialog.getByRole('button', { name: 'Promote to herd' }).click();
  await expect(dialog.getByRole('link', { name: 'View rabbit' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Stay here' }).click();
  await expect(page).toHaveURL(new RegExp(`/litters/${id}$`));
  await expect(filter).toHaveValue('unpromoted');
  await expect(promote).toHaveCount(2);
  await promote.first().click();
  await dialog.getByRole('button', { name: 'Promote to herd' }).click();
  await dialog.getByRole('button', { name: 'Stay here' }).click();
  await expect(promote).toHaveCount(1);
  const litter = await request.get(`/api/v1/litters/${id}`, { headers });
  const { kits } = await litter.json();
  expect(kits.filter((kit: { promotedRabbitId?: string }) => kit.promotedRabbitId)).toHaveLength(2);
});

test('shows contradictions near the date field and retains edits after a failed save', async ({ page, request }, info) => {
  const { id } = await openFixtureLitter(page, request, `date-${info.project.name}`);
  await page.getByRole('button', { name: 'Edit Litter' }).click();
  const wean = page.getByLabel('Weaning date');
  await wean.fill('2027-07-28');
  await expect(wean).toHaveAttribute('aria-invalid', 'true');
  const save = page.getByRole('button', { name: 'Save Litter', exact: true });
  await expect(save).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Document a historical correction' }).check();
  const reason = page.getByRole('textbox', { name: /Reason for keeping these dates/ });
  await reason.fill('Original dates from earlier paper records.');
  await page.route(`**/api/v1/litters/${id}`, (route) => route.request().method() === 'PUT'
    ? route.fulfill({ status: 400, json: { error: 'Fixture save unavailable' } })
    : route.continue(), { times: 1 });
  await save.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Fixture save unavailable' })).toBeVisible();
  await expect(wean).toHaveValue('2027-07-28');
  await expect(reason).toHaveValue('Original dates from earlier paper records.');
  await reason.fill('Original dates from the corrected paper records.');
  await save.click();
  await expect(save).toHaveCount(0);
  await expect(page.getByText('Historical date correction', { exact: true })).toBeVisible();
});

test('a queued date edit does not replace the last confirmed litter state', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'One retryable-response fixture is enough.');
  const { id } = await openFixtureLitter(page, request, 'queued-dates');
  await page.getByRole('button', { name: 'Edit Litter' }).click();
  const wean = page.getByLabel('Weaning date');
  await wean.fill('2027-09-01');
  await page.route(`**/api/v1/litters/${id}`, (route) => route.request().method() === 'PUT'
    ? route.fulfill({ status: 503, json: { error: 'Fixture response awaiting sync' } })
    : route.continue());
  await page.getByRole('button', { name: 'Save Litter', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Changes queued for sync' })).toBeVisible();
  await expect(wean).toHaveValue('2027-09-01');
  await expect(page.getByRole('heading', { name: 'Litter TEST-LITTER', exact: true })).toBeVisible();
});
