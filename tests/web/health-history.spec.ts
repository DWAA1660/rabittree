import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function openHealth(page: Page, request: APIRequestContext, fixture: string) {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `health-${fixture}@example.test`, password: 'fixture-only-password',
    ownerName: 'Health fixture', rabbitryName: `Health ${fixture}`, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  async function createRecord(name: string, title: string, date: string, recordType: string) {
    const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name, sex: 'doe', breed: 'Holland Lop' } });
    expect(rabbit.status()).toBe(201);
    const { id: rabbitId } = await rabbit.json();
    const record = await request.post('/api/v1/health', { headers, data: { rabbitId, title, date, recordType, costCents: 100 } });
    expect(record.status()).toBe(201);
    return { id: (await record.json()).id as string, rabbitId };
  }
  const blue = await createRecord('Bluebell', 'First fixture', '2027-04-14', 'treatment');
  const dot = await createRecord('Dottie', 'Second fixture', '2027-04-18', 'vet_visit');
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto('/health');
  const history = page.getByRole('region', { name: 'Health history', exact: true });
  await expect(history.getByText('First fixture', { exact: true })).toBeVisible();
  await expect(history.getByText('Second fixture', { exact: true })).toBeVisible();
  return { history, blue, dot };
}

test('health filters are independent and survive editing', async ({ page, request }, info) => {
  const { history, blue } = await openHealth(page, request, `filters-${info.project.name}`);
  const search = history.getByRole('searchbox', { name: 'Search health history' });
  const animal = history.getByLabel('Filter by animal');
  const type = history.getByLabel('Filter by record type');
  const from = history.getByLabel('History start date');
  const to = history.getByLabel('History end date');
  const addTitle = page.getByPlaceholder('Title (e.g. RHDV2 Booster, Ear Mite Dose)');
  await addTitle.fill('An independent new draft');
  await search.fill('bluebell');
  await expect(addTitle).toHaveValue('An independent new draft');
  await animal.selectOption(blue.rabbitId);
  await type.selectOption('treatment');
  await from.fill('2027-04-14');
  await to.fill('2027-04-14');
  await expect(history.getByText('Showing 1 of 2 health records.')).toBeVisible();
  await expect(history.getByText('Second fixture', { exact: true })).toHaveCount(0);
  await history.getByRole('button', { name: 'Edit record' }).click();
  await addTitle.fill('Edited fixture');
  await page.getByRole('button', { name: 'Update Health Record' }).click();
  await expect(history.getByText('Edited fixture', { exact: true })).toBeVisible();
  await expect(search).toHaveValue('bluebell');
  await expect(animal).toHaveValue(blue.rabbitId);
  await expect(type).toHaveValue('treatment');
  await expect(from).toHaveValue('2027-04-14');
  await expect(to).toHaveValue('2027-04-14');
  await search.fill('does not match');
  await expect(history.getByText('No records match these filters.')).toBeVisible();
  await expect(history.getByText('No medical records logged yet.')).toHaveCount(0);
  await history.getByRole('button', { name: 'Clear history filters' }).click();
  await expect(history.getByText('Showing 2 of 2 health records.')).toBeVisible();
});

test('a stale expense response cannot move focus, reorder records, or replace another disclosure', async ({ page, request }, info) => {
  const { history, blue, dot } = await openHealth(page, request, `expense-${info.project.name}`);
  const first = history.getByRole('button', { name: 'Expense history for First fixture' });
  const second = history.getByRole('button', { name: 'Expense history for Second fixture' });
  const all = history.getByRole('button', { name: /Expense history for/ });
  await expect(all.nth(0)).toHaveAccessibleName('Expense history for Second fixture');
  let asked!: () => void;
  let release!: () => void;
  let done!: () => void;
  const started = new Promise<void>((resolve) => { asked = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const settled = new Promise<void>((resolve) => { done = resolve; });
  const event = (amountCents: number) => ({ changedAt: '2027-04-16T10:00:00Z',
    before: { amountCents: 100, date: '2027-04-14', description: '' },
    after: { amountCents, date: '2027-04-14', description: '' } });
  await page.route(`**/health/${blue.id}/expense`, async (route) => {
    asked();
    try { await gate; await route.fulfill({ json: { history: [event(9900)] } }); }
    catch { /* Chromium can abort the stale response before interception completes. */ }
    finally { done(); }
  });
  await page.route(`**/health/${dot.id}/expense`, (route) => route.fulfill({ json: { history: [event(7600)] } }));

  await first.focus();
  await page.keyboard.press('Enter');
  await started;
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await expect(first).toBeFocused();
  try {
    await second.focus();
    await page.keyboard.press('Space');
    const panel = history.getByRole('region', { name: 'Expense history for Second fixture' });
    await expect(panel).toContainText('76.00');
    await expect(second).toBeFocused();
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await expect(second).toHaveAttribute('aria-expanded', 'true');
  } finally {
    release();
  }
  await settled;
  await expect(second).toBeFocused();
  await expect(history).not.toContainText('99.00');
  await expect(all.nth(0)).toHaveAccessibleName('Expense history for Second fixture');
  await expect(all.nth(1)).toHaveAccessibleName('Expense history for First fixture');
});
