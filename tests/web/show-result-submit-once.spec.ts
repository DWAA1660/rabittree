import { expect, test } from '@playwright/test';

test('two quick official result submissions make one result and one leg', async ({ page, request }, info) => {
  const email = `result-once-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Results fixture', rabbitryName: 'Result Once', seedDemo: false,
  }});
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const headers = { Authorization: `Bearer ${token}` };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: {
    name: 'Leg fixture', tattoo: 'LEG1', breed: 'Holland Lop', sex: 'buck', status: 'active', species: 'rabbit',
  }});
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  let submits = 0;
  await page.route('**/api/v1/shows', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    submits++;
    if (submits === 1) return route.fulfill({ status: 400, json: { error: 'Fixture validation rejection' } });
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
    await route.continue();
  });
  await page.goto('/shows');
  await page.getByRole('button', { name: /My Results & Legs/ }).click();
  const result = page.getByRole('form', { name: 'Show result' });
  const animal = result.getByRole('combobox').filter({ has: page.getByRole('option', { name: /Leg fixture/ }) });
  await animal.selectOption(rabbitId);
  await expect(animal).toHaveValue(rabbitId);
  await result.getByPlaceholder('Show Name (e.g. ARBA Convention Open)').fill('Audit Leg Show');
  await result.getByPlaceholder('Judge Name').fill('Fixture Judge');
  await result.getByRole('checkbox', { name: /ARBA Leg Won/ }).check();
  await result.getByRole('button', { name: 'Save Show Entry' }).click();
  await expect(result.getByRole('alert')).toContainText('Fixture validation rejection');
  await expect(result.getByPlaceholder('Judge Name')).toHaveValue('Fixture Judge');
  await expect(animal).toHaveValue(rabbitId);
  await result.evaluate((form) => {
    for (let attempt = 0; attempt < 2; attempt++)
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await expect(result.getByRole('button', { name: 'Saving result…' })).toBeDisabled();
  await expect(result.getByRole('status')).toHaveText('Show result saved.');
  expect(submits).toBe(2); // One rejected validation and one successful write.
  const saved = await request.get('/api/v1/shows', { headers });
  expect(saved.status()).toBe(200);
  const data = await saved.json();
  expect(data.records).toHaveLength(1);
  expect(data.records[0]).toMatchObject({ rabbitId, showName: 'Audit Leg Show', wonLeg: true });
  expect(data.gcTracker[0]).toMatchObject({ legs: 1 });
});
