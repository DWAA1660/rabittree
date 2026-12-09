import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function openFeedingFixture(page: Page, request: APIRequestContext, key: string, withLog = false) {
  const email = `pellet-recovery-${key}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Feeding Fixture', rabbitryName: 'Feeding Fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await registration.json()).token };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name: 'Feeding fixture rabbit', sex: 'buck' } });
  expect(rabbit.status()).toBe(201);
  const data = await rabbit.json();
  const id = (data.rabbit ?? data).id as string;
  let pelletId: string | undefined;
  if (withLog) {
    const log = await request.post(`/api/v1/rabbits/${id}/pellets`, {
      headers, data: { amount: 3.5, unit: 'oz', recordedAt: '2027-08-01', notes: 'Fixture feeding to remove' },
    });
    expect(log.status()).toBe(201);
    pelletId = (await log.json()).id;
  }
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/rabbits/${id}`);
  await expect(page.getByRole('heading', { name: 'Pellet Intake' })).toBeVisible();
  return { id, pelletId };
}

test('feeding form blocks repeated submits and preserves rejected or queued values', async ({ page, request }, info) => {
  const { id } = await openFeedingFixture(page, request, `save-${info.project.name}`);
  let release!: () => void;
  const delay = new Promise<void>((resolve) => { release = resolve; });
  let calls = 0;
  await page.route(`**/api/v1/rabbits/${id}/pellets`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    if (++calls === 1) {
      await delay;
      return route.fulfill({ status: 422, json: { error: 'Synthetic feeding rejection' } });
    }
    return route.fulfill({ status: 503, json: { error: 'Synthetic temporary outage' } });
  });
  const form = page.getByRole('form', { name: 'Feeding log form' });
  const amount = form.getByLabel('Feeding amount');
  const unit = form.getByLabel('Feeding unit');
  const date = form.getByLabel('Feeding date');
  const note = form.getByLabel('Feeding note');
  await amount.fill('2.5');
  await unit.selectOption('cups');
  await date.fill('2027-08-02');
  await note.fill('Keep this feeding draft');
  try {
    await form.evaluate((element: HTMLFormElement) => {
      element.requestSubmit();
      element.requestSubmit();
    });
    await expect.poll(() => calls).toBe(1);
    await expect(form.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  } finally {
    release();
  }
  await expect(form.getByRole('alert')).toContainText('offline outbox');
  await expect(amount).toHaveValue('2.5');
  await expect(unit).toHaveValue('cups');
  await expect(date).toHaveValue('2027-08-02');
  await expect(note).toHaveValue('Keep this feeding draft');
  expect(calls).toBe(1);
  await note.fill('Corrected feeding draft');
  await form.getByRole('button', { name: 'Log', exact: true }).click();
  await expect(form.getByRole('status')).toContainText('The server has not confirmed it');
  await expect(form.getByRole('button', { name: 'Log', exact: true })).toBeDisabled();
  await expect(note).toHaveValue('Corrected feeding draft');
  await expect(page.getByText('No pellet feedings logged yet.')).toBeVisible();
});

test('feeding removal confirms the exact log and updates recent and weekly views only after success', async ({ page, request }, info) => {
  const { id, pelletId } = await openFeedingFixture(page, request, `remove-${info.project.name}`, true);
  let attempts = 0;
  await page.route(`**/api/v1/rabbits/${id}/pellets/${pelletId}`, (route) => ++attempts === 1
    ? route.fulfill({ status: 503, json: { error: 'Fixture deletion unavailable' } })
    : route.continue());
  const trigger = page.getByRole('button', { name: 'Remove feeding log: 3.5 oz on 2027-08-01' });
  const dialog = page.getByRole('dialog', { name: 'Remove this feeding log?' });
  await expect(page.getByText('Avg: 3.5 oz/day')).toBeVisible();
  await trigger.click();
  await expect(dialog).toContainText('3.5 oz recorded on 2027-08-01');
  await dialog.getByRole('button', { name: 'Keep feeding log' }).click();
  await expect(trigger).toBeFocused();
  expect(attempts).toBe(0);

  await trigger.click();
  const confirm = dialog.getByRole('button', { name: 'Remove feeding log', exact: true });
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Fixture deletion unavailable');
  await expect(page.getByText('Avg: 3.5 oz/day')).toBeVisible();
  expect(attempts).toBe(1);
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('form', { name: 'Feeding log form' }).getByRole('status')).toHaveText('Feeding log removed.');
  await expect(page.getByText('Avg: 3.5 oz/day')).toHaveCount(0);
  await expect(page.getByText('Fixture feeding to remove')).toHaveCount(0);
  expect(attempts).toBe(2);
});
