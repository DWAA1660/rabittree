import { expect, test } from '@playwright/test';

test('weight drafts survive rejected saves and late acknowledgements cannot change another profile', async ({ page, request }, info) => {
  const email = `profile-weights-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Weight Fixture', rabbitryName: 'Weight Fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await signup.json()).token };
  async function newRabbit(name: string) {
    const response = await request.post('/api/v1/rabbits', { headers, data: { name, sex: 'buck', species: 'rabbit' } });
    expect(response.status()).toBe(201);
    const data = await response.json();
    return (data.rabbit ?? data).id as string;
  }
  const first = await newRabbit('Alder weight fixture');
  const second = await newRabbit('Birch weight fixture');
  const initial = await request.post(`/api/v1/rabbits/${first}/weights`, {
    headers, data: { weightGrams: 1000, recordedAt: '2027-07-30', notes: 'Existing measurement' },
  });
  expect(initial.status()).toBe(201);

  let releaseFailed!: () => void;
  let releaseLate!: () => void;
  const failedHold = new Promise<void>((resolve) => { releaseFailed = resolve; });
  const lateHold = new Promise<void>((resolve) => { releaseLate = resolve; });
  let writes = 0;
  await page.route(`**/api/v1/rabbits/${first}/weights`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    if (++writes === 1) {
      await failedHold;
      return route.fulfill({ status: 422, json: { error: 'Fixture weight rejected' } });
    }
    await lateHold;
    return route.continue();
  });
  await page.route(`**/api/v1/rabbits/${second}/weights`, (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 503, json: { error: 'Fixture temporarily offline' } })
    : route.continue());

  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/rabbits/${first}`);
  await page.getByRole('button', { name: 'Weights (1)', exact: true }).click();
  const form = page.getByRole('form', { name: 'Weight log form' });
  const pounds = form.getByLabel('Pounds', { exact: true });
  const ounces = form.getByLabel('Ounces', { exact: true });
  const date = form.getByLabel('Date', { exact: true });
  const notes = form.getByLabel('Notes', { exact: true });
  await pounds.fill('3');
  await ounces.fill('12.5');
  await date.fill('2027-08-01');
  await notes.fill('Alder initial draft');

  try {
    await form.evaluate((element: HTMLFormElement) => {
      element.requestSubmit();
      element.requestSubmit();
    });
    await expect.poll(() => writes).toBe(1);
    await expect(form.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Edit weight recorded 2027-07-30' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Delete weight recorded 2027-07-30' })).toBeDisabled();
  } finally {
    releaseFailed();
  }
  await expect(page.getByRole('button', { name: 'Edit weight recorded 2027-07-30' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Delete weight recorded 2027-07-30' })).toBeEnabled();
  await expect(form.getByRole('alert')).toContainText('offline outbox');
  await expect(pounds).toHaveValue('3');
  await expect(ounces).toHaveValue('12.5');
  await expect(date).toHaveValue('2027-08-01');
  await expect(notes).toHaveValue('Alder initial draft');
  await expect(form.getByRole('button', { name: 'Save Weight' })).toBeDisabled();
  expect(writes).toBe(1);

  await notes.fill('Alder revised draft');
  await form.getByRole('button', { name: 'Save Weight' }).click();
  try {
    await expect.poll(() => writes).toBe(2);
    await page.getByRole('link', { name: 'Back to Herd' }).click();
    await page.getByRole('link', { name: /Birch weight fixture/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Birch weight fixture', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Weights (0)', exact: true }).click();
    await pounds.fill('4');
    await ounces.fill('2');
    await date.fill('2027-08-02');
    await notes.fill('Birch draft');
  } finally {
    releaseLate();
  }
  await expect.poll(async () => {
    const record = await request.get(`/api/v1/rabbits/${first}`, { headers });
    return (await record.json()).weights.length;
  }).toBe(2);
  await expect(notes).toHaveValue('Birch draft');
  await expect(pounds).toHaveValue('4');
  await expect(form.getByText('Weight saved.')).toHaveCount(0);

  await form.getByRole('button', { name: 'Save Weight' }).click();
  await expect(form.getByRole('status')).toContainText('has not been confirmed');
  await expect(form.getByRole('button', { name: 'Save Weight' })).toBeDisabled();
  await expect(notes).toHaveValue('Birch draft');
});
