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

  await page.bringToFront();
  try {
    await page.evaluate(() => {
      // Model an active tab in headless Chromium and hold a real response
      // after fetch, even if the app aborts its request while processing it.
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      const testWindow = window as Window & { releaseTaskAudit?: () => void; capturedTaskAudit?: boolean };
      const originalFetch = window.fetch.bind(window);
      let intercept = true;
      const gate = new Promise<void>(resolve => { testWindow.releaseTaskAudit = resolve; });
      window.fetch = async (input, options) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (!intercept || url.pathname !== '/api/v1/dashboard') return originalFetch(input, options);
        intercept = false;
        const response = await originalFetch(input, { ...options, signal: undefined });
        testWindow.capturedTaskAudit = true;
        await gate;
        return response;
      };
      window.dispatchEvent(new Event('focus'));
    });
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { capturedTaskAudit?: boolean }).capturedTaskAudit,
    ), { message: 'capture a dashboard response before completing the task' }).toBeTruthy();

    await tasks.bringToFront();
    await listTask.click();
    await expect(listTask).toHaveCount(0);
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(dashboardTask).toHaveCount(0);
  } finally {
    await page.evaluate(() =>
      (window as Window & { releaseTaskAudit?: () => void }).releaseTaskAudit?.(),
    );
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
