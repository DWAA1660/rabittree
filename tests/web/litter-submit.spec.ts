import { expect, test } from '@playwright/test';

test('failed breeding save retains the draft and a rapid retry creates one litter and one task chain', async ({ page, request }, info) => {
  const email = `litter-submit-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Litter Fixture', rabbitryName: 'Litter Fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const headers = { Authorization: `Bearer ${token}` };
  const parentIds: string[] = [];
  for (const [name, sex] of [['Fixture Sire', 'buck'], ['Fixture Dam', 'doe']]) {
    const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name, sex } });
    expect(rabbit.status()).toBe(201);
    parentIds.push((await rabbit.json()).id);
  }
  const chain = await request.post('/api/v1/breed-chains', { headers, data: {
    name: 'Fixture Breed Chain', isDefault: true,
    steps: [{ dayOffset: 14, title: 'Fixture check', category: 'breeding' }],
  } });
  expect(chain.status()).toBe(201);
  const { id: chainId } = await chain.json();

  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/litters?new=1');
  const form = page.locator('form');
  await form.getByRole('combobox').nth(0).selectOption(parentIds[0]);
  await form.getByRole('combobox').nth(1).selectOption(parentIds[1]);
  await form.getByRole('combobox').nth(2).selectOption(chainId);
  const notes = form.getByPlaceholder('Receptivity, breeding notes...');
  await notes.fill('Draft that must survive the failed save.');

  let attempts = 0;
  let finishRetry!: () => void;
  const retryGate = new Promise<void>((resolve) => { finishRetry = resolve; });
  await page.route('**/api/v1/litters', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 400, json: { error: 'Invalid litter data', details: { formErrors: [], fieldErrors: { notes: ['Fixture validation error'] } } } });
    await retryGate;
    await route.continue();
  });

  await form.getByRole('button', { name: 'Record Breeding', exact: true }).click();
  await expect(form.getByRole('alert')).toHaveText('Could not record breeding: Invalid litter data');
  await expect(notes).toHaveValue('Draft that must survive the failed save.');
  await expect(form.getByRole('combobox').nth(2)).toHaveValue(chainId);
  expect(await (await request.get('/api/v1/litters', { headers })).json()).toHaveLength(0);

  // Two submit events before React can render the disabled fieldset.
  try {
    await form.evaluate((element: HTMLFormElement) => {
      element.requestSubmit();
      element.requestSubmit();
    });
    await expect(form.getByRole('button', { name: 'Recording breeding…' })).toBeDisabled();
    await expect(form.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await expect.poll(() => attempts).toBe(2);
  } finally {
    finishRetry();
  }
  await expect(page.getByText(/created with 1 automated Breed Chain task/)).toBeVisible();
  expect(attempts).toBe(2);
  const litters = await (await request.get('/api/v1/litters', { headers })).json();
  expect(litters).toHaveLength(1);
  expect(litters[0].notes).toBe('Draft that must survive the failed save.');
  const tasks: Array<{ litterId?: string; title: string }> = await (await request.get('/api/v1/tasks', { headers })).json();
  const chainTasks = tasks.filter((task) => task.litterId === litters[0].id);
  expect(chainTasks).toHaveLength(1);
  expect(chainTasks[0].title).toContain('Fixture check');
});
