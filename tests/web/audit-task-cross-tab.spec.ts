import { expect, test } from '@playwright/test';

test('refreshes completed tasks both ways and ignores an older dashboard response', async ({ page, request, context }, info) => {
  const email = 'audit-task-tab-' + info.project.name + '@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Task fixture', rabbitryName: 'Task fixture barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: 'Bearer ' + token };
  for (const title of ['Complete from Tasks', 'Complete from Overview']) {
    const task = await request.post('/api/v1/tasks', { headers, data: { title, dueDate: '2020-01-01' } });
    expect(task.status()).toBe(201);
  }
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  const dashboardTask = page.getByRole('button', { name: 'Complete Complete from Tasks', exact: true });
  await expect(dashboardTask).toBeVisible();
  const tasks = await context.newPage();
  await tasks.goto('/tasks');
  const listTask = tasks.getByRole('button', { name: 'Complete Complete from Tasks', exact: true });
  await expect(listTask).toBeVisible();

  let release: () => void = () => {};
  let intercepted = false;
  let snapshotCaptured = false;
  const waitForRelease = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === '/api/v1/dashboard', async route => {
    if (intercepted) { await route.continue(); return; }
    intercepted = true;
    try {
      // Snapshot via the independent API fixture, not the browser request that may be aborted.
      const response = await request.get(route.request().url(), { headers });
      snapshotCaptured = true;
      await waitForRelease;
      await route.fulfill({ response });
    } catch {
      // The refresh cancels the obsolete browser request.
    }
  });
  try {
    await page.bringToFront();
    await page.evaluate(() => {
      // Headless background windows do not always update Page Visibility when
      // brought to the front. Simulate the visibility of a returned-to tab.
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      window.dispatchEvent(new Event('focus'));
    });
    await expect.poll(() => snapshotCaptured, { message: 'capture an intercepted dashboard response' }).toBeTruthy();
    await tasks.bringToFront();
    await listTask.click();
    await expect(listTask).toHaveCount(0);
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(dashboardTask).toHaveCount(0);
  } finally {
    release();
  }
  const taskOnOverview = page.getByRole('button', { name: 'Complete Complete from Overview', exact: true });
  await taskOnOverview.click();
  await expect(taskOnOverview).toHaveCount(0);
  await expect(dashboardTask).toHaveCount(0);

  await tasks.bringToFront();
  await tasks.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    window.dispatchEvent(new Event('focus'));
  });
  await expect(tasks.getByRole('button', { name: 'Complete Complete from Overview', exact: true })).toHaveCount(0);
  await tasks.getByRole('button', { name: /^Completed/ }).click();
  await expect(tasks.getByText('Complete from Tasks', { exact: true })).toBeVisible();
  await expect(tasks.getByText('Complete from Overview', { exact: true })).toBeVisible();
});
