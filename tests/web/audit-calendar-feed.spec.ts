import { expect, test } from '@playwright/test';

test('replaces a calendar subscription only after confirmation and recovers a current link', async ({ page, request }, info) => {
  const email = 'audit-calendar-' + info.project.name + '@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Audit user', rabbitryName: 'Calendar audit', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token, settings } = await registration.json();
  const headers = { Authorization: 'Bearer ' + token };
  const fixtureTask = await request.post('/api/v1/tasks', {
    headers, data: { title: 'Synthetic calendar task', dueDate: '2027-09-01' },
  });
  expect(fixtureTask.status()).toBe(201);
  const rotatePath = '/api/v1/settings/calendar-feed/rotate';
  const feed = (credential: string) => '/api/v1/calendar/' + encodeURIComponent(credential) + '.ics';
  const checkFeed = async (credential: string) => {
    const response = await request.get(feed(credential));
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(await response.text()).toContain('SUMMARY:Synthetic calendar task');
  };
  await checkFeed(settings.calendarToken);
  expect((await request.post(rotatePath, { data: { expectedToken: settings.calendarToken } })).status()).toBe(401);

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/tasks');
  const rotate = page.getByRole('button', { name: 'Replace calendar link', exact: true });
  const prompt = page.getByRole('dialog', { name: 'Replace your calendar link?' });
  await rotate.click();
  await expect(prompt).toHaveAccessibleDescription(/old feed stops working.*remove the old subscription/i);
  const keep = prompt.getByRole('button', { name: 'Keep existing link' });
  await expect(keep).toBeFocused();
  await keep.click();
  await expect(rotate).toBeFocused();
  await checkFeed(settings.calendarToken);

  await rotate.click();
  await prompt.getByRole('button', { name: 'Replace link', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  const field = page.getByRole('textbox', { name: 'Current calendar URL' });
  await expect(field).toBeVisible();
  const replacement = (await field.inputValue()).match(/\/calendar\/([\w-]+)\.ics$/)?.[1];
  expect(replacement).toBeTruthy();
  expect(replacement).not.toBe(settings.calendarToken);
  expect((await request.get(feed(settings.calendarToken))).status()).toBe(404);
  await checkFeed(replacement!);

  // Simulate the same user confirming in another signed-in tab before this tab refreshes.
  const remote = await request.post(rotatePath, { headers, data: { expectedToken: replacement } });
  expect(remote.ok()).toBeTruthy();
  const { calendarToken: current } = await remote.json();
  await rotate.click();
  await prompt.getByRole('button', { name: 'Replace link', exact: true }).click();
  await expect(prompt.getByRole('alert')).toContainText('The calendar link changed.');
  await prompt.getByRole('button', { name: 'Refresh current link' }).click();
  await expect(prompt).toHaveCount(0);
  await expect(field).toHaveValue(new RegExp(current + '\\.ics$'));
  expect((await request.get(feed(replacement!))).status()).toBe(404);
  await checkFeed(current);
});
